"""
Harmful Practice Discourse Classifier for English, Swahili and Maa Narratives.
Implements Objective 1 (Trilingual Model) & Objective 2 (Cultural Relevance Validation).
Matches a weighted keyword lexicon; no trained model is involved. Provides token-level character
offsets for explainability, and Cohen's Kappa validation metrics.
"""

from typing import Dict, Any, List, Optional
import re
from .everyday_use import is_everyday_use, is_place
from .lexicon import build_lexicon

class HarmfulPracticeClassifier:
    def __init__(self):
        self.use_added_terms([])

    def use_added_terms(self, added_terms: List[Dict[str, Any]]) -> None:
        """Replaces the terms that admins added. Analyses that are already running finish as before."""
        self.lexicon = build_lexicon(added_terms)
        self._compiled_patterns = self._compile_lexicon_patterns(self.lexicon)

    @staticmethod
    def _compile_lexicon_patterns(lexicons):
        def compile_set(lexicon, lang_tag):
            compiled = []
            for cat_name, key in (("FGM", "fgm"), ("Child marriage", "child_marriage"), ("Advocacy/Resistance", "advocacy_challenge")):
                for term_info in lexicon.get(key, []):
                    term = term_info.get("term", "")
                    if not term:
                        continue
                    try:
                        pat = re.compile(r'(?<!\w)' + re.escape(term) + r'(?!\w)', re.IGNORECASE)
                    except re.error:
                        continue
                    compiled.append((cat_name, lang_tag, term_info, pat))
            return compiled
        return {
            "english": compile_set(lexicons["english"], "English"),
            "swahili": compile_set(lexicons["swahili"], "Swahili"),
            "maa": compile_set(lexicons["maa"], "Maa"),
        }

    def analyze_text(self, text: str, language: str = "Swahili") -> Dict[str, Any]:
        """
        Analyzes narrative text in English, Swahili or Maa for harmful practice discourse patterns.
        Returns:
            - prediction_label: 'FGM' | 'Child marriage' | 'Other' | 'None'
            - prediction_score: float (0.0 - 1.0)
            - confidence_breakdown: Dict of category probabilities
            - detected_markers: List of matched linguistic markers with offsets
            - discourse_stance: 'Challenging / Resisting Practice' | 'Needs review' | 'Neutral / Descriptive'
            - cultural_context_notes: Context explanation
        """
        lang_normalized = "english"
        lang_lower = (language or "").lower()
        if "maa" in lang_lower:
            lang_normalized = "maa"
        elif "swahili" in lang_lower or "kiswahili" in lang_lower or lang_lower == "sw":
            lang_normalized = "swahili"

        patterns = self._compiled_patterns
        primary = patterns[lang_normalized]
        # For cross-lingual code-switching detection, check other languages
        alt_langs = [k for k in patterns if k != lang_normalized]

        fgm_score = 0.0
        child_marriage_score = 0.0
        advocacy_score = 0.0
        everyday_words = set()
        detected_markers: List[Dict[str, Any]] = []

        def match_terms(compiled_terms, lang_tag, weight_multiplier=1.0):
            nonlocal fgm_score, child_marriage_score, advocacy_score
            for cat_name, _lang, term_info, pattern in compiled_terms:
                # advocacy only meaningful from primary language context; skip alt advocacy
                if lang_tag != "English" and lang_tag != lang_normalized.title() and cat_name == "Advocacy/Resistance":
                    continue
                for m in pattern.finditer(text):
                    if is_place(term_info["term"], text, m.start(), m.end()):
                        continue  # too common a word to ask for a review each time
                    if cat_name == "FGM" and is_everyday_use(
                        term_info["term"], text, m.start(), m.end()
                    ):
                        everyday_words.add(m.group(0).lower())
                        continue
                    wt = float(term_info.get("weight", 0.5)) * weight_multiplier
                    if cat_name == "FGM":
                        fgm_score += wt
                    elif cat_name == "Child marriage":
                        child_marriage_score += wt
                    elif cat_name == "Advocacy/Resistance":
                        advocacy_score += wt

                    detected_markers.append({
                        "term": term_info.get("term", ""),
                        "matched_text": m.group(0),
                        "start_pos": m.start(),
                        "end_pos": m.end(),
                        "language": lang_tag,
                        "category": cat_name,
                        "meaning": term_info.get("meaning", ""),
                        "weight": round(wt, 2)
                    })

        # Check primary lexicon
        match_terms(primary, lang_normalized.title(), 1.0)
        # Check code-switching (alternative lexicons)
        for alt_lang in alt_langs:
            alt_display = alt_lang.title()
            match_terms(patterns[alt_lang], f"Code-switched ({alt_display})", 0.9)

        # Deduplicate markers by span
        seen_spans = set()
        unique_markers = []
        for m in sorted(detected_markers, key=lambda x: x["start_pos"]):
            span = (m["start_pos"], m["end_pos"])
            if span not in seen_spans:
                seen_spans.add(span)
                unique_markers.append(m)

        # Calculate scores and probabilities
        scores = {
            "FGM": max(0.01, fgm_score),
            "Child marriage": max(0.01, child_marriage_score),
            "Other": 0.05 if (fgm_score > 0 or child_marriage_score > 0) else 0.15,
            "None": 0.02 if (fgm_score > 0 or child_marriage_score > 0) else 0.80
        }

        # Stance classification
        if advocacy_score > 0.6:
            stance = "Challenging / Resisting Practice"
        elif fgm_score > 0.5 or child_marriage_score > 0.5 or everyday_words:
            # Keywords alone cannot tell support from testimony or denial, so a person has to
            # decide. Also for "cutting trees", in case that was not harmless after all.
            stance = "Needs review"
        else:
            stance = "Neutral / Descriptive"

        # Softmax normalization
        total = sum(scores.values())
        probs = {k: round(v / total, 4) for k, v in scores.items()}

        predicted_label = max(probs, key=probs.get)
        confidence = probs[predicted_label]

        # Context notes
        cultural_notes = []
        if any(m["category"] == "FGM" for m in unique_markers):
            cultural_notes.append("Identified discourse patterns associated with female circumcision rites in Narok/Kajiado.")
        if any(m["category"] == "Child marriage" for m in unique_markers):
            cultural_notes.append("Identified early betrothal / dowry exchange linguistic markers.")
        if everyday_words:
            words = ", ".join(f'"{w}"' for w in sorted(everyday_words))
            cultural_notes.append(f"Read as everyday use, not as a sign of FGM: {words}. Please check.")
        if advocacy_score > 0:
            cultural_notes.append("Community counter-narrative detected advocating for girl-child education or statutory compliance.")

        return {
            "prediction_label": predicted_label,
            "prediction_score": float(confidence),
            "confidence_breakdown": probs,
            "detected_markers": unique_markers,
            "discourse_stance": stance,
            "cultural_context_notes": " ".join(cultural_notes) if cultural_notes else "General narrative without explicit harmful practice markers."
        }

    @staticmethod
    def compute_validation_metrics(ground_truths: List[str], predictions: List[str]) -> Dict[str, Any]:
        """
        Computes inter-annotator agreement (Cohen's Kappa), accuracy,
        and per-class performance metrics for external validation against CBO datasets.
        """
        if not ground_truths or len(ground_truths) != len(predictions):
            return {
                "total_evaluated": 0,
                "accuracy": 0.0,
                "macro_f1": 0.0,
                "cohens_kappa": 0.0,
                "per_class": {},
                "confusion_matrix": {}
            }

        n = len(ground_truths)
        classes = ["FGM", "Child marriage", "Other", "None"]

        # Confusion matrix
        matrix = {c1: {c2: 0 for c2 in classes} for c1 in classes}
        correct = 0

        for gt, pred in zip(ground_truths, predictions):
            gt_clean = gt if gt in classes else "Other"
            pred_clean = pred if pred in classes else "Other"
            matrix[gt_clean][pred_clean] += 1
            if gt_clean == pred_clean:
                correct += 1

        accuracy = correct / n if n > 0 else 0.0

        # Cohen's Kappa calculation
        # Po: observed agreement
        p_o = accuracy
        # Pe: hypothetical probability of chance agreement
        p_e = 0.0
        for c in classes:
            row_sum = sum(matrix[c][c2] for c2 in classes)
            col_sum = sum(matrix[c1][c] for c1 in classes)
            p_e += (row_sum / n) * (col_sum / n)

        kappa = (p_o - p_e) / (1.0 - p_e) if (1.0 - p_e) != 0 else 1.0

        # Per-class Precision, Recall, F1
        per_class = {}
        f1_list = []
        for c in classes:
            tp = matrix[c][c]
            fp = sum(matrix[other][c] for other in classes if other != c)
            fn = sum(matrix[c][other] for other in classes if other != c)

            prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
            rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
            f1 = (2 * prec * rec) / (prec + rec) if (prec + rec) > 0 else 0.0

            per_class[c] = {
                "precision": round(prec, 4),
                "recall": round(rec, 4),
                "f1_score": round(f1, 4),
                "support": sum(matrix[c].values())
            }
            f1_list.append(f1)

        macro_f1 = sum(f1_list) / len(f1_list) if f1_list else 0.0

        return {
            "total_evaluated": n,
            "accuracy": round(accuracy, 4),
            "macro_f1": round(macro_f1, 4),
            "cohens_kappa": round(kappa, 4),
            "kappa_interpretation": (
                "Almost Perfect Agreement" if kappa > 0.8 else
                "Substantial Agreement" if kappa > 0.6 else
                "Moderate Agreement" if kappa > 0.4 else "Fair / Slight Agreement"
            ),
            "per_class": per_class,
            "confusion_matrix": matrix
        }

    def metrics_by_language(
        self, ground_truths: List[str], predictions: List[str], languages: List[str]
    ) -> Dict[str, Dict[str, Any]]:
        """The scores of each language, so that a good one cannot hide a bad one."""
        result = {}
        for language in sorted(set(languages)):
            rows = [i for i, name in enumerate(languages) if name == language]
            part = self.compute_validation_metrics(
                [ground_truths[i] for i in rows], [predictions[i] for i in rows])
            result[language] = {"stories": len(rows), "accuracy": part["accuracy"], "macro_f1": part["macro_f1"]}
        return result


classifier_engine = HarmfulPracticeClassifier()
