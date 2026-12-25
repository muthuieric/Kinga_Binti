"use client";

import { Target } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { Notice } from "@/components/Notice";
import { QueryNotice } from "@/components/QueryNotice";
import { useValidationReport } from "@/hooks/use-queries";
import { optionLabel, useT } from "@/lib/i18n";
import {
  BACKEND_LABEL,
  MACRO_F1_TARGET,
  NARRATIVE_LANGUAGES,
  REVIEW_STATES,
  SMALL_SAMPLE,
  type Category,
} from "@/shared/domain";
import type { ValidationReport } from "@/shared/types";

const CATEGORIES = Object.keys(BACKEND_LABEL) as Category[];
const NO_METRICS = { precision: 0, recall: 0, f1_score: 0, support: 0 };

function Technical({ report, small }: { report: ValidationReport; small: boolean }) {
  const { t } = useT();
  const cell = "px-3 py-3 text-left tabular-nums first:pl-0";
  return (
    <details className="card-soft px-5 py-3 sm:px-6">
      <summary className="type-card flex min-h-12 cursor-pointer items-center">
        {t("technical")}
      </summary>
      <div className="mt-2 space-y-8 pb-3">
        <p>
          {t("accTechDesc", {
            keywords: report.engines.keywords ?? 0,
            model: report.engines.model ?? 0,
          })}
        </p>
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
            <div key={name} className="panel">
              <dt className="font-semibold">{name}</dt>
              <dd className="type-figure mt-1">{Number(value).toFixed(2)}</dd>
              <dd className="type-meta mt-1">{note}</dd>
            </div>
          ))}
        </dl>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="type-card mb-2 text-left">{t("accConfusion")}</caption>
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
      <div className="card-soft space-y-4 p-5 sm:p-8">
        <p className="max-w-2xl font-display text-2xl leading-snug font-semibold">
          {t("accMatch", { k: Math.round(report.accuracy * n), n })}
        </p>
        {small && (
          <Notice tone="warning" role="note">
            {t("accSmall", { n })}
          </Notice>
        )}
        <p className="max-w-3xl">{t("accWho", { n: report.reviewed })}</p>
        <p className="type-meta max-w-3xl">{t("accLeftOut")}</p>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="card-soft p-5 sm:p-6">
          <h2 className="type-section">{t("accTopics")}</h2>
          <dl className="mt-2 divide-y">
            {CATEGORIES.map((c) => {
              const row = report.confusion_matrix[BACKEND_LABEL[c]] ?? {};
              const total = Object.values(row).reduce((a, b) => a + b, 0);
              return (
                <div key={c} className="flex flex-wrap justify-between gap-x-4 gap-y-2 py-3.5">
                  <dt>{t(`cat_${c}`)}</dt>
                  <dd className={total ? "font-semibold tabular-nums" : "type-meta"}>
                    {total
                      ? t("accFound", { k: row[BACKEND_LABEL[c]] ?? 0, n: total })
                      : t("accNoTopic")}
                  </dd>
                  {total > 0 && (
                    <dd aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-ink"
                        style={{ width: `${((row[BACKEND_LABEL[c]] ?? 0) / total) * 100}%` }}
                      />
                    </dd>
                  )}
                </div>
              );
            })}
          </dl>
        </section>
        <div className="space-y-6">
          {report.by_language && <Languages scores={report.by_language} />}
          <Reviews counts={report.reviews} />
        </div>
      </div>
      <Technical report={report} small={small} />
    </>
  );
}

/** One figure for all languages could hide that the app does badly in one of them. */
function Languages({ scores }: { scores: NonNullable<ValidationReport["by_language"]> }) {
  const { t } = useT();
  const names = [...new Set<string>([...NARRATIVE_LANGUAGES, ...Object.keys(scores)])];
  return (
    <section className="card-soft p-5 sm:p-6">
      <h2 className="type-section">{t("accLanguages")}</h2>
      <dl className="mt-2 divide-y">
        {names.map((name) => {
          const s = scores[name];
          return (
            <div key={name} className="flex flex-wrap justify-between gap-x-4 py-3.5">
              <dt>{optionLabel(t, name)}</dt>
              <dd className={s ? "font-semibold tabular-nums" : "type-meta"}>
                {s
                  ? t("accOf", { k: Math.round(s.accuracy * s.stories), n: s.stories })
                  : t("accNoTopic")}
              </dd>
              {s && (
                <dd className="type-meta w-full tabular-nums">
                  {s.stories < SMALL_SAMPLE
                    ? t("accLanguageSmall")
                    : `Macro F1: ${s.macro_f1.toFixed(2)}`}
                </dd>
              )}
            </div>
          );
        })}
      </dl>
    </section>
  );
}

/** People against people. Without this, nobody knows how well an app could do at all. */
function Agreement({ of: a }: { of: ValidationReport["agreement"] }) {
  const { t } = useT();
  const rows = [
    ["accSameLabel", a.same_label, a.label_kappa],
    ["accSameStance", a.same_stance, a.stance_kappa],
  ] as const;
  return (
    <section className="card-soft p-5 sm:p-6">
      <h2 className="type-section">{t("accPeople")}</h2>
      <p className="mt-2 max-w-3xl">{t("accPeopleDesc")}</p>
      {a.stories ? (
        <dl className="mt-2 divide-y">
          {rows.map(([name, same, kappa]) => (
            <div key={name} className="flex flex-wrap justify-between gap-x-4 py-3.5">
              <dt>{t(name)}</dt>
              <dd className="font-semibold tabular-nums">
                {t("accOf", { k: same, n: a.stories })}
              </dd>
              <dd className="type-meta w-full tabular-nums">
                Cohen&apos;s κ:{" "}
                {a.stories < SMALL_SAMPLE || kappa === null ? t("accSmallKappa") : kappa.toFixed(2)}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="type-meta mt-3">{t("accPeopleNone")}</p>
      )}
    </section>
  );
}

function Reviews({ counts }: { counts: ValidationReport["reviews"] }) {
  const { t } = useT();
  return (
    <section className="card-soft p-5 sm:p-6">
      <h2 className="type-section">{t("accReviews")}</h2>
      <dl className="mt-2 divide-y">
        {REVIEW_STATES.map((state) => (
          <div key={state} className="flex justify-between gap-4 py-3.5">
            <dt>{t(`state_${state}`)}</dt>
            <dd className="font-semibold tabular-nums">{counts[state]}</dd>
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
    <div className="space-y-6">
      <QueryNotice query={query} what={t("what_accuracy")} shape="cards" />
      {query.data &&
        (query.data.total_evaluated ? (
          <Figures report={query.data} />
        ) : (
          <>
            <div className="card-soft">
              <EmptyState icon={Target}>{t("accNothing")}</EmptyState>
            </div>
            <Reviews counts={query.data.reviews} />
          </>
        ))}
      {query.data && <Agreement of={query.data.agreement} />}
    </div>
  );
}
