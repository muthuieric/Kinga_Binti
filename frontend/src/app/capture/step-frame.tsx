import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n";
import { CAPTURE_STEPS, STEP_NAME, type CaptureStep } from "@/shared/capture";

export const primaryButton =
  "min-h-12 w-full rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-50";
export const secondaryButton =
  "min-h-12 w-full rounded-full border bg-card px-6 py-3 font-semibold disabled:opacity-50";

/** One screen of the recording: how far it is, its name, and its content. */
export function StepFrame({
  step,
  title,
  children,
}: {
  step: CaptureStep;
  /** Instead of the name of the step. */
  title?: string;
  children: React.ReactNode;
}) {
  const { t } = useT();
  const heading = useRef<HTMLHeadingElement>(null);
  const at = CAPTURE_STEPS.indexOf(step);
  useEffect(() => {
    // The button that was pressed is gone, so screen readers and the page continue here.
    heading.current?.focus({ preventScroll: true });
    window.scrollTo?.({ top: 0 });
  }, [step]);
  return (
    <div className="card-soft mx-auto max-w-2xl space-y-5 p-4 sm:p-6">
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          {t("stepOf", { n: at + 1, total: CAPTURE_STEPS.length })}
        </p>
        <div aria-hidden className="grid grid-cols-4 gap-1.5">
          {CAPTURE_STEPS.map((name, i) => (
            <span
              key={name}
              className={`h-2 rounded-full ${i <= at ? "bg-primary" : "bg-foreground/20"}`}
            />
          ))}
        </div>
        <h2 ref={heading} tabIndex={-1} className="text-2xl outline-none">
          {title ?? t(STEP_NAME[step])}
        </h2>
      </div>
      {children}
    </div>
  );
}
