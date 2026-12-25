import { Check } from "lucide-react";
import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n";
import { CAPTURE_STEPS, STEP_NAME, type CaptureStep } from "@/shared/capture";

export const primaryButton = "btn btn-primary w-full";
export const secondaryButton = "btn btn-secondary w-full";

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
    <div className="mx-auto max-w-2xl">
      <div aria-hidden className="mb-5 grid grid-cols-4">
        {CAPTURE_STEPS.map((name, i) => {
          const reached = i <= at;
          const finished = i < at || step === "saved";
          return (
            <div key={name} className="relative flex flex-col items-center gap-2">
              {i > 0 && (
                <span
                  className={`absolute top-4 right-1/2 -z-10 h-0.5 w-full ${reached ? "bg-primary" : "bg-foreground/20"}`}
                />
              )}
              <span
                className={`grid h-8 w-8 place-items-center rounded-full border-2 text-sm font-bold ${
                  reached
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-card text-muted-foreground"
                }`}
              >
                {finished ? <Check className="h-4 w-4" strokeWidth={3} /> : i + 1}
              </span>
              <span
                className={`hidden text-sm sm:block ${i === at ? "font-semibold" : "text-muted-foreground"}`}
              >
                {t(STEP_NAME[name])}
              </span>
            </div>
          );
        })}
      </div>
      <div className="card-soft space-y-6 p-5 sm:p-8">
        <div>
          <p className="type-meta">{t("stepOf", { n: at + 1, total: CAPTURE_STEPS.length })}</p>
          <h2 ref={heading} tabIndex={-1} className="mt-1 text-[1.625rem] outline-none">
            {title ?? t(STEP_NAME[step])}
          </h2>
        </div>
        {children}
      </div>
    </div>
  );
}
