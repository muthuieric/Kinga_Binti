import { Field, FormError, SelectField, fieldClass } from "@/components/form-fields";
import { Notice } from "@/components/Notice";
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
        <fieldset disabled={busy} className="grid min-w-0 gap-5 sm:grid-cols-2 [&>*]:min-w-0">
          <SelectField {...choice("age_band")} options={AGE_BANDS} />
          {/* Right below its cause on a phone, below both fields on a wide screen. */}
          {answers.age_band === UNDER_18 && (
            <Notice tone="danger" role="alert" className="sm:order-1 sm:col-span-2">
              <p className="font-bold">{t("under18Title")}</p>
              <p className="mt-1">{t("under18Text")}</p>
            </Notice>
          )}
          <SelectField {...choice("gender")} options={GENDERS} />
          <div className="contents sm:[&>*]:order-2">
            <SelectField {...choice("sub_county")} options={SUB_COUNTY_NAMES} />
            <Field label={t("sourceOrg")}>
              <input
                className={fieldClass}
                maxLength={SOURCE_ORG_MAX_CHARS}
                value={answers.source_org}
                onChange={(e) => onAnswer("source_org", e.target.value)}
                aria-label={t("sourceOrg")}
                aria-invalid={missing.includes("source_org")}
              />
            </Field>
            <div className="sm:col-span-2">
              <SelectField {...choice("label")} options={LABELS} />
            </div>
            {error && (
              <div className="sm:col-span-2">
                <FormError>{error}</FormError>
              </div>
            )}
            <div className="mt-1 grid grid-cols-[2fr_3fr] gap-3 sm:col-span-2">
              <button type="button" onClick={onBack} className={secondaryButton}>
                {t("back")}
              </button>
              <button type="submit" className={primaryButton}>
                {busy ? t("saving") : t("saveNarrative")}
              </button>
            </div>
          </div>
        </fieldset>
      </form>
      {children}
    </StepFrame>
  );
}
