import { useState } from "react";
import { translate, useT } from "@/lib/i18n";
import { CONSENT_SCRIPT } from "@/shared/capture";
import { StepFrame, primaryButton, secondaryButton } from "./step-frame";

const SCRIPT_LANGS = [
  ["en", "English"],
  ["sw", "Kiswahili"],
] as const;

/** Nothing can be written or recorded before the narrator has said yes. */
export function ConsentStep({
  hasStory,
  onYes,
  onNo,
}: {
  /** Whether saying no now would delete something. */
  hasStory: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  const { t, lang } = useT();
  const [script, setScript] = useState<"en" | "sw">(lang === "en" ? "en" : "sw");
  const [state, setState] = useState<"asking" | "stopping" | "refused">("asking");

  if (state === "refused") {
    return (
      <StepFrame step="consent" title={t("consentRefused")}>
        <p role="status">{t("consentRefusedText")}</p>
        <button type="button" onClick={() => setState("asking")} className={primaryButton}>
          {t("askAgain")}
        </button>
      </StepFrame>
    );
  }
  const refuse = () => {
    onNo();
    setState("refused");
  };
  return (
    <StepFrame step="consent">
      <div role="group" aria-label={t("scriptLanguage")} className="flex gap-2">
        {SCRIPT_LANGS.map(([value, name]) => (
          <button
            key={value}
            type="button"
            aria-pressed={script === value}
            onClick={() => setScript(value)}
            className={`min-h-12 flex-1 rounded-full border px-4 font-medium ${script === value ? "border-ink bg-ink text-ink-foreground" : "bg-card"}`}
          >
            {name}
          </button>
        ))}
      </div>
      <p className="text-sm font-semibold">{t("readAloud")}</p>
      {script === "sw" && (
        <p role="note" className="rounded-xl border-2 border-warning px-4 py-3 text-sm">
          {t("scriptUnchecked")}
        </p>
      )}
      <div lang={script} className="space-y-4 rounded-xl bg-muted p-4 text-lg leading-relaxed">
        <p>{translate(script, "scriptIntro")}</p>
        {CONSENT_SCRIPT.map(([title, text]) => (
          <div key={title}>
            <h3 className="font-sans text-base font-bold">{translate(script, title)}</h3>
            <p>{translate(script, text)}</p>
          </div>
        ))}
        <p className="font-bold">{translate(script, "scriptAsk")}</p>
      </div>
      {state === "stopping" ? (
        <div role="alertdialog" aria-label={t("consentStop")} className="space-y-3">
          <p className="font-medium">{t("consentStop")}</p>
          <button type="button" onClick={refuse} className={secondaryButton}>
            {t("withdrawYes")}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => setState("asking")}
            className={secondaryButton}
          >
            {t("cancel")}
          </button>
        </div>
      ) : (
        <div lang={script} className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={onYes} className={primaryButton}>
            {translate(script, "consentYes")}
          </button>
          <button
            type="button"
            onClick={() => (hasStory ? setState("stopping") : refuse())}
            className={`${secondaryButton} border-2 border-ink`}
          >
            {translate(script, "consentNo")}
          </button>
        </div>
      )}
    </StepFrame>
  );
}
