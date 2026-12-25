import { Check, CloudUpload } from "lucide-react";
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
  const Icon = queued ? CloudUpload : Check;
  return (
    <StepFrame step="saved" title={t(queued ? "savedTitle" : "saved")}>
      <div className="flex items-center gap-4">
        <span
          aria-hidden
          className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-muted text-success"
        >
          <Icon className="h-7 w-7" />
        </span>
        <p role="status" className="text-lg leading-snug">
          {t(queued ? "savedHint" : "savedOnServer")}
        </p>
      </div>
      <div className="panel px-5 py-6 text-center">
        <p className="type-meta">{t("withdrawalCode")}</p>
        <p className="mt-1 font-mono text-2xl font-bold tracking-wide break-all select-all sm:text-3xl">
          {code}
        </p>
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
