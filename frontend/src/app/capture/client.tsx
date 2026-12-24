"use client";

import { useEffect, useState } from "react";
import { Mic, Square } from "lucide-react";
import { OutboxPanel } from "@/components/OutboxPanel";
import { Field, SelectField, fieldClass } from "@/components/form-fields";
import { microphoneErrorMessage, useMediaRecorder } from "@/hooks/use-media-recorder";
import { toAnalysis } from "@/lib/analysis";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { outbox } from "@/lib/outbox";
import {
  AGE_BANDS,
  DEFAULT_SOURCE_ORG,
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

const LANGUAGES: { label: string; value: NarrativeLanguage }[] = [
  { label: "English", value: "English" },
  { label: "Kiswahili", value: "Swahili" },
  { label: "Maa", value: "Maa" },
];

export default function CaptureClient() {
  const [text, setText] = useState("");
  const [language, setLanguage] = useState<NarrativeLanguage>("English");
  const [ageBand, setAgeBand] = useState("26–35");
  const [gender, setGender] = useState("Female");
  const [subCounty, setSubCounty] = useState<string>(SUB_COUNTY_NAMES[0]);
  const [sourceOrg, setSourceOrg] = useState(DEFAULT_SOURCE_ORG);
  const [groundTruth, setGroundTruth] = useState("FGM");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<CaptureResult | null>(null);
  const [rec, setRec] = useState<"idle" | "rec" | "done">("idle");
  const [recError, setRecError] = useState("");
  const [recording, setRecording] = useState<Blob>();
  const [transcript, setTranscript] = useState<"none" | "busy" | "done" | "empty">("none");
  const [audioUrl, setAudioUrl] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState(false);
  const { t } = useT();
  const recorder = useMediaRecorder();

  useEffect(
    () => () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    },
    [audioUrl],
  );

  /**
   * Only our own server gets the recording. The browser's built-in speech recognition must not be
   * used here: it sends the narrator's voice to the browser's maker.
   */
  async function transcribe(audio: Blob) {
    setRecError("");
    setTranscript("busy");
    try {
      const { transcript: spoken } = await api.transcribeAudio(audio, language.toLowerCase());
      if (spoken) setText((prev) => (prev ? `${prev} ${spoken}` : spoken));
      setTranscript(spoken ? "done" : "empty");
    } catch (err) {
      setTranscript("none");
      setRecError(`Not transcribed. ${errorMessage(err, "")} You can also type the narrative.`);
    }
  }

  async function toggleRec() {
    if (rec === "rec") {
      recorder.stop();
      return;
    }
    setRecError("");
    setTranscript("none");
    setRecording(undefined);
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
      if (!started) return;
      setRec("rec");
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
      setError("Consent required — nothing is stored or analysed without informed consent.");
      return;
    }
    // The API trims too; marker positions in its reply refer to the trimmed text.
    const narrative = text.trim();
    if (narrative.length < 10) {
      setError("Please enter or transcribe the narrative first.");
      return;
    }
    setBusy(true);
    setQueued(false);
    try {
      const outcome = await outbox.submit({
        narrative,
        language,
        age_band: ageBand,
        gender,
        sub_county: subCounty,
        source_org: sourceOrg,
        label: groundTruth,
        consent_given: consent,
      });
      if (outcome.status === "queued") {
        // Safe in the outbox. An empty form keeps it from being submitted twice.
        setText("");
        setConsent(false);
        setResult(null);
        setAudioUrl(undefined);
        setRecording(undefined);
        setRec("idle");
        setQueued(true);
        return;
      }
      const res = outcome.response;
      setResult({
        a: toAnalysis(res.analysis, narrative, language === "Maa" ? "maa" : "sw"),
        id: pseudonym(res.narrative_id),
        text: narrative,
        notes: res.analysis.cultural_context_notes || "",
      });
    } catch (err) {
      setError(errorMessage(err, "Submission failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <OutboxPanel />
      <div className="grid gap-6 md:grid-cols-2">
        <div className="card-soft p-6">
          <form onSubmit={submit} className="space-y-5">
            <Field label="Narrative language" large>
              <div className="flex gap-2">
                {LANGUAGES.map((l) => (
                  <button
                    key={l.value}
                    type="button"
                    onClick={() => setLanguage(l.value)}
                    className={`rounded-full px-4 py-1.5 text-sm transition ${language === l.value ? "bg-primary text-primary-foreground" : "border bg-card text-muted-foreground hover:bg-muted"}`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Narrative" large>
              <textarea
                aria-label="Narrative"
                rows={6}
                maxLength={NARRATIVE_MAX_CHARS}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Type or record the narrative here…"
                className={fieldClass}
              />
            </Field>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleRec}
                disabled={transcript === "busy"}
                className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm disabled:opacity-50"
              >
                {rec === "rec" ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                {rec === "rec" ? "Stop recording" : "Oral capture"}
              </button>
              {audioUrl && <audio controls src={audioUrl} className="h-9" />}
              {rec === "done" && (
                <span role="status" className="text-xs text-muted-foreground">
                  {transcript === "busy" && "Transcribing on your server…"}
                  {transcript === "done" && "Transcribed ✓ Check the text before you submit it."}
                  {transcript === "empty" && "Recorded, but no speech was recognised"}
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
                    className="rounded-full border border-destructive/40 px-4 py-1.5"
                  >
                    Transcribe again
                  </button>
                )}
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Recordings are transcribed on the Kinga Binti server only, and are not kept there.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField
                label="Age band"
                value={ageBand}
                options={AGE_BANDS}
                onChange={setAgeBand}
              />
              <SelectField label="Gender" value={gender} options={GENDERS} onChange={setGender} />
              <SelectField
                label="Sub-county"
                value={subCounty}
                options={SUB_COUNTY_NAMES}
                onChange={setSubCounty}
              />
              <Field label="Source organisation">
                <input
                  className={fieldClass}
                  required
                  maxLength={SOURCE_ORG_MAX_CHARS}
                  value={sourceOrg}
                  onChange={(e) => setSourceOrg(e.target.value)}
                  placeholder="Source organisation"
                />
              </Field>
            </div>
            <SelectField
              label="Ground-truth annotation"
              large
              value={groundTruth}
              options={LABELS}
              onChange={setGroundTruth}
            />
            <label className="flex cursor-pointer gap-3 rounded-xl border-2 border-dashed border-primary/40 p-4">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-1 h-4 w-4 accent-primary"
              />
              <span className="text-sm">
                <b>Informed consent given.</b> The narrator understands how this is used and can
                withdraw at any time.
              </span>
            </label>
            {error && (
              <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {error}
              </p>
            )}
            <button
              type="submit"
              // A transcript still on its way belongs to this narrative.
              disabled={busy || transcript === "busy"}
              className="w-full rounded-full bg-primary py-3 font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-50"
            >
              {busy ? "Analysing…" : "Analyse narrative"}
            </button>
          </form>
        </div>
        <div className="card-soft p-6">
          {result ? (
            // Keyed by record so each new analysis opens on the overview.
            <ResultPanel key={result.id} result={result} groundTruth={groundTruth} />
          ) : (
            <div className="grid h-full place-items-center py-16 text-center text-muted-foreground">
              <div>
                <p className="font-display text-2xl text-foreground">
                  {queued ? t("savedTitle") : "Awaiting narrative"}
                </p>
                <p role="status" className="mt-2 text-sm">
                  {queued
                    ? t("savedHint")
                    : "Results, highlighted terms and confidence appear here."}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
