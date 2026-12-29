import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import type { OnlineItem, OnlineSummary } from "@/shared/types";
import { jsonResponse, renderWithQuery, stubFetch } from "@/test/helpers";
import { Online } from "./online/online";

const item: OnlineItem = {
  id: "i1",
  source: "bluesky",
  kind: "post",
  found_in: "Bluesky",
  url: null,
  text: "A made-up public post",
  language: "English",
  counties: [],
  published_on: "2026-12-20",
  collected_at: "2026-12-21T00:00:00Z",
  expires_at: "2027-01-20T00:00:00Z",
  guess: null,
  markers: null,
  label: null,
  stance: null,
};
const summary = (over: Partial<OnlineSummary> = {}): OnlineSummary => ({
  keep_days: 30,
  live: true,
  sources: [
    { source: "sample", ready: true, searched_at: null, problems: [] },
    {
      source: "gdelt",
      ready: true,
      searched_at: "2026-12-21T00:00:00Z",
      problems: ["It could not be reached."],
    },
  ],
  total: 1,
  reviewed: 0,
  by_source: { bluesky: 1 },
  by_county: { Narok: 2 },
  by_label: {},
  by_stance: {},
  by_month: [{ month: "2026-12", topics: { fgm: 7 } }],
  every_hours: null,
  next_run_at: null,
  ...over,
});
const stub = (s = summary()) =>
  stubFetch((url) =>
    jsonResponse(
      url.includes("/summary")
        ? s
        : url.includes("/add")
          ? { found: 1, saved: 1, known: 0, off_topic: 0, too_short: 0, maybe_child: 0, too_old: 0 }
          : url.includes("/schedule")
            ? { every_hours: 24 }
            : [item],
    ),
  );

it("covers what private people wrote, and shows how the sources are doing", async () => {
  const fetch = stub();
  renderWithQuery(<Online />);
  const show = await screen.findByRole("button", { name: "Show text" });
  expect(screen.queryByText(item.text)).toBeNull();
  fireEvent.click(show);
  expect(screen.getByText(item.text)).toBeInTheDocument();
  expect(screen.getByText("It could not be reached.")).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "7" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Every day" }));
  await waitFor(() =>
    expect(fetch.mock.calls.find(([url]) => url.includes("/schedule"))?.[1]?.body).toBe(
      '{"every_hours":24}',
    ),
  );
  fireEvent.change(screen.getByLabelText("County named in the news"), {
    target: { value: "Narok" },
  });
  await waitFor(() =>
    expect(fetch.mock.calls.some(([url]) => url.includes("county=Narok"))).toBe(true),
  );
});

it("reviewers add what they saw, but cannot search", async () => {
  const fetch = stub(summary({ by_month: [] }));
  renderWithQuery(<Online />, { role: "reviewer" });
  fireEvent.change(await screen.findByLabelText("What it says"), { target: { value: "Seen" } });
  fireEvent.click(screen.getByRole("button", { name: "Add", hidden: true }));
  expect(await screen.findByText("Added. It is now in the list.")).toBeInTheDocument();
  const body = fetch.mock.calls.find(([url]) => url.includes("/add"))?.[1]?.body;
  expect(JSON.parse(String(body))).toEqual({ platform: "Facebook", topic: "fgm", text: "Seen" });
  expect(screen.queryByRole("button", { name: "Search now" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Every day" })).toBeNull();
});
