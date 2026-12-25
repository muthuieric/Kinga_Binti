import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { choose, click, jsonResponse, narrative, renderWithQuery, stubFetch } from "@/test/helpers";
import type { Role } from "@/shared/types";
import { Overview } from "./dashboard/overview";
import ExplorerClient from "./explorer/client";
import ReviewClient from "./review/client";

const downloads = vi.hoisted(() => vi.fn());
vi.mock("@/lib/download", () => ({ downloadFile: downloads }));
beforeEach(() => downloads.mockClear());

// --- Reviews ---

const story = (n: number, over = {}) => ({
  narrative_id: `0000000${n}-aaaa`,
  narrative: `Simulizi ${n}`,
  language: "Swahili",
  sub_county: "Narok North",
  date_collected: "2026-10-24T10:00:00Z",
  is_synthetic: false,
  notes: null,
  version: 0,
  ...over,
});
const pick = (name: RegExp) => fireEvent.click(screen.getByRole("radio", { name }));
const answer = () => {
  pick(/^FGM/);
  pick(/^Reports harm/);
  click("Save my answer");
};

/** A queue on the server that a review shortens. */
function server(
  stories: object[],
  guess = "Child marriage",
  own = 0,
  colleague_agrees: boolean | null = null,
) {
  const left = [...stories];
  return stubFetch((url, init) => {
    if (init?.method === "POST") {
      left.shift();
      const review = JSON.parse(init.body as string);
      return jsonResponse({
        ...review,
        version: review.version + 1,
        status: "corrected",
        recorded_label: "Other",
        colleague_agrees,
        model_guess_snapshot: { label: guess, score: 0.7, stance: "" },
        agrees: review.label === "Not sure" ? null : review.label === guess,
      });
    }
    const skip = Number(new URL(url, "http://x").searchParams.get("offset"));
    return jsonResponse({ total: left.length, own, items: left.slice(skip, skip + 1) });
  });
}
const posts = (fetch: ReturnType<typeof server>) =>
  fetch.mock.calls.filter(([, init]) => init?.method === "POST");

it("the reviewer decides before the app's guess is shown", async () => {
  const fetch = server([story(1), story(2)]);
  const { container } = renderWithQuery(<ReviewClient />, { role: "reviewer" });
  expect(await screen.findByText(/Narok North · Kiswahili · 2026-10-24/)).toBeInTheDocument();
  expect(screen.queryByText("Simulizi 1")).not.toBeInTheDocument();
  click(/^Show story/);
  expect(screen.getByText("Simulizi 1")).toBeInTheDocument();
  expect(container).not.toHaveTextContent("guessed");

  click("Save my answer");
  expect(screen.getByRole("alert")).toHaveTextContent(/Still missing: What is this story about/);
  expect(posts(fetch)).toHaveLength(0);

  answer();
  expect(await screen.findByRole("heading", { name: "Your answer is saved" })).toHaveFocus();
  expect(screen.getByText("The app's guess").parentElement).toHaveTextContent("Child marriage");
  expect(screen.getByText(/guessed something else/)).toBeInTheDocument();
  expect(posts(fetch)[0]![0]).toMatch(/\/api\/reviews\/00000001-aaaa$/);
  expect(JSON.parse(posts(fetch)[0]![1]!.body as string)).toEqual({
    label: "FGM",
    stance: "harm_reported",
    notes: "",
    version: 0,
  });

  // Changing it names the version that is replaced.
  click("Change my answer");
  pick(/^Child marriage/);
  click("Save my answer");
  expect(await screen.findByText(/guessed the same/)).toBeInTheDocument();
  expect(JSON.parse(posts(fetch)[1]![1]!.body as string).version).toBe(1);
});

it.each([
  [true, /colleague had already read this story and answered the same/, true],
  [false, /You and a colleague answered differently/, false],
  [null, null, true],
])("a colleague's answer (%s) is mentioned only afterwards", async (agrees, text, mayChange) => {
  server([story(1)], undefined, 0, agrees);
  const { container } = renderWithQuery(<ReviewClient />, { role: "reviewer" });
  await screen.findByText(/Narok North/);
  expect(container).not.toHaveTextContent(/colleague/);
  answer();
  await screen.findByRole("heading", { name: "Your answer is saved" });
  if (text) expect(screen.getByRole("note")).toHaveTextContent(text);
  else expect(container).not.toHaveTextContent(/colleague/);
  // After different answers, somebody else decides.
  expect(!!screen.queryByRole("button", { name: "Change my answer" })).toBe(mayChange);
});

it("speaking in favour of the practice is an answer of its own", async () => {
  const fetch = server([story(1)]);
  renderWithQuery(<ReviewClient />, { role: "reviewer" });
  await screen.findByText(/Narok North/);
  pick(/^FGM/);
  pick(/^Speaks in favour of the practice/);
  expect(screen.queryByText(/does not alert anyone/)).not.toBeInTheDocument();
  click("Save my answer");
  await screen.findByRole("heading", { name: "Your answer is saved" });
  expect(JSON.parse(posts(fetch)[0]![1]!.body as string).stance).toBe("supports_practice");
});

it("saving a report of harm says that nobody is alerted", async () => {
  server([story(1)]);
  renderWithQuery(<ReviewClient />, { role: "reviewer" });
  await screen.findByText(/Narok North/);
  expect(screen.queryByText(/does not alert anyone/)).not.toBeInTheDocument();
  pick(/^Reports harm/);
  expect(screen.getByRole("note")).toHaveTextContent(/does not alert anyone/);
});

it("goes on to the next story, and back to the skipped ones", async () => {
  const fetch = server([story(1), story(2)]);
  renderWithQuery(<ReviewClient />, { role: "reviewer" });
  await screen.findByRole("button", { name: /KB-NAR-00000001/ });
  answer();
  fireEvent.click(await screen.findByRole("button", { name: "Next story" }));
  await screen.findByRole("button", { name: /KB-NAR-00000002/ });
  for (const radio of screen.getAllByRole("radio")) expect(radio).not.toBeChecked();
  click("Skip for now");
  expect(await screen.findByText(/No stories left here. You skipped 1/)).toBeInTheDocument();
  click("Go back to them");
  expect(await screen.findByRole("button", { name: /KB-NAR-00000002/ })).toBeInTheDocument();
  expect(fetch.mock.calls.every(([url]) => !url.includes("queue") || /limit=1&/.test(url))).toBe(
    true,
  );
});

it("says that someone else has to review the reviewer's own recordings", async () => {
  server([], undefined, 2);
  renderWithQuery(<ReviewClient />, { role: "reviewer" });
  expect(await screen.findByRole("note")).toHaveTextContent(
    "Stories you recorded that wait here for someone else: 2. You cannot review your own recordings.",
  );
  expect(screen.getByText("No stories left here.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Save my answer" })).not.toBeInTheDocument();
});

it("shows no such note without own recordings", async () => {
  server([story(1)]);
  renderWithQuery(<ReviewClient />, { role: "reviewer" });
  await screen.findByText(/Narok North/);
  expect(screen.queryByRole("note")).not.toBeInTheDocument();
});

it("a story that someone else reviewed cannot be saved again", async () => {
  stubFetch((_, init) =>
    init?.method === "POST"
      ? jsonResponse({ detail: "Someone else has already reviewed this story." }, 409)
      : jsonResponse({ total: 1, items: [story(1)] }),
  );
  renderWithQuery(<ReviewClient />, { role: "reviewer" });
  await screen.findByText(/Narok North/);
  answer();
  expect(await screen.findByRole("alert")).toHaveTextContent(/not saved. Someone else/);
  expect(screen.getByRole("button", { name: "Save my answer" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Next story" })).toBeEnabled();
});

// --- Filters and downloads ---

const stories = (count = 3) =>
  stubFetch((url) => {
    if (url.includes("/export/count")) return jsonResponse({ count });
    if (url.includes("format=csv"))
      return new Response("narrative_id\r\n1", { headers: { "content-type": "text/csv" } });
    return jsonResponse([narrative()]);
  });
const query = (fetch: ReturnType<typeof stories>, part: string) =>
  Object.fromEntries(
    new URL(fetch.mock.calls.filter(([url]) => url.includes(part)).at(-1)![0], "http://x")
      .searchParams,
  );

it("a download has exactly the filters on the screen, and starts only after they were shown", async () => {
  const fetch = stories();
  renderWithQuery(<ExplorerClient />, { role: "coordinator" });
  click("Filters");
  choose("From", "2026-03-01");
  choose("Sub-county", "Narok West");
  choose("About", "FGM");
  choose("Review", "verified");
  choose("Search the text or a KB-NAR code…", "maji");
  await waitFor(() => expect(query(fetch, "/api/narratives")["search"]).toBe("maji"));
  const filters = {
    date_from: "2026-03-01",
    sub_county: "Narok West",
    label: "FGM",
    review_status: "verified",
    search: "maji",
  };
  expect(query(fetch, "/api/narratives")).toEqual({ ...filters, limit: "50" });

  click("Download…");
  const dialog = within(screen.getByRole("dialog", { name: "Download stories" }));
  expect(await dialog.findByText("Stories in the file: 3")).toBeInTheDocument();
  expect(dialog.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "Search: “maji”",
    "From: 2026-03-01",
    "Sub-county: Narok West",
    "About: FGM",
    "Review: Reviewed: same as the app",
  ]);
  expect(query(fetch, "/export/count")).toEqual(filters);
  expect(dialog.getByRole("radio", { name: /CSV/ })).toBeChecked();
  expect(downloads).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "Download" }));
  await waitFor(() => expect(downloads).toHaveBeenCalled());
  expect(downloads).toHaveBeenCalledWith(
    "stories-without-text.csv",
    "narrative_id\r\n1",
    "text/csv",
  );
  expect(query(fetch, "format=")).toEqual({ ...filters, format: "csv" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("the full text needs a second confirmation", async () => {
  const fetch = stories();
  renderWithQuery(<ExplorerClient />);
  click("Download…");
  expect(screen.getByText(/All non-synthetic records/)).toBeInTheDocument();
  await screen.findByText("Stories in the file: 3");
  fireEvent.click(screen.getByRole("radio", { name: /JSON/ }));
  expect(screen.getByRole("alert")).toHaveTextContent(/cannot delete your copy/);
  expect(screen.getByRole("button", { name: "Download" })).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox"));
  click("Download");
  await waitFor(() => expect(downloads).toHaveBeenCalled());
  expect(downloads.mock.calls[0]![0]).toBe("stories-with-text.json");
  expect(downloads.mock.calls[0]![1]).toContain("Mfano wa simulizi");
  expect(query(fetch, "format=")).toEqual({ format: "json" });
});

it("downloads nothing if nothing matches or the server fails", async () => {
  stories(0);
  renderWithQuery(<ExplorerClient />);
  click("Download…");
  await screen.findByText("Stories in the file: 0");
  expect(screen.getByRole("button", { name: "Download" })).toBeDisabled();
  click("Close");
  stubFetch((url) =>
    url.includes("/count") ? jsonResponse({ count: 1 }) : jsonResponse({ detail: "db down" }, 503),
  );
  click("Download…");
  await screen.findByText("Stories in the file: 1");
  click("Download");
  expect(await screen.findByRole("alert")).toHaveTextContent("Nothing was exported. db down");
  expect(downloads).not.toHaveBeenCalled();
});

it("a reviewer sees the app's guess and the recorded label on Overview and Stories only after the review", async () => {
  const row = narrative({
    label: "Child marriage",
    detected_markers: [{ term: "kisu", category: "FGM", meaning: "knife" }],
    cultural_context_notes: "a note",
  });
  const stats = {
    total_narratives: 1,
    by_sub_county: { "Narok North": 1 },
    signals_by_sub_county: {},
    by_review: {},
  };
  let reviewed = false;
  stubFetch((url, init) => {
    if (init?.method === "POST") {
      reviewed = true;
      return jsonResponse({
        ...JSON.parse(init.body as string),
        version: 1,
        status: "corrected",
        recorded_label: "Child marriage",
        model_guess_snapshot: { label: "FGM", score: 0.84, stance: "" },
        agrees: false,
      });
    }
    if (url.includes("/reviews/queue"))
      return jsonResponse(reviewed ? { total: 0, items: [] } : { total: 1, items: [story(1)] });
    if (url.endsWith("/stats")) return jsonResponse(stats);
    if (url.includes("validation")) return jsonResponse({ total_evaluated: 0, accuracy: 0 });
    // The guess is hidden even if the server did send it.
    return jsonResponse([
      reviewed
        ? {
            ...row,
            review_status: "corrected",
            review_label: "Other",
            review_stance: "neutral_or_context",
          }
        : row,
    ]);
  });
  renderWithQuery(
    <>
      <section aria-label="overview">
        <Overview />
      </section>
      <section aria-label="stories">
        <ExplorerClient />
      </section>
      <section aria-label="review">
        <ReviewClient />
      </section>
    </>,
    { role: "reviewer" },
  );
  const page = (name: string) => screen.getByRole("region", { name });
  const details = async () => {
    fireEvent.click(await within(page("stories")).findByRole("button", { name: /^Details/ }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Show story" }));
    const text = screen.getByRole("dialog").textContent!;
    fireEvent.click(dialog.getByRole("button", { name: "Close" }));
    return text;
  };

  const guess = /FGM|84%|kisu|a note|Descriptive|Child marriage/;
  for (const [name, hidden] of [
    ["overview", 1],
    ["stories", 2], // the guess and the recorded label
  ] as const) {
    expect(await within(page(name)).findAllByText("Shown after a review")).toHaveLength(hidden);
    expect(page(name).textContent).not.toMatch(guess);
  }
  const before = await details();
  expect(before).toContain("Shown after a review");
  expect(before).not.toMatch(guess);

  await within(page("review")).findByRole("button", { name: /^Show story/ });
  pick(/^Other/);
  pick(/^None of these/);
  click("Save my answer");
  for (const name of ["overview", "stories"]) {
    expect(await within(page(name)).findByText("FGM")).toBeInTheDocument();
    expect(within(page(name)).queryByText("Shown after a review")).not.toBeInTheDocument();
  }
  const after = await details();
  for (const part of ["FGM", "84%", "kisu", "a note", "Child marriage"])
    expect(after).toContain(part);
});

it.each<[Role, boolean]>([
  ["reviewer", true],
  ["coordinator", false],
])(
  "tells a %s that the guess and label filters find only reviewed stories: %s",
  async (role, told) => {
    stories();
    renderWithQuery(<ExplorerClient />, { role });
    click("Filters");
    expect(screen.getByLabelText("The app's guess")).toBeInTheDocument();
    // Under the filters for the app's guess and for the label.
    expect(screen.queryAllByText(/only stories that have been reviewed/)).toHaveLength(
      told ? 2 : 0,
    );
  },
);

it.each<[Role, boolean]>([
  ["reviewer", false],
  ["coordinator", true],
  ["field_worker", true],
])("shows a %s the recorded label of an unreviewed story: %s", async (role, shown) => {
  stubFetch(() => jsonResponse([narrative({ label: "Child marriage" })]));
  renderWithQuery(<ExplorerClient />, { role });
  fireEvent.click(await screen.findByRole("button", { name: /^Details/ }));
  expect(screen.queryAllByText("Child marriage")).toHaveLength(shown ? 2 : 0);
});

it("a field worker gets no filter that would give the app's guess away", async () => {
  stories();
  renderWithQuery(<ExplorerClient />, { role: "field_worker" });
  click("Filters");
  expect(screen.getByLabelText("Sub-county")).toBeInTheDocument();
  for (const name of ["About", "Review", "The app's guess"])
    expect(screen.queryByLabelText(name)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Download…" })).not.toBeInTheDocument();
});
