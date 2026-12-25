"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, CircleHelp, ScrollText } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { LoadMore } from "@/components/LoadMore";
import { Notice } from "@/components/Notice";
import { QueryNotice } from "@/components/QueryNotice";
import { inPages, queryKeys, useEthicsLedger } from "@/hooks/use-queries";
import { api } from "@/lib/api";
import { explain } from "@/shared/errors";
import { HttpError } from "@/shared/http";
import { useT, type Translate } from "@/lib/i18n";
import type { ConsentLedgerEntry } from "@/shared/types";

const day = (t: Translate, time: string | null) =>
  time?.slice(0, 16).replace("T", " ") ?? t("ethNoDate");

const signature = (t: Translate, entry: ConsentLedgerEntry) =>
  entry.signature ? t("ethSigned", { code: entry.signature.slice(0, 16) }) : t("ethUnsigned");

function CheckLog() {
  const { t } = useT();
  const check = useMutation({ mutationFn: api.checkLedger });
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 text-sm">
      <button
        onClick={() => check.mutate()}
        disabled={check.isPending}
        className="btn btn-secondary"
      >
        {t(check.isPending ? "ethChecking" : "ethCheck")}
      </button>
      {check.data && (
        <p role="status" className={check.data.status === "altered" ? "text-destructive" : ""}>
          {t(`check_${check.data.status}`)}
        </p>
      )}
      {check.error && (
        <p role="alert" className="text-destructive">
          {t("ethNotChecked")} {explain(t, check.error)}
        </p>
      )}
    </div>
  );
}

const dangerButton = "btn btn-danger";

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
      if (status !== "revoked") throw new Error();
      await onWithdrawn(entry);
    } catch (e) {
      setError(`${t("withdrawFailed")} ${explain(t, e)}`);
      if (e instanceof HttpError && e.status === 404) onNotFound();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:px-6 sm:py-5">
      <span
        aria-hidden
        className={`grid h-10 w-10 place-items-center rounded-full ${entry.status === "granted" ? "bg-muted text-success" : "bg-highlight text-foreground"}`}
      >
        {entry.status === "granted" ? (
          <Check className="h-5 w-5" />
        ) : (
          <CircleHelp className="h-5 w-5" />
        )}
      </span>
      <div className="min-w-0 flex-1 basis-[calc(100%-4rem)] sm:basis-0">
        <p className="font-mono font-semibold break-all">{entry.pseudonymised_token}</p>
        <p className="text-sm">
          {t("consent")}: {t(`consent_${entry.status}`)}
        </p>
        <p className="type-meta break-words">
          {day(t, entry.consent_timestamp)} · {entry.custodian_cbo} · {signature(t, entry)}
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
          className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-destructive/40 bg-background p-4"
        >
          <p className="w-full font-medium">
            {t("withdrawConfirmRef", { ref: entry.pseudonymised_token })}
          </p>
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
            className="btn btn-secondary"
          >
            {t("cancel")}
          </button>
        </div>
      )}
      {error && (
        <Notice tone="error" role="alert" className="w-full">
          {error}
        </Notice>
      )}
    </div>
  );
}

function WithdrawnRow({ entry }: { entry: ConsentLedgerEntry }) {
  const { t } = useT();
  return (
    <div className="flex items-center gap-4 bg-muted/50 p-4 text-sm text-muted-foreground sm:px-6">
      <span
        aria-hidden
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-muted"
      >
        <Ban className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p>
          <span className="font-mono">{entry.pseudonymised_token}</span> · {t("ethGone")}
        </p>
        <p className="break-words">
          {day(t, entry.withdrawn_at)} · {signature(t, entry)}
        </p>
      </div>
    </div>
  );
}

export function Ledger() {
  const { t } = useT();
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
    queryClient.setQueryData(
      queryKeys.ethicsLedger,
      inPages<ConsentLedgerEntry>((x) =>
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
      <div className="card-soft divide-y overflow-hidden">
        {(ledger.isPending || (ledger.error && !ledger.isFetchNextPageError)) && (
          <div className="p-4 sm:p-6">
            <QueryNotice query={ledger} what={t("what_consent")} />
          </div>
        )}
        {ledger.isSuccess && !rows.length && (
          <EmptyState icon={ScrollText}>{t("ethEmpty")}</EmptyState>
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
      <LoadMore query={ledger} />
    </>
  );
}
