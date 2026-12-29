import { Volume2 } from "lucide-react";
import { useState } from "react";
import { Notice } from "@/components/Notice";
import { translate, useT } from "@/lib/i18n";
import { CONSENT_SCRIPT } from "@/shared/capture";
import { UNDER_18_CONFIRMED } from "@/shared/domain";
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
      {!UNDER_18_CONFIRMED && <Notice tone="warning">{t("adultsOnly")}</Notice>}
      <div
        role="group"
        aria-label={t("scriptLanguage")}
        className="flex gap-1 rounded-full bg-muted p-1"
      >
        {SCRIPT_LANGS.map(([value, name]) => (
          <button
            key={value}
            type="button"
            aria-pressed={script === value}
            onClick={() => setScript(value)}
            className={`min-h-12 flex-1 rounded-full px-4 font-semibold transition-colors ${script === value ? "bg-primary text-primary-foreground" : "hover:bg-card"}`}
          >
            {name}
          </button>
        ))}
      </div>
      <p className="flex items-center gap-2 font-semibold">
        <Volume2 aria-hidden className="h-5 w-5 shrink-0 text-primary" />
        {t("readAloud")}
      </p>
      {script === "sw" && (
        <Notice tone="warning" role="note" className="text-sm">
          {t("scriptUnchecked")}
        </Notice>
      )}
      <div
        lang={script}
        className="panel space-y-5 p-5 text-lg leading-relaxed sm:p-7 sm:leading-loose"
      >
        <p>{translate(script, "scriptIntro")}</p>
        {CONSENT_SCRIPT.map(([title, text]) => (
          <div key={title} className="border-t border-foreground/15 pt-5">
            <h3 className="mb-1 font-sans text-base font-bold tracking-normal">
              {translate(script, title)}
            </h3>
            <p>{translate(script, text)}</p>
          </div>
        ))}
        <p className="border-t border-foreground/15 pt-5 font-bold">
          {translate(script, "scriptAsk")}
        </p>
      </div>
      {state === "stopping" ? (
        <div role="alertdialog" aria-label={t("consentStop")} className="space-y-3">
          <p className="font-medium">{t("consentStop")}</p>
          <button type="button" onClick={refuse} className="btn btn-danger w-full">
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
