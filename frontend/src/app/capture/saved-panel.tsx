import { useEffect, useRef } from "react";
import { submitClass } from "@/components/form-fields";
import { useT } from "@/lib/i18n";

/** Shown instead of the form. Never says what the keywords suggest: the narrator may be watching. */
export function SavedPanel({
  id,
  queued,
  onRecordAnother,
}: {
  id: string;
  queued: boolean;
  onRecordAnother: () => void;
}) {
  const { t } = useT();
  const heading = useRef<HTMLHeadingElement>(null);
  // The button that was pressed is gone, so screen readers and the page continue here.
  useEffect(() => heading.current?.focus(), []);
  return (
    <section aria-labelledby="saved" className="card-soft h-fit space-y-5 p-6">
      <div>
        <h2 id="saved" ref={heading} tabIndex={-1} className="text-3xl outline-none">
          {queued ? t("savedTitle") : t("saved")}
        </h2>
        <p role="status" className="mt-2">
          {queued ? t("savedHint") : t("savedOnServer")}
        </p>
      </div>
      <p>
        <span className="block text-sm text-muted-foreground">{t("reference")}</span>
        <span className="font-mono text-xl break-all select-all">{id}</span>
      </p>
      <div>
        <h3 className="text-lg">{t("nextSteps")}</h3>
        <ul className="mt-2 list-disc space-y-2 pl-5">
          <li>{t("nextReference")}</li>
          <li>{t("nextWithdraw")}</li>
          <li>{queued ? t("nextReviewLater") : t("nextReview")}</li>
        </ul>
      </div>
      <button type="button" onClick={onRecordAnother} className={submitClass}>
        {t("recordAnother")}
      </button>
    </section>
  );
}
