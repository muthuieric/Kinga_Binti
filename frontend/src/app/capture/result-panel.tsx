import { useT } from "@/lib/i18n";
import { STANCE } from "@/lib/analysis";
import type { Analysis } from "@/lib/kingabinti";
import { toPercent, type Category } from "@/shared/domain";

export interface CaptureResult {
  a: Analysis;
  text: string;
  notes: string;
}

function Highlight({ text, a }: { text: string; a: Analysis }) {
  const parts: React.ReactNode[] = [];
  let pos = 0;
  a.markers.forEach((m, i) => {
    if (m.index < pos) return;
    parts.push(text.slice(pos, m.index));
    pos = m.index + m.term.length;
    parts.push(
      <mark key={i} className="rounded bg-highlight px-1 text-foreground">
        {text.slice(m.index, pos)}
      </mark>,
    );
  });
  parts.push(text.slice(pos));
  return <p className="rounded-xl bg-muted p-4 text-lg leading-loose">{parts}</p>;
}

/** Closed at first: whoever told the story may still be looking at the screen. */
export function ResultPanel({ result }: { result: CaptureResult }) {
  const { t } = useT();
  const { a, text, notes } = result;
  return (
    <div className="card-soft mx-auto max-w-2xl p-4 sm:p-6">
      <details>
        <summary className="flex cursor-pointer items-center text-lg font-semibold">
          {t("noticed")}
        </summary>
        <div className="mt-3 space-y-4">
          <p>
            {t("prediction")}: <b>{t(`cat_${a.category}`)}</b>
            <br />
            {t("stance")}: <b>{t(STANCE[a.stance])}</b>
          </p>
          <Highlight text={text} a={a} />
          {a.markers.length === 0 && <p>{t("noMarkers")}</p>}
          <details>
            <summary className="flex cursor-pointer items-center font-semibold">
              {t("technical")}
            </summary>
            <div className="space-y-3 text-sm">
              <ul>
                {a.markers.map((m, i) => (
                  <li key={i}>
                    <b>{m.term}</b> · {m.en} · {m.weight.toFixed(2)}
                  </li>
                ))}
              </ul>
              <p className="font-semibold">{t("scoreBreakdown")}</p>
              <dl className="max-w-sm">
                {(Object.keys(a.scores) as Category[]).map((c) => (
                  <div key={c} className="flex justify-between gap-4">
                    <dt>{t(`cat_${c}`)}</dt>
                    <dd>{toPercent(a.scores[c])}%</dd>
                  </div>
                ))}
              </dl>
              {notes && <p>{notes}</p>}
            </div>
          </details>
        </div>
      </details>
      <p className="text-sm text-muted-foreground">{t("noticedHint")}</p>
    </div>
  );
}
