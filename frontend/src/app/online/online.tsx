"use client";

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { ExternalLink, Globe } from "lucide-react";
import { useState } from "react";
import { ChoiceGroup } from "@/components/ChoiceGroup";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { FormError, SelectField } from "@/components/form-fields";
import { LoadMore } from "@/components/LoadMore";
import { Notice } from "@/components/Notice";
import { QueryNotice } from "@/components/QueryNotice";
import { api } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { optionLabel, useT } from "@/lib/i18n";
import { PAGE_SIZE } from "@/shared/api";
import { LABELS, STANCES } from "@/shared/domain";
import { explain } from "@/shared/errors";
import type { OnlineItem, OnlineSource, OnlineSummary, OnlineTopic, Stance } from "@/shared/types";

const KEY = ["online"];

function Search({ summary }: { summary: OnlineSummary }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [source, setSource] = useState<OnlineSource>("sample");
  const [topic, setTopic] = useState<OnlineTopic>("fgm");
  const search = useMutation({
    mutationFn: () => api.onlineCollect(source, topic),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
  const ready = summary.sources.find((s) => s.source === source)?.ready;
  const result = search.data;
  return (
    <section className="card-soft space-y-5 p-5 sm:p-6">
      <h2 className="type-section">{t("onlSearch")}</h2>
      <Notice tone={summary.live ? "warning" : "info"} role="note">
        {t(summary.live ? "onlLive" : "onlNotLive")}
      </Notice>
      <div className="grid items-end gap-4 sm:grid-cols-[2fr_1fr_auto]">
        <SelectField
          label={t("onlSource")}
          value={source}
          options={summary.sources.map((s) => s.source)}
          format={(s) => {
            const off = !summary.sources.find((x) => x.source === s)?.ready;
            return `${t(`src_${s as OnlineSource}`)}${off ? ` (${t("onlOff")})` : ""}`;
          }}
          onChange={(s) => setSource(s as OnlineSource)}
        />
        <SelectField
          label={t("onlTopic")}
          value={topic}
          options={["fgm", "child_marriage"]}
          format={(c) => t(`cat_${c as OnlineTopic}`)}
          onChange={(c) => setTopic(c as OnlineTopic)}
        />
        <button
          type="button"
          disabled={!ready || search.isPending}
          onClick={() => search.mutate()}
          className="btn btn-primary"
        >
          {t(search.isPending ? "onlSearching" : "onlGo")}
        </button>
      </div>
      {result && (
        <div role="status" className="space-y-2">
          <p className="font-semibold">{t("onlSaved", { n: result.saved })}</p>
          <p className="type-meta">
            {t("onlLeftOut", {
              found: result.found,
              known: result.known,
              off_topic: result.off_topic,
              too_short: result.too_short,
              maybe_child: result.maybe_child,
            })}
          </p>
          {result.problems.map((problem) => (
            <Notice key={problem} tone="warning">
              {problem}
            </Notice>
          ))}
        </div>
      )}
      <FormError>
        {search.error ? `${t("onlNotSearched")} ${explain(t, search.error)}` : ""}
      </FormError>
    </section>
  );
}

function Answer({ item, onSaved }: { item: OnlineItem; onSaved: (item: OnlineItem) => void }) {
  const { t } = useT();
  const [label, setLabel] = useState("");
  const [stance, setStance] = useState<Stance | "">("");
  const save = useMutation({
    mutationFn: () => api.onlineReview(item.id, label, stance as Stance),
    onSuccess: onSaved,
  });
  return (
    <div className="space-y-5 border-t pt-5">
      <ChoiceGroup
        label={t("groundTruthAnnotation")}
        options={LABELS}
        value={label}
        format={(o) => optionLabel(t, o)}
        onChange={setLabel}
      />
      <ChoiceGroup
        label={t("reviewStance")}
        options={STANCES}
        value={stance}
        format={(o) => t(`stance_${o}`)}
        hint={(o) => t(`stance_${o}_hint`)}
        onChange={setStance}
      />
      {stance === "harm_reported" && (
        <Notice tone="warning" role="note">
          {t("reviewDanger")}
        </Notice>
      )}
      <FormError>{save.error ? `${t("reviewNotSaved")} ${explain(t, save.error)}` : ""}</FormError>
      <button
        type="button"
        disabled={!label || !stance || save.isPending}
        onClick={() => save.mutate()}
        className="btn btn-primary"
      >
        {t(save.isPending ? "saving" : "reviewSave")}
      </button>
    </div>
  );
}

/** Covered at first, as stories are. */
function Comment({ text }: { text: string }) {
  const { t } = useT();
  const [shown, setShown] = useState(false);
  return (
    <div className="space-y-3">
      {shown && <p className="max-w-prose leading-relaxed break-words">{text}</p>}
      <button
        type="button"
        aria-expanded={shown}
        onClick={() => setShown(!shown)}
        className="btn btn-secondary px-4"
      >
        {t(shown ? "onlHide" : "onlShow")}
      </button>
    </div>
  );
}

function Item({
  item,
  onSaved,
  onRemoved,
}: {
  item: OnlineItem;
  onSaved: (item: OnlineItem) => void;
  onRemoved: () => void;
}) {
  const { t } = useT();
  const mayRemove = useCan("collectOnline");
  const [answering, setAnswering] = useState(false);
  const remove = useMutation({
    mutationFn: () => api.onlineRemove(item.id),
    onSuccess: onRemoved,
  });
  return (
    <li className="card-soft space-y-4 p-5 sm:p-6">
      <p className="type-meta">
        <b className="text-foreground">{item.found_in}</b> · {t(`src_${item.source}`)} ·{" "}
        {optionLabel(t, item.language)}
        {item.published_on && ` · ${item.published_on}`} ·{" "}
        {t("onlDeletedOn", { day: item.expires_at.slice(0, 10) })}
      </p>
      {/* News are meant to be read by everyone. A comment can be as personal as a story. */}
      {item.kind === "article" ? (
        <p className="max-w-prose leading-relaxed break-words">{item.text}</p>
      ) : (
        <Comment text={item.text} />
      )}
      {item.guess && (
        <p className="type-meta">
          {t("prediction")}: {optionLabel(t, item.guess)}
          {/* These repeat the writer's words. */}
          {item.kind === "article" && !!item.markers?.length && (
            <> · {t("onlWords", { words: item.markers.join(", ") })}</>
          )}
        </p>
      )}
      {item.label && item.stance && (
        <p className="font-semibold">
          {t("reviewAnswer")}: {optionLabel(t, item.label)} · {t(`stance_${item.stance}`)}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {!item.label && !answering && (
          <button type="button" onClick={() => setAnswering(true)} className="btn btn-primary">
            {t("onlReview")}
          </button>
        )}
        {item.url && (
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            referrerPolicy="no-referrer"
            className="btn btn-secondary"
          >
            <ExternalLink aria-hidden className="h-4 w-4" />
            {t("onlOpen")}
          </a>
        )}
        {mayRemove && (
          <button
            type="button"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
            className="btn btn-danger"
          >
            {t("delete")}
          </button>
        )}
      </div>
      <FormError>{remove.error ? explain(t, remove.error) : ""}</FormError>
      {answering && !item.label && <Answer item={item} onSaved={onSaved} />}
    </li>
  );
}

function Counts({ summary }: { summary: OnlineSummary }) {
  const { t } = useT();
  const groups = [
    LABELS.map((l) => [optionLabel(t, l), summary.by_label[l] ?? 0] as const),
    STANCES.map((s) => [t(`stance_${s}`), summary.by_stance[s] ?? 0] as const),
  ];
  return (
    <section className="card-soft p-5 sm:p-6">
      <h2 className="type-section">{t("onlCounts")}</h2>
      <p className="type-meta mt-1">{t("onlCountsHint", { n: summary.keep_days })}</p>
      <div className="mt-3 grid gap-x-10 md:grid-cols-2">
        {groups.map((rows, i) => (
          <dl key={i} className="divide-y">
            {rows.map(([name, count]) => (
              <div key={name} className="flex justify-between gap-4 py-2.5">
                <dt>{name}</dt>
                <dd className="font-bold tabular-nums">{count}</dd>
              </div>
            ))}
          </dl>
        ))}
      </div>
    </section>
  );
}

function DeleteAll() {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const remove = useMutation({
    mutationFn: api.onlineRemoveAll,
    onSuccess: () => queryClient.resetQueries({ queryKey: KEY }),
  });
  return (
    <div className="space-y-3">
      <button
        type="button"
        disabled={remove.isPending}
        onClick={() => setAsking(true)}
        className="btn btn-danger"
      >
        {t("onlDeleteAll")}
      </button>
      <FormError>{remove.error ? explain(t, remove.error) : ""}</FormError>
      {asking && (
        <ConfirmDialog
          title={t("onlDeleteAll")}
          confirm={t("delete")}
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            remove.mutate();
          }}
        >
          {t("onlDeleteAllText")}
        </ConfirmDialog>
      )}
    </div>
  );
}

export function Online() {
  const { t } = useT();
  const queryClient = useQueryClient();
  const mayCollect = useCan("collectOnline");
  const [reviewed, setReviewed] = useState(false);
  const summary = useQuery({ queryKey: [...KEY, "summary"], queryFn: api.onlineSummary });
  const listKey = [...KEY, "items", reviewed];
  const items = useInfiniteQuery({
    queryKey: listKey,
    queryFn: ({ pageParam }) => api.onlineItems(reviewed, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last: unknown[], pages: unknown[][]) =>
      last.length < PAGE_SIZE ? undefined : pages.length * PAGE_SIZE,
  });
  const rows = [...new Map(items.data?.pages.flat().map((i) => [i.id, i])).values()];
  // Stays where it is, so that the reviewer sees the app's guess next to the answer.
  const onSaved = (saved: OnlineItem) => {
    queryClient.setQueryData<InfiniteData<OnlineItem[], number>>(
      listKey,
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((p) => p.map((i) => (i.id === saved.id ? saved : i))),
        },
    );
    void queryClient.invalidateQueries({ queryKey: [...KEY, "summary"] });
    void queryClient.invalidateQueries({ queryKey: [...KEY, "items", true] });
  };
  const s = summary.data;

  return (
    <div className="space-y-8">
      <Notice tone="warning" role="note">
        {t("onlWarning")}
      </Notice>
      <QueryNotice query={summary} what={t("what_online")} />
      {s && mayCollect && <Search summary={s} />}
      {s && (
        <div role="group" aria-label={t("reviewWhich")} className="flex flex-wrap gap-2">
          {[false, true].map((done) => (
            <button
              key={String(done)}
              type="button"
              aria-pressed={reviewed === done}
              onClick={() => {
                setReviewed(done);
                // Without what was answered in the meantime.
                void queryClient.invalidateQueries({ queryKey: [...KEY, "items", done] });
              }}
              className="btn btn-secondary px-4 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-ink-foreground"
            >
              {t(done ? "onlDone" : "onlWaiting", { n: done ? s.reviewed : s.total - s.reviewed })}
            </button>
          ))}
        </div>
      )}
      <QueryNotice query={items} what={t("what_online")} />
      {items.isSuccess && !rows.length && (
        <div className="card-soft">
          <EmptyState icon={Globe}>{t("onlNone")}</EmptyState>
        </div>
      )}
      <ul className="space-y-4">
        {rows.map((item) => (
          <Item
            key={item.id}
            item={item}
            onSaved={onSaved}
            onRemoved={() => void queryClient.invalidateQueries({ queryKey: KEY })}
          />
        ))}
      </ul>
      <LoadMore query={items} />
      {!!s?.reviewed && <Counts summary={s} />}
      {!!s?.total && mayCollect && <DeleteAll />}
    </div>
  );
}
