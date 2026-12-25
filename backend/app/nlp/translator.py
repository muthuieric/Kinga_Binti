"""
English -> Maa translation via NLLB-200 plus a community-trained LoRA adapter.

Model: facebook/nllb-200-distilled-600M base, with the PEFT LoRA adapter
KnoxDevelopers/English-to-Maasai-language-translation-LoRA (r=16, alpha=32).

Design notes
------------
- Lazy loading: nothing is downloaded or instantiated at import time or at app
  startup. The ~2.4 GB base model and the ~1.1 GB adapter are fetched on the
  first call to get_translator(). This keeps the API bootable on machines that
  have not provisioned the model (and on CI).
- CPU friendly: inference is synchronous and can take seconds on CPU, so callers
  must keep it out of the API: app/worker.py runs it as a job.
- One translation at a time: the source language is set on the shared tokenizer and
  the Maa adapter is switched on the shared model, so a lock covers each translation.
- Availability reporting: check_availability() returns a structured report so the
  API can answer "why is translation unavailable?" without raising.
- Two engines (TRANSLATION_ENGINE): "pytorch" runs the downloaded models as they are. "ctranslate2"
  runs small INT8 copies, made with scripts/get_fast_translator.py: faster and with less memory, but
  its translations can differ in wording. See FastTranslator.
- Non-commercial license: the adapter is cc-by-nc-4.0.
"""

from __future__ import annotations

import importlib.util
import logging
import os
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional

from ..config import settings

logger = logging.getLogger("nlp_translator")

# WARNING: which token the Maa output should start with is not settled. Checked on 25 December 2026,
# in the files of adapter commit 5c5cdd7b (no model was run):
#
# - NLLB-200 has no Maa. The adapter's own tokenizer.json adds "mas_Latn" as token 256204, which is
#   why the vocabulary has 256205 entries. PEFT does not download that file, so without
#   add_maa_token() "mas_Latn" silently becomes <unk> (token 3).
# - But the training never used the new token. It was added as a copy of "luo_Latn" (Dholuo), and its
#   trained weights are still identical to those of "luo_Latn", bit by bit. The weights of <unk>
#   changed like those of words in the training texts. The adapter's tokenizer also still has the
#   template "text </s> <unk>", so that is what the examples looked like.
#
# So forcing "mas_Latn" asks for Dholuo rather than Maa. "unk" is what this app has always done, and
# "none" is closest to the training. Compare them with scripts/compare_maa_start.py and a Maa speaker
# before changing TRANSLATION_MAA_START.
MAA_TOKEN = "mas_Latn"
MAA_TOKEN_ID = 256204
MAA_STARTS = ("unk", "none", MAA_TOKEN)

# The copies for CTranslate2: without the Maa adapter, and with it merged in.
FAST_MODELS = {
    "native": os.path.join(settings.TRANSLATION_CACHE_DIR, "nllb-int8"),
    "maa": os.path.join(settings.TRANSLATION_CACHE_DIR, "nllb-maa-int8"),
}


class TranslatorUnavailable(RuntimeError):
    """This server cannot translate until someone changes its setup."""


def add_maa_token(tokenizer: Any) -> None:
    """Gives "mas_Latn" the number that it has in the adapter."""
    if tokenizer.convert_tokens_to_ids(MAA_TOKEN) == tokenizer.unk_token_id:
        tokenizer.add_tokens([MAA_TOKEN], special_tokens=True)
    found = tokenizer.convert_tokens_to_ids(MAA_TOKEN)
    if found != MAA_TOKEN_ID:
        raise RuntimeError(
            f"{MAA_TOKEN} is token {found}, but {MAA_TOKEN_ID} in the adapter."
            " The base model and the adapter do not fit together."
        )

# Lock guards lazy initialisation so concurrent requests do not load the model twice.
_load_lock = threading.Lock()
_translator_instance: Optional["MaaTranslator"] = None


def _local_snapshot(model_name: str, cache_dir: str) -> Optional[str]:
    """The downloaded copy of a model that Hugging Face would load, or None if it is incomplete.

    The cache looks like models--ORG--NAME/{refs/main, snapshots/<commit>/<files>}. Files appear in
    a snapshot only once they are downloaded; weights are .safetensors or, for NLLB, .bin.
    """
    root = Path(cache_dir) / ("models--" + model_name.replace("/", "--"))
    try:
        snapshot = root / "snapshots" / (root / "refs" / "main").read_text().strip()
        # exists() follows the cache's links, so a link to a deleted file does not count.
        files = [f.name for f in snapshot.iterdir() if f.exists()]
    except OSError:
        return None
    has_config = any(f in ("config.json", "adapter_config.json") for f in files)
    has_weights = any(f.endswith((".safetensors", ".bin")) for f in files)
    return str(snapshot) if has_config and has_weights else None


class MaaTranslator:
    """Wraps an NLLB seq2seq model with the English->Maa LoRA adapter applied."""

    def __init__(
        self,
        base_model: Optional[str] = None,
        adapter_model: Optional[str] = None,
        src_lang: Optional[str] = None,
        tgt_lang: Optional[str] = None,
        dtype: Optional[str] = None,
        max_new_tokens: Optional[int] = None,
        cache_dir: Optional[str] = None,
        num_beams: Optional[int] = None,
        cpu_threads: Optional[int] = None,
    ):
        self.base_model = base_model or settings.TRANSLATION_BASE_MODEL
        self.adapter_model = adapter_model or settings.TRANSLATION_ADAPTER_MODEL
        self.src_lang = src_lang or settings.TRANSLATION_SRC_LANG
        self.tgt_lang = tgt_lang or settings.TRANSLATION_TGT_LANG
        self.dtype = dtype or settings.TRANSLATION_DTYPE
        self.max_new_tokens = max_new_tokens or settings.TRANSLATION_MAX_NEW_TOKENS
        self.cache_dir = cache_dir or settings.TRANSLATION_CACHE_DIR
        self.num_beams = max(1, int(num_beams if num_beams is not None else getattr(settings, "TRANSLATION_NUM_BEAMS", 1)))
        self.cpu_threads = max(1, int(cpu_threads if cpu_threads is not None else getattr(settings, "TRANSLATION_CPU_THREADS", 2)))

        self.maa_start = settings.TRANSLATION_MAA_START
        if self.maa_start not in MAA_STARTS:
            raise ValueError(f"TRANSLATION_MAA_START must be one of {', '.join(MAA_STARTS)}.")

        self.tokenizer = None
        self.model = None
        self._loaded = False
        self._inference_lock = threading.Lock()

    # ---------------------------------------------------------------- loading

    def _resolve_dtype(self):
        """Maps the configured dtype string to a torch dtype."""
        import torch

        mapping = {
            "float32": torch.float32,
            "fp32": torch.float32,
            "bfloat16": torch.bfloat16,
            "bf16": torch.bfloat16,
            "float16": torch.float16,
            "fp16": torch.float16,
        }
        return mapping.get(self.dtype.lower(), torch.float32)

    def load(self) -> "MaaTranslator":
        """Downloads (if needed) and loads base model + LoRA adapter.

        Raises ImportError when transformers/peft are not installed, so callers
        can distinguish a missing dependency from a corrupt download.
        """
        if self._loaded:
            return self

        try:
            import torch
            from transformers import AutoModelForSeq2SeqLM, AutoTokenizer
            from peft import PeftModel
        except ImportError as exc:  # pragma: no cover - depends on host env
            raise ImportError(
                "English->Maa translation requires 'transformers', 'peft' and "
                "'torch'. Install them with:  pip install -r backend/requirements.txt"
            ) from exc

        os.makedirs(self.cache_dir, exist_ok=True)

        # Restrict CPU threads before model instantiation so PyTorch never spikes
        # 100% on all cores or starves the OS window manager / UI loop.
        if not torch.cuda.is_available():
            n_threads = min(self.cpu_threads, max(1, os.cpu_count() or 1))
            try:
                torch.set_num_threads(n_threads)
            except Exception:
                pass

        # Check if model is already downloaded locally. If so, enforce local_files_only=True
        # and HF_HUB_OFFLINE=1 to prevent PEFT/Hugging Face Hub from attempting network
        # requests, checking remote file_exists metadata, and retry loops that freeze the app.
        local_base = _local_snapshot(self.base_model, self.cache_dir) is not None
        adapter_snapshot = _local_snapshot(self.adapter_model, self.cache_dir)
        local_adapter = adapter_snapshot is not None

        if local_base and local_adapter:
            os.environ["HF_HUB_OFFLINE"] = "1"

        logger.info("Loading NLLB base model '%s' (local_files_only=%s)...", self.base_model, local_base)

        tokenizer = AutoTokenizer.from_pretrained(
            self.base_model,
            cache_dir=self.cache_dir,
            src_lang=self.src_lang,
            tgt_lang=self.tgt_lang,
            local_files_only=local_base,
        )

        model = AutoModelForSeq2SeqLM.from_pretrained(
            self.base_model,
            cache_dir=self.cache_dir,
            torch_dtype=self._resolve_dtype(),
            # Streams weights into RAM to avoid a second full copy on low-RAM hosts.
            low_cpu_mem_usage=True,
            local_files_only=local_base,
        )

        # The adapter was trained with one more token than the base tokenizer has.
        add_maa_token(tokenizer)
        model.resize_token_embeddings(len(tokenizer))

        # An exact local path makes PeftModel skip remote Hugging Face checks and timeouts.
        adapter_load_path = adapter_snapshot or self.adapter_model

        logger.info("Applying LoRA adapter '%s'...", adapter_load_path)
        model = PeftModel.from_pretrained(
            model,
            adapter_load_path,
            cache_dir=self.cache_dir,
            local_files_only=local_adapter,
        )

        model.eval()
        if not torch.cuda.is_available():
            n_threads = min(self.cpu_threads, max(1, os.cpu_count() or 1))
            try:
                torch.set_num_threads(n_threads)
            except Exception:
                pass

        self.tokenizer = tokenizer
        self.model = model
        self._loaded = True
        logger.info(
            "Translator ready (%s + adapter %s, dtype=%s, beams=%s, cpu_threads=%s)",
            self.base_model, self.adapter_model, self.dtype, self.num_beams,
            min(self.cpu_threads, max(1, os.cpu_count() or 1)) if not torch.cuda.is_available() else "cuda",
        )
        return self

    # ------------------------------------------------------------- inference

    def translate(
        self,
        text: str,
        target_lang: Optional[str] = None,
        max_new_tokens: Optional[int] = None,
        source_lang: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Translates a string, after any translation that is already running.

        Supported language pairs:
        - English -> Maa (via NLLB-200 + KnoxDevelopers LoRA adapter)
        - English -> Swahili (via NLLB-200 native)
        - Swahili -> English (via NLLB-200 native)

        Returns the translated text plus language codes and engine metadata.
        """
        with self._inference_lock:
            if not self._loaded:
                self.load()
            return self._translate(text, target_lang, max_new_tokens, source_lang)

    def _translate(
        self,
        text: str,
        target_lang: Optional[str],
        max_new_tokens: Optional[int],
        source_lang: Optional[str],
    ) -> Dict[str, Any]:
        text = (text or "").strip()
        if not text:
            raise ValueError("Text to translate must not be empty.")

        max_tokens = max_new_tokens or self.max_new_tokens
        tokenizer = self.tokenizer

        # Resolve source language
        raw_src = (source_lang or self.src_lang or "eng_Latn").strip().lower()
        if raw_src in ("swahili", "swh_latn", "sw"):
            src_code = "swh_Latn"
            source_name = "Swahili"
        else:
            src_code = "eng_Latn"
            source_name = "English"

        # Resolve target language and whether to use the Maa LoRA adapter
        raw_tgt = (target_lang or self.tgt_lang or "mas_Latn").strip().lower()
        if raw_tgt in ("english", "eng_latn", "en"):
            tgt_code = "eng_Latn"
            target_name = "English"
            use_lora = False
        elif raw_tgt in ("swahili", "swh_latn", "sw"):
            tgt_code = "swh_Latn"
            target_name = "Swahili"
            use_lora = False
        else:
            tgt_code = "mas_Latn"
            target_name = "Maa"
            # Only English -> Maa uses the LoRA adapter
            use_lora = (src_code == "eng_Latn")

        # NLLB requires the source language token to be set on the tokenizer.
        tokenizer.src_lang = src_code

        max_length = getattr(tokenizer, "model_max_length", 1024) or 1024
        as_trained = tgt_code == MAA_TOKEN and use_lora and self.maa_start == "none"
        if as_trained:
            # "text </s> <unk>", without language codes: see MAA_TOKEN.
            ids = tokenizer(text, add_special_tokens=False, truncation=True, max_length=max_length - 2)
            input_ids = [*ids["input_ids"], tokenizer.eos_token_id, tokenizer.unk_token_id]
        else:
            input_ids = None  # with language codes, as usual

        # forced_bos_token_id is what actually makes NLLB generate the target language.
        if as_trained:
            forced_bos_token_id = None
        elif tgt_code == MAA_TOKEN and self.maa_start != MAA_TOKEN:
            forced_bos_token_id = tokenizer.unk_token_id
        else:
            forced_bos_token_id = tokenizer.convert_tokens_to_ids(tgt_code)

        generated = self._generate(text, input_ids, max_length, forced_bos_token_id, max_tokens, use_lora)
        translation = tokenizer.batch_decode(generated, skip_special_tokens=True)[0]

        return {
            "source_text": text,
            "translated_text": translation.strip(),
            "source_language": source_name,
            "target_language": target_name,
            "src_lang_code": src_code,
            "tgt_lang_code": tgt_code,
            "model": self.base_model,
            "adapter": self.adapter_model if use_lora else None,
        }

    def _generate(
        self,
        text: str,
        input_ids: Optional[List[int]],
        max_length: int,
        forced_bos_token_id: Optional[int],
        max_tokens: int,
        use_lora: bool,
    ) -> Any:
        """The token numbers of the translation. input_ids replaces the usual encoding of the text."""
        import contextlib
        import torch

        model = self.model
        if input_ids is None:
            encoded = self.tokenizer(text, return_tensors="pt", truncation=True, max_length=max_length)
        else:
            encoded = {
                "input_ids": torch.tensor([input_ids]),
                "attention_mask": torch.ones(1, len(input_ids), dtype=torch.long),
            }

        gen_kwargs = {
            **encoded,
            "forced_bos_token_id": forced_bos_token_id,
            "max_new_tokens": max_tokens,
            "num_beams": self.num_beams,
            "no_repeat_ngram_size": 3,
        }
        # Greedy decoding is far lighter on CPU than beam search.
        if self.num_beams <= 1:
            gen_kwargs["do_sample"] = False

        # When not translating to Maa with LoRA, disable the adapter so base NLLB-200
        # produces clean native translations without distortion from the Maa adapter.
        if not use_lora and hasattr(model, "disable_adapter"):
            adapter_cm = model.disable_adapter()
        else:
            adapter_cm = contextlib.nullcontext()

        with torch.inference_mode(), adapter_cm:
            return model.generate(**gen_kwargs)

    def translate_batch(
        self,
        texts: List[str],
        target_lang: Optional[str] = None,
        source_lang: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Translates several strings, one at a time."""
        return [self.translate(t, target_lang=target_lang, source_lang=source_lang) for t in texts]


class FastTranslator(MaaTranslator):
    """
    The same translator on CTranslate2, with INT8 weights and without PyTorch. Its two models are
    loaded when a translation first needs them.
    """

    def load(self) -> "FastTranslator":
        if self._loaded:
            return self
        report = check_availability()
        if not report["available"]:
            raise TranslatorUnavailable(report["reason"])
        from transformers import AutoTokenizer

        # The folder itself, so that nothing is looked up on the internet.
        self.tokenizer = AutoTokenizer.from_pretrained(
            _local_snapshot(self.base_model, self.cache_dir), local_files_only=True
        )
        add_maa_token(self.tokenizer)
        self.model = {}
        self._loaded = True
        return self

    def _fast_model(self, name: str) -> Any:
        if name not in self.model:
            import ctranslate2

            logger.info("Loading %s (int8, %s threads) …", FAST_MODELS[name], self.cpu_threads)
            self.model[name] = ctranslate2.Translator(
                FAST_MODELS[name], device="cpu", compute_type="int8", inter_threads=1,
                intra_threads=min(self.cpu_threads, os.cpu_count() or 1),
            )
        return self.model[name]

    def _generate(self, text, input_ids, max_length, forced_bos_token_id, max_tokens, use_lora) -> Any:
        tokenizer = self.tokenizer
        if input_ids is None:
            input_ids = tokenizer(text, truncation=True, max_length=max_length)["input_ids"]
        prefix = None
        if forced_bos_token_id is not None:
            prefix = [tokenizer.convert_ids_to_tokens([forced_bos_token_id])]
        result = self._fast_model("maa" if use_lora else "native").translate_batch(
            [tokenizer.convert_ids_to_tokens(input_ids)],
            target_prefix=prefix,
            beam_size=self.num_beams,
            max_decoding_length=max_tokens,
            no_repeat_ngram_size=3,
        )[0]
        return [tokenizer.convert_tokens_to_ids(result.hypotheses[0])]


def with_notices(result: Dict[str, Any]) -> Dict[str, Any]:
    """Adds the license and whether a speaker should review the translation."""
    is_maa = result.get("target_language") == "Maa"
    return {
        **result,
        "license": (
            "cc-by-nc-4.0 (non-commercial use only)" if is_maa else "NLLB-200 Open Model License"
        ),
        "review_recommended": is_maa,
    }


def check_availability() -> Dict[str, Any]:
    """Reports whether translation can run, and why not if it cannot.

    Does not download the model; it only checks dependencies and local snapshot
    presence so the API can respond quickly.
    """
    report: Dict[str, Any] = {
        "enabled": settings.TRANSLATOR_ENABLED,
        "engine": settings.TRANSLATION_ENGINE,
        "base_model": settings.TRANSLATION_BASE_MODEL,
        "adapter_model": settings.TRANSLATION_ADAPTER_MODEL,
        "available": False,
        "reason": None,
        "missing_dependencies": [],
        "weights_present": False,
        "supported_pairs": [
            {"source": "English", "target": "Maa", "engine": "NLLB-200 + LoRA"},
            {"source": "English", "target": "Swahili", "engine": "NLLB-200 Native"},
            {"source": "Swahili", "target": "English", "engine": "NLLB-200 Native"},
        ],
    }

    if not settings.TRANSLATOR_ENABLED:
        report["reason"] = "Translation disabled via TRANSLATOR_ENABLED=false."
        return report

    if settings.TRANSLATION_ENGINE not in ENGINES:
        report["reason"] = f"TRANSLATION_ENGINE must be one of: {', '.join(ENGINES)}."
        return report
    fast = settings.TRANSLATION_ENGINE == "ctranslate2"

    # find_spec does not import the packages, which would take seconds.
    missing = [
        name
        for name in (("ctranslate2", "transformers") if fast else ("torch", "transformers", "peft", "safetensors"))
        if importlib.util.find_spec(name) is None
    ]
    report["missing_dependencies"] = missing

    if missing:
        report["reason"] = (
            "Missing Python dependencies: "
            + ", ".join(missing)
            + ". Install with: pip install -r backend/requirements.txt"
        )
        return report

    weights_present = all(
        _local_snapshot(name, settings.TRANSLATION_CACHE_DIR)
        for name in (settings.TRANSLATION_BASE_MODEL, settings.TRANSLATION_ADAPTER_MODEL)
    )
    report["weights_present"] = weights_present

    if not weights_present:
        report["reason"] = (
            "Model weights not yet downloaded locally. The first translation "
            "request will fetch ~3.5 GB (NLLB base + LoRA adapter)."
        )
        return report

    if fast and not all(os.path.isfile(os.path.join(m, "model.bin")) for m in FAST_MODELS.values()):
        report["reason"] = "The fast translator is not prepared. In backend/, run: python -m scripts.get_fast_translator"
        return report

    report["available"] = True
    return report


ENGINES = {"pytorch": MaaTranslator, "ctranslate2": FastTranslator}


def get_translator() -> MaaTranslator:
    """Returns the process-wide translator, loading it on first use."""
    global _translator_instance

    if _translator_instance is not None and _translator_instance._loaded:
        return _translator_instance

    with _load_lock:
        if _translator_instance is None:
            if settings.TRANSLATION_ENGINE not in ENGINES:
                raise TranslatorUnavailable(check_availability()["reason"])
            _translator_instance = ENGINES[settings.TRANSLATION_ENGINE]()
        if not _translator_instance._loaded:
            _translator_instance.load()
        return _translator_instance


def unload_translator() -> None:
    """Lets go of the models. The next translation loads them again."""
    global _translator_instance
    with _load_lock:
        _translator_instance = None
