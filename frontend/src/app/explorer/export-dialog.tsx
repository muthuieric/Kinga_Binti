"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FormError } from "@/components/form-fields";
import { HideButton } from "@/components/HideButton";
import { Notice } from "@/components/Notice";
import { QueryNotice } from "@/components/QueryNotice";
import { api } from "@/lib/api";
import { downloadFile } from "@/lib/download";
import { useT } from "@/lib/i18n";
import { useOnHide } from "@/lib/privacy";
import { explain } from "@/shared/errors";
import { primaryButton } from "../capture/step-frame";
import { describeFilters, type StoryFilters } from "./filters";

const FORMATS = [
  ["csv", "exportCsv", "exportCsvHint"],
  ["json", "exportJson", "exportJsonHint"],
] as const;

/** Says exactly what a download contains before it starts. */
export function ExportDialog({ filters, onClose }: { filters: StoryFilters; onClose: () => void }) {
  const { t } = useT();
  const [format, setFormat] = useState<"csv" | "json">("csv");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The button that opened the dialog gets the focus back.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const query = useQuery({
    queryKey: ["export-count", filters],
    queryFn: () => api.countExport(filters),
    gcTime: 0,
  });
  useOnHide(onClose);
  const scope = describeFilters(t, filters);
  const count = query.data?.count;

  const download = async () => {
    setError("");
    setBusy(true);
    try {
      if (format === "csv")
        downloadFile("stories-without-text.csv", await api.exportCsv(filters), "text/csv");
      else {
        const stories = JSON.stringify(await api.exportJson(filters), null, 2);
        downloadFile("stories-with-text.json", stories, "application/json");
      }
      onClose();
    } catch (e) {
      setError(`${t("nothingExported")} ${explain(t, e)}`);
      setBusy(false);
    }
  };

  return (
    <Dialog.Root open onOpenChange={onClose}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-3 sm:p-6">
          <Dialog.Content
            aria-modal="true"
            aria-describedby={undefined}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              opener?.focus();
            }}
            className="sheet max-h-[calc(100dvh-1.5rem)] w-full max-w-xl space-y-6 overflow-auto p-5 sm:max-h-[92dvh] sm:p-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Dialog.Title className="type-section">{t("exportTitle")}</Dialog.Title>
              <div className="flex gap-2">
                <HideButton />
                <Dialog.Close className="btn btn-secondary">{t("close")}</Dialog.Close>
              </div>
            </div>
            <div className="panel">
              {scope.length ? (
                <>
                  <p>{t("exportScope")}</p>
                  <ul className="mt-1 list-disc pl-5">
                    {scope.map((f) => (
                      <li key={f.key} className="break-words">
                        {f.name}: <b>{f.value}</b>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p>{t("exportAll")}</p>
              )}
              {count !== undefined && (
                <p role="status" className="type-card mt-2">
                  {t("exportCount", { n: count })}
                </p>
              )}
              <QueryNotice query={query} what={t("what_count")} />
            </div>
            <div className="grid gap-2">
              {FORMATS.map(([value, name, hint]) => (
                <label
                  key={value}
                  className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition-colors hover:border-muted-foreground has-checked:border-primary has-checked:bg-muted"
                >
                  <input
                    type="radio"
                    name="format"
                    checked={format === value}
                    onChange={() => {
                      setFormat(value);
                      setConfirmed(false);
                    }}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
                  />
                  <span>
                    <span className="block font-medium">{t(name)}</span>
                    <span className="type-meta block">{t(hint)}</span>
                  </span>
                </label>
              ))}
            </div>
            {format === "json" && (
              <Notice tone="danger" role="alert">
                <p>{t("exportJsonWarning")}</p>
                <label className="mt-2 flex min-h-12 cursor-pointer items-center gap-3 font-semibold">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                    className="h-6 w-6 shrink-0 accent-primary"
                  />
                  {t("exportJsonConfirm")}
                </label>
              </Notice>
            )}
            <FormError>{error}</FormError>
            <button
              type="button"
              disabled={busy || !count || (format === "json" && !confirmed)}
              onClick={download}
              className={primaryButton}
            >
              {t(busy ? "exportBusy" : "exportStart")}
            </button>
            <p className="type-meta">{t("exportLogged")}</p>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
