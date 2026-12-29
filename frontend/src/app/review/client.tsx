"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ChoiceGroup } from "@/components/ChoiceGroup";
import { EmptyState } from "@/components/EmptyState";
import { FormError, fieldClass } from "@/components/form-fields";
import { Notice } from "@/components/Notice";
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
    <div className="space-y-6">
      <h2 ref={heading} tabIndex={-1} className="type-section outline-none">
        {t("reviewSaved")}
      </h2>
      <p role="status" className="text-lg leading-snug">
        {t(
          result.agrees === null
            ? "reviewUnsure"
            : result.agrees
              ? "reviewAgreed"
              : "reviewDiffered",
        )}
      </p>
      {result.colleague_agrees !== null && (
        <Notice tone={result.colleague_agrees ? "info" : "warning"} role="note">
          {t(result.colleague_agrees ? "reviewColleagueSame" : "reviewColleagueDiffers")}
        </Notice>
      )}
      <dl className="panel divide-y divide-foreground/15 px-5 py-1">
        {answers.map(([name, label]) => (
          <div key={name} className="flex flex-wrap items-baseline justify-between gap-x-4 py-3">
            <dt className="type-meta">{name}</dt>
            <dd className="font-semibold">{optionLabel(t, label)}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" onClick={onNext} className={primaryButton}>
          {t("reviewNext")}
        </button>
        {result.colleague_agrees !== false && (
          <button type="button" onClick={onChange} className={secondaryButton}>
            {t("reviewChange")}
          </button>
        )}
      </div>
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
      const saved = await api.review(item.narrative_id, review);
      // A change is no longer the independent answer, so there is nothing to say about the colleague.
      setResult(result ? { ...saved, colleague_agrees: null } : saved);
      setChanging(false);
      for (const queryKey of [queryKeys.narratives, queryKeys.stats, queryKeys.validationReport])
        void queryClient.invalidateQueries({ queryKey });
    } catch (e) {
      setError(`${t("reviewNotSaved")} ${explain(t, e)}`);
      setGone(e instanceof HttpError && [403, 404, 409].includes(e.status));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[5fr_7fr] lg:gap-6">
      {/* Stays in view on a wide screen while the questions are answered. */}
      <div className="card-soft space-y-4 p-5 sm:p-6 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto">
        <p className="type-meta">
          {item.sub_county} · {optionLabel(t, item.language)} · {kenyanDay(item.date_collected)}
        </p>
        <StoryText text={item.narrative} code={pseudonym(item.narrative_id)} className="text-lg" />
      </div>
      <div className="card-soft space-y-7 p-5 sm:p-8">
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
              <Notice tone="warning" role="note">
                {t("reviewDanger")}
              </Notice>
            )}
            <label className="block">
              <span className="mb-1 block font-semibold">{t("reviewNotes")}</span>
              <span className="type-meta mb-2 block">{t("reviewNotesHint")}</span>
              <textarea
                rows={2}
                maxLength={REVIEW_NOTES_MAX_CHARS}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={fieldClass}
              />
            </label>
            <FormError>{error}</FormError>
            <div className="grid gap-3 sm:grid-cols-[3fr_2fr]">
              <button
                type="button"
                disabled={busy || gone}
                onClick={save}
                className={primaryButton}
              >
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
      <PageHead title={t("review")} desc={t("reviewDesc")} />
      <div
        role="group"
        aria-label={t("reviewWhich")}
        className="mb-5 flex flex-wrap items-center gap-2"
      >
        {STATES.map((state) => (
          <button
            key={state}
            type="button"
            aria-pressed={at.state === state}
            onClick={() => setAt((a) => ({ state, skipped: 0, round: a.round + 1 }))}
            className="btn btn-secondary px-4 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {t(`state_${state}`)}
          </button>
        ))}
        {!!query.data?.total && (
          <span className="type-meta px-2 font-semibold tabular-nums">
            {t("reviewLeft", { n: query.data.total })}
          </span>
        )}
      </div>
      <QueryNotice query={query} what={t("what_review")} />
      {!!query.data?.own && (
        <div className="mb-5">
          <Notice tone="info" role="note">
            {t("reviewOwn", { n: query.data.own })}
          </Notice>
        </div>
      )}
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
        <div className="card-soft">
          <EmptyState
            icon={ClipboardCheck}
            action={
              at.skipped > 0 && (
                <button
                  type="button"
                  onClick={() => setAt((a) => ({ ...a, skipped: 0, round: a.round + 1 }))}
                  className="btn btn-secondary"
                >
                  {t("reviewBackToSkipped")}
                </button>
              )
            }
          >
            {t("reviewDone")} {at.skipped > 0 && t("reviewSkipped", { n: at.skipped })}
          </EmptyState>
        </div>
      )}
    </>
  );
}
