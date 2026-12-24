"use client";

import { QueryNotice } from "@/components/QueryNotice";
import { useValidationReport } from "@/hooks/use-queries";
import { BACKEND_LABEL, CATEGORY_LABEL, MACRO_F1_TARGET, type Category } from "@/shared/domain";
import type { ValidationReport } from "@/shared/types";

const CATEGORIES = Object.keys(BACKEND_LABEL) as Category[];
const NO_METRICS = { precision: 0, recall: 0, f1_score: 0, support: 0 };

function Figures({ report }: { report: ValidationReport }) {
  const classes = CATEGORIES.map((c) => ({
    category: c,
    ...(report.per_class[BACKEND_LABEL[c]] ?? NO_METRICS),
  }));
  const matrix = CATEGORIES.map((truth) =>
    CATEGORIES.map(
      (predicted) => report.confusion_matrix[BACKEND_LABEL[truth]]?.[BACKEND_LABEL[predicted]] ?? 0,
    ),
  );
  const maxCell = Math.max(1, ...matrix.flat());
  const mean = (k: "precision" | "recall") =>
    classes.reduce((total, c) => total + c[k], 0) / classes.length;

  const summary: { label: string; value: string; note: string; good?: boolean }[] = [
    {
      label: "Evaluated corpus size",
      value: String(report.total_evaluated),
      note: "Annotated narratives",
    },
    {
      label: "Macro F1",
      value: report.macro_f1.toFixed(2),
      note: `Target ≥ ${MACRO_F1_TARGET}`,
      good: report.macro_f1 >= MACRO_F1_TARGET,
    },
    {
      label: "Cohen's κ",
      value: report.cohens_kappa.toFixed(2),
      note: report.kappa_interpretation ?? "",
    },
    { label: "Accuracy", value: report.accuracy.toFixed(2), note: "Exact match" },
  ];

  return (
    <>
      <p className="mb-6 text-sm text-muted-foreground">
        Calculated from every annotated record on this server, including any sample records that
        were generated for testing. Those match the keyword list by design and make the scores look
        better than they would be in the field.
      </p>
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        {summary.map((s) => (
          <div key={s.label} className="card-soft p-5">
            <p className="text-sm text-muted-foreground">{s.label}</p>
            <p className="mt-1 font-display text-5xl">{s.value}</p>
            <p className={`mt-1 text-xs ${s.good ? "text-success" : "text-primary"}`}>{s.note}</p>
          </div>
        ))}
      </div>
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <div className="card-soft overflow-x-auto p-6 lg:col-span-2">
          <p className="mb-4 font-display text-xl">Confusion matrix</p>
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="p-2 text-left text-xs text-muted-foreground">True ↓ / Pred →</th>
                {CATEGORIES.map((c) => (
                  <th key={c} className="p-2 text-xs">
                    {CATEGORY_LABEL[c]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.map((r, i) => (
                <tr key={i}>
                  <th className="p-2 text-left text-xs">{CATEGORY_LABEL[CATEGORIES[i]!]}</th>
                  {r.map((v, j) => (
                    <td key={j} className="p-1">
                      <div
                        className={`grid h-14 place-items-center rounded-lg font-semibold ${i === j ? "bg-primary text-primary-foreground" : "bg-muted"}`}
                        style={i === j ? { opacity: 0.45 + 0.55 * (v / maxCell) } : undefined}
                      >
                        {v}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card-soft p-6">
          <p className="mb-4 font-display text-xl">Per-class F1</p>
          <div className="space-y-4">
            {classes.map((c) => (
              <div key={c.category}>
                <div className="mb-1 flex justify-between text-sm">
                  <span>{CATEGORY_LABEL[c.category]}</span>
                  <span>{c.f1_score.toFixed(2)}</span>
                </div>
                <div className="h-2 rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${c.f1_score * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="card-soft overflow-x-auto p-6">
        <p className="mb-4 font-display text-xl">Per-class report</p>
        <table className="w-full text-sm">
          <thead className="bg-muted text-left text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              {["Class", "Precision", "Recall", "F1", "Support"].map((h) => (
                <th key={h} className="px-4 py-3 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {classes.map((c) => (
              <tr key={c.category}>
                <td className="px-4 py-3">{CATEGORY_LABEL[c.category]}</td>
                <td className="px-4 py-3">{c.precision.toFixed(2)}</td>
                <td className="px-4 py-3">{c.recall.toFixed(2)}</td>
                <td className="px-4 py-3">{c.f1_score.toFixed(2)}</td>
                <td className="px-4 py-3">{c.support}</td>
              </tr>
            ))}
            <tr className="bg-muted/40 font-semibold">
              <td className="px-4 py-3">Macro avg</td>
              <td className="px-4 py-3">{mean("precision").toFixed(2)}</td>
              <td className="px-4 py-3">{mean("recall").toFixed(2)}</td>
              <td className="px-4 py-3">{report.macro_f1.toFixed(2)}</td>
              <td className="px-4 py-3">{report.total_evaluated}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}

export function Report() {
  const query = useValidationReport();
  return (
    <>
      <QueryNotice query={query} what="the validation report" />
      {query.data &&
        (query.data.total_evaluated ? (
          <Figures report={query.data} />
        ) : (
          <p className="card-soft p-6 text-sm text-muted-foreground">
            No annotated narratives yet, so there is nothing to evaluate.
          </p>
        ))}
    </>
  );
}
