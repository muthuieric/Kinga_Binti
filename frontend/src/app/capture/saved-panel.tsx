import { useT } from "@/lib/i18n";
import { StepFrame, primaryButton } from "./step-frame";

/** Never says what the keywords suggest: the narrator may be watching. */
export function SavedPanel({
  code,
  queued,
  onRecordAnother,
}: {
  code: string;
  queued: boolean;
  onRecordAnother: () => void;
}) {
  const { t } = useT();
  return (
    <StepFrame step="saved" title={t(queued ? "savedTitle" : "saved")}>
      <p role="status">{t(queued ? "savedHint" : "savedOnServer")}</p>
      <div className="rounded-xl bg-muted p-4">
        <p className="text-sm">{t("withdrawalCode")}</p>
        <p className="font-mono text-2xl font-bold break-all select-all">{code}</p>
      </div>
      <div className="space-y-1">
        <p className="font-semibold">{t("codeOptional")}</p>
        <p>{t("codeWarning")}</p>
      </div>
      <button type="button" onClick={onRecordAnother} className={primaryButton}>
        {t("recordAnother")}
      </button>
    </StepFrame>
  );
}
