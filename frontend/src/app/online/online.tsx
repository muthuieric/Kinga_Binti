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
import { FormError, SelectField, fieldClass, labelClass } from "@/components/form-fields";
import { LoadMore } from "@/components/LoadMore";
import { Notice } from "@/components/Notice";
import { QueryNotice } from "@/components/QueryNotice";
import { api } from "@/lib/api";
import { useCan } from "@/lib/auth";
import { optionLabel, useT } from "@/lib/i18n";
import { PAGE_SIZE } from "@/shared/api";
import { ONLINE_LABELS, ONLINE_PLATFORMS, ONLINE_TOPICS, STANCES } from "@/shared/domain";
import { explain } from "@/shared/errors";
import type {
  OnlineEvery,
  OnlineItem,
  OnlineSource,
  OnlineSummary,
  OnlineTopic,
  Stance,
} from "@/shared/types";

const KEY = ["online"];
const ALL = "all";
const toggleClass =
  "btn btn-secondary px-4 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-ink-foreground";
const EVERY = ["off", "24", "168"] as const;

const useTime = () => {
  const { lang } = useT();
  return (iso: string) =>
    new Date(iso).toLocaleString(lang === "en" ? "en-GB" : "sw-KE", {
      dateStyle: "medium",
      timeStyle: "short",
    });
};

function TopicField({
  value,
  onChange,
}: {
  value: OnlineTopic;
  onChange: (topic: OnlineTopic) => void;
}) {
  const { t } = useT();
  return (
    <SelectField
      label={t("onlTopic")}
      value={value}
      options={ONLINE_TOPICS}
      format={(c) => t(`cat_${c as OnlineTopic}`)}
      onChange={(c) => onChange(c as OnlineTopic)}
    />
  );
}

/** Searches that nobody has to start, and how each source did last time. */
function Automatic({ summary }: { summary: OnlineSummary }) {
  const { t } = useT();
  const time = useTime();
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: (every: OnlineEvery) => api.onlineSchedule(every),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...KEY, "summary"] }),
  });
  return (
    <section className="card-soft space-y-5 p-5 sm:p-6">
      <h2 className="type-section">{t("onlAuto")}</h2>
      <p className="text-muted-foreground">{t("onlAutoHint")}</p>
      <div role="group" aria-label={t("onlAuto")} className="flex flex-wrap gap-2">
        {EVERY.map((every) => (
          <button
            key={every}
            type="button"
            aria-pressed={every === String(summary.every_hours ?? "off")}
            disabled={change.isPending}
            onClick={() => change.mutate(every === "off" ? null : (Number(every) as OnlineEvery))}
            className={toggleClass}
          >
            {t(`onlAuto_${every}`)}
          </button>
        ))}
      </div>
      {summary.next_run_at && (
        <p className="type-meta">{t("onlAutoNext", { time: time(summary.next_run_at) })}</p>
      )}
      <FormError>{change.error ? explain(t, change.error) : ""}</FormError>
      <div>
        <h3 className="type-card">{t("onlSources")}</h3>
        <ul className="mt-2 divide-y">
          {summary.sources
            .filter((s) => s.source !== "sample")
            .map((s) => (
              <li key={s.source} className="py-3">
                <p className="flex flex-wrap justify-between gap-x-4">
                  <b>{t(`src_${s.source}`)}</b>
                  <span>
                    {!s.ready
                      ? t("onlOff")
                      : s.searched_at && t(s.problems.length ? "onlProblem" : "onlFine")}
                  </span>
                </p>
                <p className="type-meta">
                  {s.searched_at ? t("onlLast", { time: time(s.searched_at) }) : t("onlNever")}
                </p>
                {s.problems.map((problem) => (
                  <p key={problem} className="type-meta">
                    {problem}
                  </p>
                ))}
              </li>
            ))}
        </ul>
      </div>
    </section>
  );
}

/** For platforms that no program may read for free. */
function AddByHand() {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [platform, setPlatform] = useState<string>(ONLINE_PLATFORMS[0]);
  const [topic, setTopic] = useState<OnlineTopic>("fgm");
  const [text, setText] = useState("");
  const add = useMutation({
    mutationFn: () => api.onlineAdd(platform, topic, text),
    onSuccess: (result) => {
      if (result.saved) setText("");
      return queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
  const r = add.data;
  return (
    <details className="card-soft px-5 py-3 sm:px-6">
      <summary className="type-section cursor-pointer">{t("onlAdd")}</summary>
      <form
        className="space-y-5 pt-2 pb-3"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <p className="text-muted-foreground">{t("onlAddHint")}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label={t("onlPlatform")}
            value={platform}
            options={ONLINE_PLATFORMS}
            format={(p) => optionLabel(t, p)}
            onChange={setPlatform}
          />
          <TopicField value={topic} onChange={setTopic} />
        </div>
        <label className="block">
          <span className={labelClass}>{t("onlText")}</span>
          <textarea
            rows={4}
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className={fieldClass}
          />
        </label>
        <button type="submit" disabled={!text.trim() || add.isPending} className="btn btn-primary">
          {t(add.isPending ? "saving" : "onlAddGo")}
        </button>
        {r && (
          <p role="status" className="font-semibold">
            {t(
              r.saved
                ? "onlAddDone"
                : r.maybe_child
                  ? "onlAddChild"
                  : r.too_short
                    ? "onlAddShort"
                    : "onlAddKnown",
            )}
          </p>
        )}
        <FormError>{add.error ? explain(t, add.error) : ""}</FormError>
      </form>
    </details>
  );
}

/** Numbers, and no curve: they show what was reported, not how often it happens. */
function Months({ summary }: { summary: OnlineSummary }) {
  const { t, lang } = useT();
  const cell = "px-3 py-2 text-left tabular-nums";
  return (
    <section className="card-soft p-5 sm:p-6">
      <h2 className="type-section">{t("onlMonths")}</h2>
      <p className="type-meta mt-1">{t("onlMonthsHint")}</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              {[t("onlMonth"), ...ONLINE_TOPICS.map((c) => t(`cat_${c}`))].map((h) => (
                <th key={h} scope="col" className={cell}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {summary.by_month.map(({ month, topics }) => (
              <tr key={month}>
                <th scope="row" className={cell}>
                  {new Date(`${month}-01T00:00:00`).toLocaleDateString(
                    lang === "en" ? "en-GB" : "sw-KE",
                    { month: "short", year: "numeric" },
                  )}
                </th>
                {ONLINE_TOPICS.map((c) => (
                  <td key={c} className={cell}>
                    {topics[c] ?? 0}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Search({ summary }: { summary: OnlineSummary }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [source, setSource] = useState<OnlineSource>(summary.live ? "news" : "sample");
  const [topic, setTopic] = useState<OnlineTopic>("fgm");
  const search = useMutation({
    mutationFn: () => api.onlineCollect(source, topic),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
  // Made-up examples would only get mixed up with real ones.
  const offered = summary.sources.filter((s) => !summary.live || s.source !== "sample");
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
          options={offered.map((s) => s.source)}
          format={(s) => {
            const off = !summary.sources.find((x) => x.source === s)?.ready;
            return `${t(`src_${s as OnlineSource}`)}${off ? ` (${t("onlOff")})` : ""}`;
          }}
          onChange={(s) => setSource(s as OnlineSource)}
        />
        <TopicField value={topic} onChange={setTopic} />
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
              too_old: result.too_old,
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
        options={ONLINE_LABELS}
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

/** What a private person wrote is covered at first, as stories are. */
function Covered({ text }: { text: string }) {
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
        <b className="text-foreground">{optionLabel(t, item.found_in)}</b> ·{" "}
        {(item.kind !== "post" || item.source === "manual") && `${t(`src_${item.source}`)} · `}
        {optionLabel(t, item.language)}
        {item.published_on && ` · ${item.published_on}`} ·{" "}
        {t("onlDeletedOn", { day: item.expires_at.slice(0, 10) })}
      </p>
      {/* News are meant to be read by everyone. A post can be as personal as a story. */}
      {item.kind === "article" ? (
        <p className="max-w-prose leading-relaxed break-words">{item.text}</p>
      ) : (
        <Covered text={item.text} />
      )}
      {!!item.counties.length && (
        <p className="type-meta">{t("onlCountiesNamed", { counties: item.counties.join(", ") })}</p>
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
    ONLINE_LABELS.map((l) => [optionLabel(t, l), summary.by_label[l] ?? 0] as const),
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
  const [source, setSource] = useState("");
  const [county, setCounty] = useState("");
  const summary = useQuery({ queryKey: [...KEY, "summary"], queryFn: api.onlineSummary });
  const listKey = [...KEY, "items", reviewed, source, county];
  const items = useInfiniteQuery({
    queryKey: listKey,
    queryFn: ({ pageParam }) => api.onlineItems(reviewed, source, county, pageParam),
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
      {s?.live && mayCollect && <Automatic summary={s} />}
      {s && <AddByHand />}
      {!!s?.by_month.length && <Months summary={s} />}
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
              className={toggleClass}
            >
              {t(done ? "onlDone" : "onlWaiting", { n: done ? s.reviewed : s.total - s.reviewed })}
            </button>
          ))}
        </div>
      )}
      {!!s?.total && (
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label={t("onlSource")}
            value={source || ALL}
            options={[ALL, ...Object.keys(s.by_source).sort()]}
            format={(o) => t(o === ALL ? "onlAllSources" : `src_${o as OnlineSource}`)}
            onChange={(o) => setSource(o === ALL ? "" : o)}
          />
          <SelectField
            label={t("onlCounty")}
            value={county || ALL}
            options={[ALL, ...Object.keys(s.by_county).sort()]}
            format={(o) => (o === ALL ? t("onlAllCounties") : `${o} (${s.by_county[o]})`)}
            onChange={(o) => setCounty(o === ALL ? "" : o)}
          />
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
