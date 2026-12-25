import { Mic, Square } from "lucide-react";
import { useState } from "react";
import { FormError, fieldClass } from "@/components/form-fields";
import { RevealButton } from "@/components/StoryText";
import { useT } from "@/lib/i18n";
import { useReveal } from "@/lib/privacy";
import { NARRATIVE_MAX_CHARS, NARRATIVE_MIN_CHARS, type NarrativeLanguage } from "@/shared/domain";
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
  // Whoever is writing sees the text; after Hide it stays covered.
  const [shown, setShown] = useReveal(true);
  const [error, setError] = useState("");
  const { state, transcript } = voice;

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

  return (
    <StepFrame step="story">
      <div className="space-y-2">
        <p className="font-medium">{t("narrativeLanguage")}</p>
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
              className={`min-h-12 rounded-full border px-5 font-medium disabled:opacity-60 ${language === l.value ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <div className="flex min-h-12 items-center justify-between gap-2">
          <label htmlFor="story" className="font-medium">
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
            className={`${fieldClass} text-base`}
          />
        ) : (
          <p className="grid min-h-40 place-items-center rounded-xl border bg-muted">
            {t("storyHidden")}
          </p>
        )}
      </div>
      <div className="space-y-3">
        <button
          type="button"
          onClick={toggleRecording}
          disabled={state === "starting" || transcript === "busy"}
          className={`${secondaryButton} inline-flex items-center justify-center gap-2 ${state === "recording" ? "border-destructive text-destructive" : ""}`}
        >
          {state === "recording" ? (
            <Square aria-hidden className="h-5 w-5" />
          ) : (
            <Mic aria-hidden className="h-5 w-5" />
          )}
          {t(state === "recording" ? "stopRecording" : "oralCapture")}
        </button>
        {voice.audioUrl && <audio controls src={voice.audioUrl} className="h-12 w-full" />}
        <p role="status" className="text-sm empty:hidden">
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
        <p className="text-sm text-muted-foreground">{t("recordingPrivacy")}</p>
      </div>
      <FormError>{error}</FormError>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={onBack} disabled={voice.active} className={secondaryButton}>
          {t("back")}
        </button>
        {/* A transcript still on its way belongs to this story. */}
        <button type="button" onClick={next} disabled={voice.active} className={primaryButton}>
          {t("next")}
        </button>
      </div>
      {children}
    </StepFrame>
  );
}
