"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { OutboxPanel } from "@/components/OutboxPanel";
import { Field, FormError, SelectField, fieldClass, submitClass } from "@/components/form-fields";
import { microphoneErrorMessage, useMediaRecorder } from "@/hooks/use-media-recorder";
import { toAnalysis } from "@/lib/analysis";
import { api } from "@/lib/api";
import { useAuth, useCan } from "@/lib/auth";
import { optionLabel, useT, type Key } from "@/lib/i18n";
import { outbox } from "@/lib/outbox";
import {
  newAnswers,
  parseRemembered,
  rememberedKey,
  toRemembered,
  unanswered,
  type CaptureAnswers,
} from "@/shared/capture";
import {
  AGE_BANDS,
  GENDERS,
  LABELS,
  NARRATIVE_MAX_CHARS,
  SOURCE_ORG_MAX_CHARS,
  SUB_COUNTY_NAMES,
  pseudonym,
  type NarrativeLanguage,
} from "@/shared/domain";
import { errorMessage } from "@/shared/http";
import { ResultPanel, type CaptureResult } from "./result-panel";
import { SavedPanel } from "./saved-panel";

const LANGUAGES: { label: string; value: NarrativeLanguage }[] = [
  { label: "English", value: "English" },
  { label: "Kiswahili", value: "Swahili" },
  { label: "Maa", value: "Maa" },
];

const FIELD_LABEL: Record<keyof CaptureAnswers, Key> = {
  language: "narrativeLanguage",
  age_band: "ageBand",
  gender: "gender",
  sub_county: "subCounty",
  source_org: "sourceOrg",
  label: "groundTruthAnnotation",
};

function loadRemembered(userId: string | undefined) {
  try {
    return parseRemembered(userId ? localStorage.getItem(rememberedKey(userId)) : null);
  } catch {
    return parseRemembered(null); // storage is blocked
  }
}

interface Saved {
  id: string;
  /** Waits on this device. */
  queued: boolean;
  /** Only for users who may see it. */
  result?: { analysis: CaptureResult; label: string } | undefined;
}

export default function CaptureClient() {
  const { user } = useAuth();
  const maySeeAnalysis = useCan("seeAnalysis");
  const [consent, setConsent] = useState(false);
  const [text, setText] = useState("");
  const [answers, setAnswers] = useState(() => newAnswers(loadRemembered(user?.id)));
  const [missing, setMissing] = useState<(keyof CaptureAnswers)[]>([]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Saved>();
  const [rec, setRec] = useState<"idle" | "starting" | "rec" | "done">("idle");
  const [recError, setRecError] = useState("");
  const [recording, setRecording] = useState<Blob>();
  const [transcript, setTranscript] = useState<"none" | "busy" | "done" | "empty">("none");
  const [audioUrl, setAudioUrl] = useState<string>();
  const [busy, setBusy] = useState(false);
  const consentBox = useRef<HTMLInputElement>(null);
  const { t } = useT();
  const recorder = useMediaRecorder();

  const answer =
    <K extends keyof CaptureAnswers>(name: K) =>
    (value: CaptureAnswers[K]) => {
      setAnswers((current) => ({ ...current, [name]: value }));
      setMissing((current) => current.filter((x) => x !== name));
    };
  const choice = (name: "age_band" | "gender" | "sub_county" | "label") => ({
    label: t(FIELD_LABEL[name]),
    value: answers[name],
    placeholder: t("choose"),
    invalid: missing.includes(name),
    onChange: answer(name),
  });

  useEffect(
    () => () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    },
    [audioUrl],
  );

  /** Nothing about this narrator may be left for the next one. */
  function clearForm() {
    setConsent(false);
    setText("");
    setAnswers(newAnswers(loadRemembered(user?.id)));
    setMissing([]);
    setError("");
    setAudioUrl(undefined);
    setRecording(undefined);
    setRec("idle");
    setRecError("");
    setTranscript("none");
  }

  function recordAnother() {
    setSaved(undefined);
    // The form is back after this render.
    requestAnimationFrame(() => consentBox.current?.focus());
  }

  /**
   * Only our own server gets the recording. The browser's built-in speech recognition must not be
   * used here: it sends the narrator's voice to the browser's maker.
   */
  async function transcribe(audio: Blob) {
    setRecError("");
    setTranscript("busy");
    try {
      const { transcript: spoken } = await api.transcribeAudio(
        audio,
        answers.language.toLowerCase(),
      );
      if (spoken) setText((prev) => (prev ? `${prev} ${spoken}` : spoken));
      setTranscript(spoken ? "done" : "empty");
    } catch (err) {
      setTranscript("none");
      setRecError(t("notTranscribed", { reason: errorMessage(err, "") }));
    }
  }

  async function toggleRec() {
    if (rec === "rec") {
      recorder.stop();
      return;
    }
    // The voice leaves this device to be transcribed, so consent comes first here too.
    if (!consent) return;
    if (!answers.language) {
      setMissing(["language"]);
      setRecError(t("languageFirst"));
      return;
    }
    setRecError("");
    setTranscript("none");
    setRecording(undefined);
    setRec("starting");
    try {
      const started = await recorder.start({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        // Short slices so chunks are never empty on short recordings
        timesliceMs: 250,
        onStop: (audio) => {
          setAudioUrl(URL.createObjectURL(audio));
          setRecording(audio);
          setRec("done");
          void transcribe(audio);
        },
      });
      setRec(started ? "rec" : "idle");
    } catch (err) {
      // Never fill in text here: anything in the box can be submitted as a real narrative.
      setRec("idle");
      setRecError(microphoneErrorMessage(err));
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!consent) {
      setError(t("consentRequired"));
      return;
    }
    // The API trims too; marker positions in its reply refer to the trimmed text.
    const narrative = text.trim();
    if (narrative.length < 10) {
      setError(t("narrativeRequired"));
      return;
    }
    const open = unanswered(answers);
    setMissing(open);
    if (open.length) {
      setError(t("pleaseAnswer", { fields: open.map((x) => t(FIELD_LABEL[x])).join(", ") }));
      return;
    }
    setBusy(true);
    try {
      const outcome = await outbox.submit({ ...answers, narrative, consent_given: consent });
      try {
        if (user) localStorage.setItem(rememberedKey(user.id), toRemembered(answers));
      } catch {
        // Only means choosing them again next time.
      }
      if (outcome.status === "queued") {
        setSaved({ id: pseudonym(outcome.id), queued: true });
      } else {
        const { narrative_id, analysis } = outcome.response;
        const id = pseudonym(narrative_id);
        setSaved({
          id,
          queued: false,
          result:
            maySeeAnalysis && analysis
              ? {
                  label: answers.label,
                  analysis: {
                    a: toAnalysis(analysis, narrative, answers.language === "Maa" ? "maa" : "sw"),
                    id,
                    text: narrative,
                    notes: analysis.cultural_context_notes || "",
                  },
                }
              : undefined,
        });
      }
      // An empty form also keeps the narrative from being saved twice.
      clearForm();
    } catch (err) {
      setError(errorMessage(err, t("submissionFailed")));
    } finally {
      setBusy(false);
    }
  }

  if (saved) {
    return (
      <>
        <OutboxPanel />
        <div className="grid gap-6 md:grid-cols-2">
          <SavedPanel id={saved.id} queued={saved.queued} onRecordAnother={recordAnother} />
          {saved.result && (
            <div className="card-soft min-w-0 p-6">
              <ResultPanel result={saved.result.analysis} groundTruth={saved.result.label} />
            </div>
          )}
        </div>
      </>
    );
  }

  const recorderActive = rec === "starting" || rec === "rec" || transcript === "busy";
  return (
    <>
      <OutboxPanel />
      <form onSubmit={submit} noValidate className="card-soft max-w-3xl space-y-6 p-5 sm:p-6">
        <section aria-labelledby="step-consent" className="space-y-3">
          <h2 id="step-consent" className="text-xl">
            {t("stepConsent")}
          </h2>
          <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border-2 border-dashed border-primary/40 p-4">
            <input
              ref={consentBox}
              type="checkbox"
              checked={consent}
              // What is being said or sent now was agreed to; it has to end first.
              disabled={busy || recorderActive}
              onChange={(e) => setConsent(e.target.checked)}
              className="h-6 w-6 shrink-0 accent-primary"
            />
            <span>
              <b>{t("consentGiven")}</b> {t("consentText")}
            </span>
          </label>
          {!consent && (
            <p role="note" className="text-sm text-muted-foreground">
              {t("lockedUntilConsent")}
            </p>
          )}
        </section>
        <fieldset
          disabled={!consent || busy}
          aria-labelledby="step-narrative"
          className="min-w-0 space-y-5 disabled:opacity-60"
        >
          <h2 id="step-narrative" className="text-xl">
            {t("stepNarrative")}
          </h2>
          <Field label={t("narrativeLanguage")} large>
            <div role="group" aria-label={t("narrativeLanguage")} className="flex flex-wrap gap-2">
              {LANGUAGES.map((l) => (
                <button
                  key={l.value}
                  type="button"
                  aria-pressed={answers.language === l.value}
                  // The recording is transcribed in the language it was started with.
                  disabled={recorderActive}
                  onClick={() => {
                    answer("language")(l.value);
                    if (!recording) setRecError(""); // it asked for the language
                  }}
                  className={`min-h-11 rounded-full border px-4 text-sm transition ${answers.language === l.value ? "border-primary bg-primary text-primary-foreground" : `bg-card hover:bg-muted ${missing.includes("language") ? "border-destructive" : ""}`}`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </Field>
          <Field label={t("narrative")} large>
            <textarea
              aria-label={t("narrative")}
              rows={6}
              maxLength={NARRATIVE_MAX_CHARS}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("narrativePlaceholder")}
              className={fieldClass}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={toggleRec}
              disabled={rec === "starting" || transcript === "busy"}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm disabled:opacity-50"
            >
              {rec === "rec" ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              {rec === "rec" ? t("stopRecording") : t("oralCapture")}
            </button>
            {audioUrl && <audio controls src={audioUrl} className="h-9 max-w-full" />}
            {rec === "done" && (
              <span role="status" className="text-xs text-muted-foreground">
                {transcript === "busy" && t("transcribing")}
                {transcript === "done" && t("transcribed")}
                {transcript === "empty" && t("noSpeech")}
              </span>
            )}
          </div>
          {recError && (
            <div className="flex flex-wrap items-center gap-3 text-sm text-destructive">
              <p role="alert">{recError}</p>
              {recording && (
                <button
                  type="button"
                  onClick={() => transcribe(recording)}
                  className="min-h-11 rounded-full border border-destructive/40 px-4"
                >
                  {t("transcribeAgain")}
                </button>
              )}
            </div>
          )}
          <p className="text-xs text-muted-foreground">{t("recordingPrivacy")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              {...choice("age_band")}
              options={AGE_BANDS}
              format={(o) => optionLabel(t, o)}
            />
            <SelectField
              {...choice("gender")}
              options={GENDERS}
              format={(o) => optionLabel(t, o)}
            />
            <SelectField {...choice("sub_county")} options={SUB_COUNTY_NAMES} />
            <Field label={t("sourceOrg")}>
              <input
                className={fieldClass}
                maxLength={SOURCE_ORG_MAX_CHARS}
                value={answers.source_org}
                onChange={(e) => answer("source_org")(e.target.value)}
                aria-label={t("sourceOrg")}
                aria-invalid={missing.includes("source_org")}
              />
            </Field>
          </div>
          <SelectField
            {...choice("label")}
            large
            options={LABELS}
            format={(o) => optionLabel(t, o)}
          />
          <FormError>{error}</FormError>
          <button
            type="submit"
            // A transcript still on its way belongs to this narrative.
            disabled={busy || recorderActive}
            className={submitClass}
          >
            {busy ? t("saving") : t("saveNarrative")}
          </button>
        </fieldset>
      </form>
    </>
  );
}
