import { Field, FormError, SelectField, fieldClass } from "@/components/form-fields";
import { optionLabel, useT } from "@/lib/i18n";
import { FIELD_LABEL, UNDER_18, type CaptureAnswers } from "@/shared/capture";
import {
  AGE_BANDS,
  GENDERS,
  LABELS,
  SOURCE_ORG_MAX_CHARS,
  SUB_COUNTY_NAMES,
} from "@/shared/domain";
import { StepFrame, primaryButton, secondaryButton } from "./step-frame";

export function DetailsStep({
  answers,
  missing,
  onAnswer,
  error,
  busy,
  onBack,
  onSave,
  children,
}: {
  answers: CaptureAnswers;
  missing: (keyof CaptureAnswers)[];
  onAnswer: (name: keyof CaptureAnswers, value: string) => void;
  error: string;
  busy: boolean;
  onBack: () => void;
  onSave: () => void;
  children?: React.ReactNode;
}) {
  const { t } = useT();
  const choice = (name: "age_band" | "gender" | "sub_county" | "label") => ({
    large: true,
    label: t(FIELD_LABEL[name]),
    value: answers[name],
    placeholder: t("choose"),
    invalid: missing.includes(name),
    format: (option: string) => optionLabel(t, option),
    onChange: (value: string) => onAnswer(name, value),
  });
  return (
    <StepFrame step="details">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <fieldset disabled={busy} className="min-w-0 space-y-5">
          <SelectField {...choice("age_band")} options={AGE_BANDS} />
          {answers.age_band === UNDER_18 && (
            <div role="alert" className="space-y-1 rounded-xl border-2 border-destructive p-4">
              <p className="font-bold">{t("under18Title")}</p>
              <p>{t("under18Text")}</p>
            </div>
          )}
          <SelectField {...choice("gender")} options={GENDERS} />
          <SelectField {...choice("sub_county")} options={SUB_COUNTY_NAMES} />
          <Field label={t("sourceOrg")} large>
            <input
              className={fieldClass}
              maxLength={SOURCE_ORG_MAX_CHARS}
              value={answers.source_org}
              onChange={(e) => onAnswer("source_org", e.target.value)}
              aria-label={t("sourceOrg")}
              aria-invalid={missing.includes("source_org")}
            />
          </Field>
          <SelectField {...choice("label")} options={LABELS} />
          <FormError>{error}</FormError>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={onBack} className={secondaryButton}>
              {t("back")}
            </button>
            <button type="submit" className={primaryButton}>
              {busy ? t("saving") : t("saveNarrative")}
            </button>
          </div>
        </fieldset>
      </form>
      {children}
    </StepFrame>
  );
}
