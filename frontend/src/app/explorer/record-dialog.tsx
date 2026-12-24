import * as Dialog from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FormError } from "@/components/form-fields";
import { api } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { errorMessage } from "@/shared/http";
import { pseudonym, toPercent } from "@/shared/domain";
import type { NarrativeRecord } from "@/shared/types";

const ORIGIN_LABEL: Record<NarrativeRecord["origin"], string> = {
  field: "Collected in the field",
  unverified: "Older record, not verified",
  generated_sample: "Generated sample",
  automated_test: "Automated test",
};

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

/** Deletes the narrative after a second click. */
function Withdraw({ id, onWithdrawn }: { id: string; onWithdrawn: () => void }) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<"idle" | "confirm" | "busy">("idle");
  const [error, setError] = useState("");

  const withdraw = async () => {
    setError("");
    setStep("busy");
    try {
      const { status } = await api.withdrawConsent(id);
      if (status !== "revoked") throw new Error("The server did not confirm it.");
      // The withdrawn text must not stay in memory for any page.
      queryClient.removeQueries({ type: "inactive" });
      void queryClient.resetQueries();
      onWithdrawn();
    } catch (e) {
      setError(`Withdrawal not completed. ${errorMessage(e, "")}`);
      setStep("idle");
    }
  };

  return (
    <div className="space-y-3 border-t pt-4">
      <FormError>{error}</FormError>
      {step === "confirm" && <p>This permanently deletes the narrative. Continue?</p>}
      <button
        disabled={step === "busy"}
        onClick={step === "idle" ? () => setStep("confirm") : withdraw}
        className="rounded-full border border-destructive/40 px-4 py-1.5 text-sm text-destructive disabled:opacity-50"
      >
        {step === "busy"
          ? "Withdrawing…"
          : step === "confirm"
            ? "Yes, delete it"
            : "Withdraw consent"}
      </button>
    </div>
  );
}

export function RecordDialog({
  record: r,
  onClose,
  onWithdrawn,
}: {
  record: NarrativeRecord;
  onClose: () => void;
  onWithdrawn: () => void;
}) {
  const mayWithdraw = useCan("withdrawConsent");
  // The button that opened the dialog gets the focus back.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const details: [string, string][] = [
    ["Language", r.language],
    ["Sub-county", r.sub_county],
    ["Age band", r.age_band],
    ["Gender", r.gender],
    ["Source org", r.source_org],
    ["Date collected", r.date_collected],
    ["Origin", ORIGIN_LABEL[r.origin]],
    ["Ground truth", r.label],
    ["NLP prediction", `${r.prediction_label} (${toPercent(r.prediction_score)}%)`],
    ["Discourse stance", r.discourse_stance],
    ["Consent", r.consent_given ? "Given & audited" : "Not given"],
  ];
  return (
    // Radix keeps the focus inside, and closes on Escape or a click outside.
    <Dialog.Root open onOpenChange={onClose}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
          <Dialog.Content
            aria-modal="true"
            aria-describedby={undefined}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              opener?.focus();
            }}
            className="max-h-[85vh] w-full max-w-2xl overflow-auto rounded-2xl bg-card p-6"
          >
            <div className="mb-4 flex items-center justify-between">
              <Dialog.Title className="font-display text-xl">Record details</Dialog.Title>
              <Dialog.Close className="rounded-full border px-3 py-1 text-sm">Close</Dialog.Close>
            </div>
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <Section label="Record">
                  <p className="font-mono">{r.narrative_id}</p>
                </Section>
                <Section label="Pseudonym">
                  <p className="font-mono">{pseudonym(r.narrative_id)}</p>
                </Section>
                {details.map(([label, value]) => (
                  <Section key={label} label={label}>
                    <p>{value}</p>
                  </Section>
                ))}
              </div>
              <Section label="Narrative">
                <p className="mt-1 rounded-xl bg-muted p-3">{r.narrative}</p>
              </Section>
              {r.detected_markers?.length > 0 && (
                <Section label="Detected markers">
                  <div className="mt-1 flex flex-wrap gap-2">
                    {r.detected_markers.map((m, i) => (
                      <span key={i} className="rounded-full border px-3 py-1 text-xs">
                        <b>{m.term}</b> · {m.meaning} · w {m.weight}
                      </span>
                    ))}
                  </div>
                </Section>
              )}
              {r.cultural_context_notes && (
                <Section label="Cultural context notes">
                  <p className="mt-1 rounded-xl bg-muted p-3 text-sm">{r.cultural_context_notes}</p>
                </Section>
              )}
              {mayWithdraw && <Withdraw id={r.narrative_id} onWithdrawn={onWithdrawn} />}
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
