import { Mic, Square, Trash2 } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FormError, fieldClass } from "@/components/form-fields";
import { RevealButton } from "@/components/StoryText";
import { useT } from "@/lib/i18n";
import {
  NARRATIVE_MAX_CHARS,
  NARRATIVE_MIN_CHARS,
  canRecordVoice,
  type NarrativeLanguage,
} from "@/shared/domain";
import { StepFrame, primaryButton, secondaryButton } from "./step-frame";
import type { Voice } from "./use-voice";

const LANGUAGES: { label: string; value: NarrativeLanguage }[] = [
  { label: "English", value: "English" },
  { label: "Kiswahili", value: "Swahili" },
  { label: "Maa", value: "Maa" },
];

export function StoryStep({
  language,
  onLanguage,
  text,
  onText,
  voice,
  onBack,
  onNext,
  children,
}: {
  language: NarrativeLanguage | "";
  onLanguage: (language: NarrativeLanguage) => void;
  text: string;
  onText: (text: string) => void;
  voice: Voice;
  onBack: () => void;
  onNext: () => void;
  children?: React.ReactNode;
}) {
  const { t } = useT();
  const [shown, setShown] = useState(true);
  const [error, setError] = useState("");
  /** What the user is asked about: the recording that is running, or all of the story. */
  const [deleting, setDeleting] = useState<"take" | "all">();
  const { state, transcript } = voice;
  const mayDelete = state === "recording" || (!voice.active && !!(text || voice.audioUrl));
  const mayRecord = canRecordVoice(language);

  const next = () => {
    if (!language) return setError(t("pleaseAnswer", { fields: t("narrativeLanguage") }));
    if (text.trim().length < NARRATIVE_MIN_CHARS)
      return setError(t("narrativeRequired", { n: NARRATIVE_MIN_CHARS }));
    onNext();
  };
  const toggleRecording = () => {
    if (state === "recording") return voice.stop();
    if (!language) return setError(t("languageFirst"));
    setError("");
    void voice.start(language);
  };

  const deleteIt = () => {
    voice.discard();
    if (deleting === "all") onText("");
    setError("");
    setShown(true);
    setDeleting(undefined);
  };

  return (
    <StepFrame step="story">
      <div className="space-y-2">
        <p className="font-semibold">{t("narrativeLanguage")}</p>
        <div role="group" aria-label={t("narrativeLanguage")} className="flex flex-wrap gap-2">
          {LANGUAGES.map((l) => (
            <button
              key={l.value}
              type="button"
              aria-pressed={language === l.value}
              // The recording is transcribed in the language it was started with.
              disabled={voice.active}
              onClick={() => {
                setError("");
                onLanguage(l.value);
              }}
              className={`btn px-4 sm:px-5 ${language === l.value ? "btn-primary" : "btn-secondary"}`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <div className="flex min-h-12 items-center justify-between gap-2">
          <label htmlFor="story" className="font-semibold">
            {t("narrative")}
          </label>
          {text && <RevealButton shown={shown} onChange={setShown} />}
        </div>
        {shown || !text ? (
          <textarea
            id="story"
            rows={8}
            maxLength={NARRATIVE_MAX_CHARS}
            value={text}
            onChange={(e) => {
              setError("");
              setShown(true);
              onText(e.target.value);
            }}
            placeholder={t("narrativePlaceholder")}
            // Spelling checks of some browsers send the text elsewhere.
            spellCheck={false}
            autoComplete="off"
            className={`${fieldClass} min-h-56 px-4 py-3 text-lg leading-relaxed`}
          />
        ) : (
          <p className="grid min-h-56 place-items-center rounded-xl border bg-muted text-muted-foreground">
            {t("storyHidden")}
          </p>
        )}
      </div>
      <div className="panel space-y-3">
        <button
          type="button"
          onClick={toggleRecording}
          disabled={!mayRecord || state === "starting" || transcript === "busy"}
          aria-describedby="voice-note"
          className={`btn w-full ${state === "recording" ? "btn-danger border-destructive" : "btn-secondary"}`}
        >
          {state === "recording" ? (
            <Square aria-hidden className="h-5 w-5" />
          ) : (
            <Mic aria-hidden className="h-5 w-5" />
          )}
          {t(state === "recording" ? "stopRecording" : "oralCapture")}
        </button>
        {mayRecord && (
          <>
            {voice.audioUrl && <audio controls src={voice.audioUrl} className="h-12 w-full" />}
            <p role="status" className="text-sm font-medium empty:hidden">
              {transcript === "busy" && t("transcribing")}
              {transcript === "done" && t("transcribed")}
              {transcript === "empty" && t("noSpeech")}
            </p>
            <FormError>{voice.error}</FormError>
            {voice.retry && (
              <button type="button" onClick={voice.retry} className={secondaryButton}>
                {t("transcribeAgain")}
              </button>
            )}
          </>
        )}
        {mayDelete && (
          <button
            type="button"
            onClick={() => setDeleting(state === "recording" ? "take" : "all")}
            className={secondaryButton}
          >
            <Trash2 aria-hidden className="h-5 w-5" />
            {t(state === "recording" ? "deleteTake" : "startAgain")}
          </button>
        )}
        <p id="voice-note" className={mayRecord ? "type-meta" : "text-sm font-medium"}>
          {t(mayRecord ? "recordingPrivacy" : "maaTypeStory")}
        </p>
      </div>
      <FormError>{error}</FormError>
      <div className="grid grid-cols-[2fr_3fr] gap-3">
        <button type="button" onClick={onBack} disabled={voice.active} className={secondaryButton}>
          {t("back")}
        </button>
        {/* A transcript still on its way belongs to this story. */}
        <button type="button" onClick={next} disabled={voice.active} className={primaryButton}>
          {t("next")}
        </button>
      </div>
      {children}
      {deleting && (
        <ConfirmDialog
          title={t(deleting === "take" ? "deleteTake" : "startAgain")}
          confirm={t("withdrawYes")}
          onConfirm={deleteIt}
          onCancel={() => setDeleting(undefined)}
        >
          {t(deleting === "take" ? "deleteTakeSure" : "startAgainSure")}
        </ConfirmDialog>
      )}
    </StepFrame>
  );
}
