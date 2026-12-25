"use client";

import { Languages, Mic, Square } from "lucide-react";
import { useState } from "react";
import { useVoice } from "@/app/capture/use-voice";
import { EmptyState } from "@/components/EmptyState";
import { FormError, fieldClass, submitClass } from "@/components/form-fields";
import { Notice } from "@/components/Notice";
import { PageHead } from "@/components/PageHead";
import { api } from "@/lib/api";
import { glossaryWords } from "@/lib/glossary";
import { useT } from "@/lib/i18n";
import { TRANSLATE_MAX_CHARS } from "@/shared/domain";
import { explain } from "@/shared/errors";
import {
  EXAMPLES,
  LANGUAGE_NAME,
  TRANSLATION_MODES,
  TRANSLATION_MODE_KEYS,
  type TranslationMode,
} from "@/shared/translation";

const button = "btn btn-secondary";

interface Draft {
  text: string;
  mode: TranslationMode;
  /** Single words for a Maa speaker who checks the draft. */
  words: [string, string][];
}

function DraftCard({ draft }: { draft: Draft }) {
  const { t } = useT();
  const [copied, setCopied] = useState<"yes" | "failed">();
  const { target, engine, warning: known } = TRANSLATION_MODES[draft.mode];
  const warning = t(target === "maa" ? "trMaaDraft" : "trDraft");

  const copy = async () => {
    try {
      // The warning goes along, because the draft is easily passed on without this page.
      await navigator.clipboard.writeText(
        `[${warning}${known ? ` ${t(known)}` : ""}]\n${draft.text}`,
      );
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  };

  return (
    <div className="space-y-4">
      <Notice tone="warning" role="note" className="font-semibold">
        {warning}
      </Notice>
      <p lang={target === "maa" ? "mas" : undefined} className="panel text-xl leading-relaxed">
        {draft.text}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={copy} className={button}>
          {t("trCopy")}
        </button>
        <span role="status">
          {copied === "yes" && t("trCopied")}
          {copied === "failed" && t("trNotCopied")}
        </span>
      </div>
      {draft.words.length > 0 && (
        <section className="space-y-2 border-t pt-4">
          <p className="type-meta">{t("trWords")}</p>
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {draft.words.map(([en, maa]) => (
              <li key={en}>
                {en} → {maa}
              </li>
            ))}
          </ul>
        </section>
      )}
      <details>
        <summary className="flex cursor-pointer items-center text-sm font-semibold">
          {t("technical")}
        </summary>
        <p className="text-sm">{t("trEngine", { engine })}</p>
      </details>
    </div>
  );
}

export default function TranslateClient() {
  const { t } = useT();
  const [text, setText] = useState("");
  const [mode, setMode] = useState<TranslationMode>("en_to_maa");
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const voice = useVoice((spoken) =>
    setText((prev) => (prev ? `${prev} ${spoken}` : spoken).slice(0, TRANSLATE_MAX_CHARS)),
  );
  const { source, target, warning } = TRANSLATION_MODES[mode];
  const name = (language: keyof typeof LANGUAGE_NAME) => t(LANGUAGE_NAME[language]);

  const translate = async () => {
    setBusy(true);
    setError("");
    setDraft(undefined);
    try {
      const reply = await api.translate(text, target, source);
      const translated = (reply.translated_text || reply.translation || "").trim();
      if (translated)
        setDraft({
          text: translated,
          mode,
          words: mode === "en_to_maa" ? glossaryWords(text) : [],
        });
      else setError(`${t("trFailed")} ${t("trEmpty")}`);
    } catch (e) {
      setError(`${t("trFailed")} ${explain(t, e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead title={t("translate")} desc={t("trDesc")} />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card-soft h-fit space-y-6 p-5 sm:p-6">
          <div role="group" aria-label={t("trPair")} className="space-y-2">
            <p className="font-semibold">{t("trPair")}</p>
            <div className="flex flex-wrap gap-2">
              {TRANSLATION_MODE_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={mode === key}
                  // What is on the way was asked for in this language.
                  disabled={busy || voice.active}
                  onClick={() => {
                    setMode(key);
                    setDraft(undefined);
                    setError("");
                  }}
                  className={`btn px-4 ${mode === key ? "btn-primary" : "btn-secondary"}`}
                >
                  {name(TRANSLATION_MODES[key].source)} → {name(TRANSLATION_MODES[key].target)}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <label htmlFor="message" className="block font-semibold">
              {t("trMessage", { language: name(source) })}
            </label>
            <textarea
              id="message"
              rows={5}
              maxLength={TRANSLATE_MAX_CHARS}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                // A draft next to another message would look like its translation.
                setDraft(undefined);
              }}
              readOnly={busy}
              spellCheck={false}
              className={`${fieldClass} text-lg leading-relaxed`}
            />
            <p className="type-meta tabular-nums">
              {t("trChars", { n: text.length, max: TRANSLATE_MAX_CHARS })}
            </p>
          </div>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() =>
                voice.state === "recording"
                  ? voice.stop()
                  : void voice.start(source === "english" ? "English" : "Swahili")
              }
              disabled={busy || voice.state === "starting" || voice.transcript === "busy"}
              className={button}
            >
              {voice.state === "recording" ? (
                <Square aria-hidden className="h-5 w-5" />
              ) : (
                <Mic aria-hidden className="h-5 w-5" />
              )}
              {t(voice.state === "recording" ? "stopRecording" : "oralCapture")}
            </button>
            <p role="status" className="text-sm empty:hidden">
              {voice.transcript === "busy" && t("transcribing")}
              {voice.transcript === "empty" && t("noSpeech")}
            </p>
            <FormError>{voice.error}</FormError>
          </div>
          <details>
            <summary className="flex cursor-pointer items-center font-semibold">
              {t("trExamples")}
            </summary>
            <ul className="space-y-2">
              {EXAMPLES[source].map((example) => (
                <li key={example}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setText(example);
                      setDraft(undefined);
                    }}
                    className="w-full rounded-xl border px-4 py-2.5 text-left text-[0.9375rem] transition-colors hover:bg-muted"
                  >
                    {example}
                  </button>
                </li>
              ))}
            </ul>
          </details>
          <button
            type="button"
            onClick={() => void translate()}
            disabled={busy || voice.active || !text.trim()}
            className={submitClass}
          >
            {t("trGo")}
          </button>
        </div>
        <section className="card-soft h-fit space-y-5 p-5 sm:p-6">
          <h2 className="type-section">{t("trResult", { language: name(target) })}</h2>
          {warning && (
            <Notice tone="warning" role="note">
              {t(warning)}
            </Notice>
          )}
          <FormError>{error}</FormError>
          {draft ? (
            <DraftCard key={draft.text} draft={draft} />
          ) : (
            !error && <EmptyState icon={Languages}>{t(busy ? "trBusy" : "trNothing")}</EmptyState>
          )}
        </section>
      </div>
    </>
  );
}
