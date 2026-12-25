"use client";

import { QueryNotice } from "@/components/QueryNotice";
import { useValidationReport } from "@/hooks/use-queries";
import { useT } from "@/lib/i18n";
import {
  BACKEND_LABEL,
  MACRO_F1_TARGET,
  REVIEW_STATES,
  SMALL_SAMPLE,
  type Category,
} from "@/shared/domain";
import type { ValidationReport } from "@/shared/types";

const CATEGORIES = Object.keys(BACKEND_LABEL) as Category[];
const NO_METRICS = { precision: 0, recall: 0, f1_score: 0, support: 0 };

function Technical({ report, small }: { report: ValidationReport; small: boolean }) {
  const { t } = useT();
  const cell = "px-3 py-2 text-left";
  return (
    <details className="card-soft p-5">
      <summary className="flex min-h-12 cursor-pointer items-center text-lg font-semibold">
        {t("technical")}
      </summary>
      <div className="mt-3 space-y-6">
        <p>{t("accTechDesc")}</p>
        <dl className="grid gap-3 sm:grid-cols-3">
          {[
            ["Macro F1", report.macro_f1, t("accTarget", { n: MACRO_F1_TARGET })],
            [
              "Cohen's κ",
              report.cohens_kappa,
              small ? t("accSmallKappa") : (report.kappa_interpretation ?? ""),
            ],
            ["Accuracy", report.accuracy, ""],
          ].map(([name, value, note]) => (
            <div key={name} className="rounded-xl bg-muted p-4">
              <dt>{name}</dt>
              <dd className="text-2xl font-semibold">{Number(value).toFixed(2)}</dd>
              <dd className="text-sm text-muted-foreground">{note}</dd>
            </div>
          ))}
        </dl>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="mb-2 text-left font-semibold">{t("accConfusion")}</caption>
            <thead>
              <tr>
                <td />
                {CATEGORIES.map((c) => (
                  <th key={c} className={cell}>
                    {t(`cat_${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {CATEGORIES.map((truth) => (
                <tr key={truth}>
                  <th className={cell}>{t(`cat_${truth}`)}</th>
                  {CATEGORIES.map((guess) => (
                    <td key={guess} className={`${cell} ${truth === guess ? "font-bold" : ""}`}>
                      {report.confusion_matrix[BACKEND_LABEL[truth]]?.[BACKEND_LABEL[guess]] ?? 0}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                {[t("accClass"), "Precision", "Recall", "F1", t("accSupport")].map((h) => (
                  <th key={h} className={cell}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {CATEGORIES.map((c) => {
                const m = report.per_class[BACKEND_LABEL[c]] ?? NO_METRICS;
                return (
                  <tr key={c}>
                    <th className={cell}>{t(`cat_${c}`)}</th>
                    <td className={cell}>{m.precision.toFixed(2)}</td>
                    <td className={cell}>{m.recall.toFixed(2)}</td>
                    <td className={cell}>{m.f1_score.toFixed(2)}</td>
                    <td className={cell}>{m.support}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </details>
  );
}

function Figures({ report }: { report: ValidationReport }) {
  const { t } = useT();
  const n = report.total_evaluated;
  const small = n < SMALL_SAMPLE;
  return (
    <>
      <div className="card-soft space-y-3 p-5">
        <p className="text-xl font-semibold">
          {t("accMatch", { k: Math.round(report.accuracy * n), n })}
        </p>
        {small && (
          <p role="note" className="rounded-xl border-2 border-warning px-4 py-3">
            {t("accSmall", { n })}
          </p>
        )}
        <p>{t("accWho", { n: report.reviewed })}</p>
        <p className="text-sm text-muted-foreground">{t("accLeftOut")}</p>
      </div>
      <section className="card-soft p-5">
        <h2 className="text-2xl">{t("accTopics")}</h2>
        <dl className="mt-2 divide-y">
          {CATEGORIES.map((c) => {
            const row = report.confusion_matrix[BACKEND_LABEL[c]] ?? {};
            const total = Object.values(row).reduce((a, b) => a + b, 0);
            return (
              <div key={c} className="flex flex-wrap justify-between gap-x-4 py-3">
                <dt>{t(`cat_${c}`)}</dt>
                <dd className="font-semibold">
                  {total
                    ? t("accFound", { k: row[BACKEND_LABEL[c]] ?? 0, n: total })
                    : t("accNoTopic")}
                </dd>
              </div>
            );
          })}
        </dl>
      </section>
      <Technical report={report} small={small} />
    </>
  );
}

function Reviews({ counts }: { counts: ValidationReport["reviews"] }) {
  const { t } = useT();
  return (
    <section className="card-soft p-5">
      <h2 className="text-2xl">{t("accReviews")}</h2>
      <dl className="mt-2 divide-y">
        {REVIEW_STATES.map((state) => (
          <div key={state} className="flex justify-between gap-4 py-3">
            <dt>{t(`state_${state}`)}</dt>
            <dd className="font-semibold">{counts[state]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Report() {
  const { t } = useT();
  const query = useValidationReport();
  return (
    <div className="space-y-5">
      <QueryNotice query={query} what={t("what_accuracy")} />
      {query.data && (
        <>
          {query.data.total_evaluated ? (
            <Figures report={query.data} />
          ) : (
            <p className="card-soft p-5">{t("accNothing")}</p>
          )}
          <Reviews counts={query.data.reviews} />
        </>
      )}
    </div>
  );
}
