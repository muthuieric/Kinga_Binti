"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { QueryNotice } from "@/components/QueryNotice";
import { queryKeys, useEthicsLedger } from "@/hooks/use-queries";
import { api } from "@/lib/api";
import { HttpError, errorMessage } from "@/shared/http";
import { useT } from "@/lib/i18n";
import type { ConsentLedgerEntry, LedgerCheck } from "@/shared/types";

const day = (time: string | null) => time?.slice(0, 16).replace("T", " ") ?? "no date";

const signature = (entry: ConsentLedgerEntry) =>
  entry.signature ? `signature ${entry.signature.slice(0, 16)}…` : "not signed";

const CHECK_RESULT: Record<LedgerCheck, string> = {
  intact:
    "No signed event was changed or removed, as far as signatures can show. Only the newest events could be missing unnoticed.",
  altered: "The log was changed outside the app. Tell your admin, and compare it with a backup.",
  other_key: "Some events were signed with another key, so the log cannot be checked.",
  unsigned: "There are no signed events yet, so there is nothing to check.",
};

function CheckLog() {
  const check = useMutation({ mutationFn: api.checkLedger });
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
      <button
        onClick={() => check.mutate()}
        disabled={check.isPending}
        className="rounded-full border px-4 py-1.5 disabled:opacity-50"
      >
        {check.isPending ? "Checking…" : "Check the log"}
      </button>
      {check.data && (
        <p role="status" className={check.data.status === "altered" ? "text-destructive" : ""}>
          {CHECK_RESULT[check.data.status]}
        </p>
      )}
      {check.error && (
        <p role="alert" className="text-destructive">
          The log was not checked. {errorMessage(check.error, "")}
        </p>
      )}
    </div>
  );
}

const dangerButton =
  "min-h-11 rounded-full border border-destructive/40 px-4 text-sm text-destructive transition hover:bg-destructive hover:text-destructive-foreground disabled:pointer-events-none disabled:opacity-50";

interface LedgerRowProps {
  entry: ConsentLedgerEntry;
  /** Called only once the server has confirmed the withdrawal. */
  onWithdrawn: (entry: ConsentLedgerEntry) => Promise<void>;
  /** Called when the server has no such record, e.g. an earlier reply was lost. */
  onNotFound: () => void;
}

function LedgerRow({ entry, onWithdrawn, onNotFound }: LedgerRowProps) {
  const { t } = useT();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const withdraw = async () => {
    setBusy(true);
    setError("");
    try {
      const { status } = await api.withdrawConsent(entry.narrative_id);
      if (status !== "revoked") throw new Error("the server did not confirm it");
      await onWithdrawn(entry);
    } catch (e) {
      setError(errorMessage(e, "unknown error"));
      if (e instanceof HttpError && e.status === 404) onNotFound();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-4 p-4">
      <span
        aria-hidden
        className={`grid h-9 w-9 place-items-center rounded-full ${entry.status === "granted" ? "bg-success/15 text-success" : "bg-warning/15 text-warning"}`}
      >
        {entry.status === "granted" ? "✓" : "?"}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-mono text-sm break-all">{entry.pseudonymised_token}</p>
        <p className="text-sm">
          {t("consent")}: {t(`consent_${entry.status}`)}
        </p>
        <p className="font-mono text-xs text-muted-foreground break-all">
          {day(entry.consent_timestamp)} · {entry.custodian_cbo} · {signature(entry)}
        </p>
      </div>
      {!confirming && (
        <button onClick={() => setConfirming(true)} className={dangerButton}>
          {t("withdraw")}
        </button>
      )}
      {confirming && (
        <div
          role="group"
          aria-label={t("withdraw")}
          className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-destructive/40 p-4"
        >
          <p className="w-full">{t("withdrawConfirmRef", { ref: entry.pseudonymised_token })}</p>
          <button onClick={withdraw} disabled={busy} className={dangerButton}>
            {busy ? t("withdrawing") : error ? t("tryAgain") : t("withdrawYes")}
          </button>
          <button
            // Safe to press by accident, so this one gets the focus.
            autoFocus
            onClick={() => {
              setConfirming(false);
              setError("");
            }}
            disabled={busy}
            className="min-h-11 rounded-full border px-4 text-sm disabled:opacity-50"
          >
            {t("cancel")}
          </button>
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="w-full rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <b>Withdrawal not completed.</b> This record may still be stored. Please try again.
          Reason: {error}
        </p>
      )}
    </div>
  );
}

function WithdrawnRow({ entry }: { entry: ConsentLedgerEntry }) {
  return (
    <div className="flex items-center gap-4 bg-muted/50 p-4 text-sm text-muted-foreground">
      <span aria-hidden className="grid h-9 w-9 place-items-center rounded-full bg-muted">
        ∅
      </span>
      <div className="min-w-0">
        <p>
          <span className="font-mono">{entry.pseudonymised_token}</span> — consent withdrawn, record
          purged
        </p>
        <p className="font-mono text-xs break-all">
          {day(entry.withdrawn_at)} · {signature(entry)}
        </p>
      </div>
    </div>
  );
}

export function Ledger() {
  const queryClient = useQueryClient();
  const ledger = useEthicsLedger();
  const rows = ledger.data ?? [];

  const forget = () => {
    // A withdrawn narrative must not stay in the caches used by the other pages.
    queryClient.removeQueries({ queryKey: queryKeys.narratives });
    queryClient.removeQueries({ queryKey: queryKeys.stats });
    queryClient.removeQueries({ queryKey: queryKeys.validationReport });
  };

  const handleWithdrawn = async (entry: ConsentLedgerEntry) => {
    // Stop any refresh in flight from bringing the withdrawn row back.
    await queryClient.cancelQueries({ queryKey: queryKeys.ethicsLedger });
    queryClient.setQueryData<ConsentLedgerEntry[]>(queryKeys.ethicsLedger, (current) =>
      current?.map((x) =>
        x.narrative_id === entry.narrative_id
          ? {
              ...x,
              status: "withdrawn",
              custodian_cbo: null,
              withdrawn_at: new Date().toISOString(),
              signature: null,
            }
          : x,
      ),
    );
    forget();
    // For the time and signature that the server recorded.
    void queryClient.invalidateQueries({ queryKey: queryKeys.ethicsLedger });
  };

  const handleNotFound = async () => {
    // The new ledger shows whether it was withdrawn.
    await ledger.refetch();
    forget();
  };

  return (
    <>
      <CheckLog />
      <div className="card-soft divide-y">
        <QueryNotice query={ledger} what="the consent ledger" />
        {ledger.isSuccess && !rows.length && (
          <p className="p-4 text-sm text-muted-foreground">No consent records yet.</p>
        )}
        {rows.map((n) =>
          n.status === "withdrawn" ? (
            <WithdrawnRow key={n.narrative_id} entry={n} />
          ) : (
            <LedgerRow
              key={n.narrative_id}
              entry={n}
              onWithdrawn={handleWithdrawn}
              onNotFound={handleNotFound}
            />
          ),
        )}
      </div>
    </>
  );
}
