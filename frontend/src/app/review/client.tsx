"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ChoiceGroup } from "@/components/ChoiceGroup";
import { FormError, fieldClass } from "@/components/form-fields";
import { PageHead } from "@/components/PageHead";
import { QueryNotice } from "@/components/QueryNotice";
import { StoryText } from "@/components/StoryText";
import { queryKeys, useReviewQueue } from "@/hooks/use-queries";
import { api } from "@/lib/api";
import { optionLabel, useT } from "@/lib/i18n";
import { LABELS, REVIEW_NOTES_MAX_CHARS, STANCES, kenyanDay, pseudonym } from "@/shared/domain";
import { explain } from "@/shared/errors";
import { HttpError } from "@/shared/http";
import type { QueueItem, ReviewResult, ReviewState, Stance } from "@/shared/types";
import { primaryButton, secondaryButton } from "../capture/step-frame";

function Outcome({
  result,
  onChange,
  onNext,
}: {
  result: ReviewResult;
  onChange: () => void;
  onNext: () => void;
}) {
  const { t } = useT();
  const heading = useRef<HTMLHeadingElement>(null);
  // The button that was pressed is gone.
  useEffect(() => heading.current?.focus(), []);
  const answers = [
    [t("reviewYours"), result.label],
    [t("reviewGuess"), result.model_guess_snapshot.label],
    [t("reviewRecorded"), result.recorded_label],
  ] as const;
  return (
    <div className="space-y-5">
      <h2 ref={heading} tabIndex={-1} className="text-2xl outline-none">
        {t("reviewSaved")}
      </h2>
      <p role="status">
        {t(
          result.agrees === null
            ? "reviewUnsure"
            : result.agrees
              ? "reviewAgreed"
              : "reviewDiffered",
        )}
      </p>
      <dl className="grid gap-3 sm:grid-cols-3">
        {answers.map(([name, label]) => (
          <div key={name} className="rounded-xl bg-muted p-4">
            <dt className="text-sm text-muted-foreground">{name}</dt>
            <dd className="font-semibold">{optionLabel(t, label)}</dd>
          </div>
        ))}
      </dl>
      <button type="button" onClick={onNext} className={primaryButton}>
        {t("reviewNext")}
      </button>
      <button type="button" onClick={onChange} className={secondaryButton}>
        {t("reviewChange")}
      </button>
    </div>
  );
}

function Story({
  item,
  onSkip,
  onNext,
}: {
  item: QueueItem;
  onSkip: () => void;
  /** The status that was saved, if any. */
  onNext: (status?: ReviewState) => void;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [label, setLabel] = useState("");
  const [stance, setStance] = useState<Stance | "">("");
  const [notes, setNotes] = useState(item.notes ?? "");
  const [result, setResult] = useState<ReviewResult | null>(null);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState("");
  // Someone else has reviewed it, or consent was withdrawn.
  const [gone, setGone] = useState(false);

  const save = async () => {
    setChecked(true);
    setError("");
    const missing = [!label && t("groundTruthAnnotation"), !stance && t("reviewStance")];
    if (!label || !stance) {
      setError(t("pleaseAnswer", { fields: missing.filter(Boolean).join(" ") }));
      return;
    }
    setBusy(true);
    try {
      const review = { label, stance, notes, version: result?.version ?? item.version };
      setResult(await api.review(item.narrative_id, review));
      setChanging(false);
      for (const queryKey of [queryKeys.narratives, queryKeys.stats, queryKeys.validationReport])
        void queryClient.invalidateQueries({ queryKey });
    } catch (e) {
      setError(`${t("reviewNotSaved")} ${explain(t, e)}`);
      setGone(e instanceof HttpError && [404, 409].includes(e.status));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card-soft mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {item.sub_county} · {optionLabel(t, item.language)} · {kenyanDay(item.date_collected)}
        </p>
        <StoryText text={item.narrative} code={pseudonym(item.narrative_id)} className="text-lg" />
      </div>
      {result && !changing ? (
        <Outcome
          result={result}
          onChange={() => setChanging(true)}
          onNext={() => onNext(result.status)}
        />
      ) : (
        <>
          <ChoiceGroup
            label={t("groundTruthAnnotation")}
            options={LABELS}
            value={label}
            format={(o) => optionLabel(t, o)}
            invalid={checked && !label}
            onChange={setLabel}
          />
          <ChoiceGroup
            label={t("reviewStance")}
            options={STANCES}
            value={stance}
            format={(o) => t(`stance_${o}`)}
            hint={(o) => t(`stance_${o}_hint`)}
            invalid={checked && !stance}
            onChange={setStance}
          />
          {stance === "harm_reported" && (
            <p role="note" className="rounded-xl border border-warning px-4 py-3">
              {t("reviewDanger")}
            </p>
          )}
          <label className="block">
            <span className="mb-1 block font-semibold">{t("reviewNotes")}</span>
            <span className="mb-2 block text-sm text-muted-foreground">{t("reviewNotesHint")}</span>
            <textarea
              rows={2}
              maxLength={REVIEW_NOTES_MAX_CHARS}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={fieldClass}
            />
          </label>
          <FormError>{error}</FormError>
          <div className="space-y-3">
            <button type="button" disabled={busy || gone} onClick={save} className={primaryButton}>
              {busy ? t("saving") : t("reviewSave")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={gone ? () => onNext() : onSkip}
              className={secondaryButton}
            >
              {t(gone ? "reviewNext" : "reviewSkip")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

const STATES = ["waiting", "flagged"] as const;

export default function ReviewClient() {
  const { t } = useT();
  // `round` loads the queue again after a review, which removed a story from it.
  const [at, setAt] = useState<{ state: (typeof STATES)[number]; skipped: number; round: number }>({
    state: "waiting",
    skipped: 0,
    round: 0,
  });
  const query = useReviewQueue(at.state, at.skipped, at.round);
  const item = query.data?.items[0];

  return (
    <>
      <PageHead eyebrow={t("role_reviewer")} title={t("review")} desc={t("reviewDesc")} />
      <div
        role="group"
        aria-label={t("reviewWhich")}
        className="mx-auto mb-5 flex max-w-3xl flex-wrap items-center gap-2"
      >
        {STATES.map((state) => (
          <button
            key={state}
            type="button"
            aria-pressed={at.state === state}
            onClick={() => setAt((a) => ({ state, skipped: 0, round: a.round + 1 }))}
            className="min-h-12 rounded-full border bg-card px-4 text-sm aria-pressed:bg-ink aria-pressed:text-ink-foreground"
          >
            {t(`state_${state}`)}
          </button>
        ))}
        {!!query.data?.total && (
          <span className="px-2 text-sm">{t("reviewLeft", { n: query.data.total })}</span>
        )}
      </div>
      <QueryNotice query={query} what={t("what_review")} />
      {item && (
        <Story
          key={item.narrative_id}
          item={item}
          onSkip={() => setAt((a) => ({ ...a, skipped: a.skipped + 1 }))}
          onNext={(status) =>
            setAt((a) => ({
              ...a,
              // Still in the queue if it was set aside again.
              skipped: a.skipped + (status === a.state ? 1 : 0),
              round: a.round + 1,
            }))
          }
        />
      )}
      {query.data && !item && (
        <div className="card-soft mx-auto max-w-3xl space-y-4 p-6">
          <p role="status">
            {t("reviewDone")} {at.skipped > 0 && t("reviewSkipped", { n: at.skipped })}
          </p>
          {at.skipped > 0 && (
            <button
              type="button"
              onClick={() => setAt((a) => ({ ...a, skipped: 0, round: a.round + 1 }))}
              className={secondaryButton}
            >
              {t("reviewBackToSkipped")}
            </button>
          )}
        </div>
      )}
    </>
  );
}
