import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { SiteHeader } from "@/components/site-header";
import { STATS_EVERY_MS } from "@/hooks/use-queries";
import { drafts } from "@/lib/outbox";
import { rememberedKey } from "@/shared/capture";
import type { Role } from "@/shared/types";
import {
  TEXT,
  authAs,
  choose,
  click,
  fillIn,
  giveConsent,
  jsonResponse,
  narrative,
  profile,
  renderWithQuery,
  save,
  stubFetch,
} from "@/test/helpers";
import CaptureClient from "./capture/client";
import { Overview } from "./dashboard/overview";
import { Ledger } from "./ethics/ledger";
import ExplorerClient from "./explorer/client";
import SignalsClient from "./map/client";
import { Report } from "./validation/report";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

let stored: Map<string, string>;
beforeEach(async () => {
  await drafts.clear("u1").catch(() => {});
  stored = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });
});

it("explorer debounces search and opens record details", async () => {
  const fetch = stubFetch(() => jsonResponse([narrative()]));
  renderWithQuery(<ExplorerClient />);
  fireEvent.click(await screen.findByRole("button", { name: /^Details/ }));
  expect(screen.getByRole("dialog")).toHaveTextContent("KB-NAR-ABCDEF12");

  const box = screen.getByPlaceholderText(/Search the text/);
  for (const value of ["m", "ma", "mah"]) fireEvent.change(box, { target: { value } });
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(fetch.mock.calls[1]![0]).toContain("search=mah");
});

it("record details are a real dialog", async () => {
  stubFetch(() => jsonResponse([narrative()]));
  renderWithQuery(<ExplorerClient />);
  const inspect = await screen.findByRole("button", { name: /^Details/ });
  inspect.focus();
  fireEvent.click(inspect);
  const dialog = screen.getByRole("dialog", { name: "About this story" });
  expect(dialog).toHaveAttribute("aria-modal", "true");
  await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await waitFor(() => expect(inspect).toHaveFocus());
});

it("explorer loads further pages, then stops", async () => {
  const all = Array.from({ length: 51 }, (_, i) =>
    narrative({ narrative_id: `id-${String(i).padStart(5, "0")}` }),
  );
  const fetch = stubFetch((url) => {
    // Something was recorded in between, so the second page repeats a row.
    const offset = Number(new URL(url, "http://x").searchParams.get("offset") ?? 0);
    return jsonResponse(offset ? all.slice(49) : all.slice(0, 50));
  });
  renderWithQuery(<ExplorerClient />);
  fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
  expect(
    await screen.findByRole("button", { name: "Details KB-NAR-ID-00050" }),
  ).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /^Details/ })).toHaveLength(51);
  expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  expect(fetch.mock.calls.map(([url]) => url.split("?")[1])).toEqual([
    "limit=50",
    "limit=50&offset=50",
  ]);
});

it("explorer shows why loading failed", async () => {
  stubFetch(() => jsonResponse({ detail: "db down" }, 500));
  renderWithQuery(<ExplorerClient />);
  expect(await screen.findByText(/db down/)).toBeInTheDocument();
});

const ledgerRow = {
  narrative_id: "n1",
  pseudonymised_token: "KB-NAR-N1",
  status: "legacy_import",
  consent_timestamp: "2026-10-08T12:30:00+00:00",
  withdrawn_at: null,
  custodian_cbo: "Tareto Africa Trust",
  source: "legacy_import",
  signature: null,
};
const withdrawnRow = { ...ledgerRow, status: "withdrawn", custodian_cbo: null };

it("ledger shows a record as purged only after the server confirms", async () => {
  let confirm!: (r: Response) => void;
  let stored: object = ledgerRow;
  vi.stubGlobal("fetch", (url: string) =>
    url.includes("withdraw-consent/n1")
      ? new Promise<Response>((resolve) => (confirm = resolve))
      : Promise.resolve(jsonResponse([stored])),
  );
  renderWithQuery(<Ledger />);
  fireEvent.click(await screen.findByRole("button", { name: "Withdraw consent" }));
  fireEvent.click(screen.getByRole("button", { name: "Yes, delete it" }));
  expect(await screen.findByRole("button", { name: "Withdrawing…" })).toBeDisabled();
  expect(screen.queryByText(/story deleted/)).not.toBeInTheDocument();

  stored = withdrawnRow;
  confirm(jsonResponse({ status: "revoked" }));
  expect(await screen.findByText(/story deleted/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /withdraw/i })).not.toBeInTheDocument();
});

it.each([
  ["a server error", () => jsonResponse({ detail: "db down" }, 500), /db down/],
  ["an unconfirmed reply", () => jsonResponse({}), /Consent was not withdrawn/],
  [
    "a network failure",
    () => {
      throw new TypeError("Failed to fetch");
    },
    /cannot be reached/,
  ],
])("ledger keeps the record and allows a retry after %s", async (_, fail, message) => {
  let reply: () => Response = fail;
  let stored: object = ledgerRow;
  stubFetch((url) => (url.includes("withdraw") ? reply() : jsonResponse([stored])));
  renderWithQuery(<Ledger />);
  fireEvent.click(await screen.findByRole("button", { name: "Withdraw consent" }));
  fireEvent.click(screen.getByRole("button", { name: "Yes, delete it" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  expect(screen.getByText("KB-NAR-N1")).toBeInTheDocument();
  expect(screen.queryByText(/story deleted/)).not.toBeInTheDocument();

  reply = () => jsonResponse({ status: "revoked" });
  stored = withdrawnRow;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText(/story deleted/)).toBeInTheDocument();
});

it.each(["", "Maneno halisi ya msimulizi"])(
  "a microphone failure leaves the narrative %j untouched",
  async (typed) => {
    const getUserMedia = () => Promise.reject(new DOMException("denied", "NotAllowedError"));
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia } });
    renderWithQuery(<CaptureClient />);
    await giveConsent();
    choose("Story", typed);
    click("Kiswahili");
    click("Record voice");
    expect(await screen.findByRole("alert")).toHaveTextContent(/microphone is not allowed/);
    // The old fallback filled the box 1.2 s after the failure.
    await new Promise((r) => setTimeout(r, 1300));
    expect(screen.getByLabelText("Story")).toHaveValue(typed);
    expect(screen.queryByText(/Written down/)).not.toBeInTheDocument();
  },
);

it("asks for a typed story when the language is Maa, and never records", async () => {
  const getUserMedia = vi.fn();
  vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia } });
  const fetch = stubFetch(() => jsonResponse({}));
  renderWithQuery(<CaptureClient />);
  await giveConsent();
  const record = () => screen.getByRole("button", { name: "Record voice" });
  const note = /cannot turn spoken Maa into text yet\. Please type the story/;
  click("Kiswahili");
  expect(record()).toBeEnabled();
  expect(screen.queryByText(note)).not.toBeInTheDocument();

  click("Maa");
  expect(record()).toBeDisabled();
  expect(record()).toHaveAccessibleDescription(note);
  fireEvent.click(record());
  expect(getUserMedia).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  // Typing works as before.
  choose("Story", "Mfano wa kubuni wa simulizi.");
  click("Next");
  expect(await heading("Details")).toBeInTheDocument();
  click("Back");

  click("English");
  expect(record()).toBeEnabled();
});

it("recordings go to our own server only, and a failed transcription can be repeated", async () => {
  const browserSpeech = vi.fn();
  vi.stubGlobal("SpeechRecognition", browserSpeech);
  vi.stubGlobal("webkitSpeechRecognition", browserSpeech);
  const stream = { getTracks: () => [{ stop: vi.fn() }] };
  vi.stubGlobal("navigator", {
    ...navigator,
    mediaDevices: { getUserMedia: async () => stream },
  });
  vi.stubGlobal(
    "MediaRecorder",
    class {
      static isTypeSupported = () => true;
      stream = stream;
      ondataavailable?: (e: { data: Blob }) => void;
      onstop?: () => void;
      start() {}
      stop() {
        this.ondataavailable?.({ data: new Blob(["voice"]) });
        this.onstop?.();
      }
    },
  );
  URL.createObjectURL = () => "blob:x";
  URL.revokeObjectURL = () => {};
  let job: object = { status: "failed", error_message: "The audio file could not be read." };
  const fetch = stubFetch((url) =>
    url.endsWith("/api/jobs/transcribe") ? jsonResponse({ id: "j1" }, 202) : jsonResponse(job),
  );

  renderWithQuery(<CaptureClient />);
  await giveConsent();
  choose("Story", "Mwanzo");
  click("Record voice");
  expect(await screen.findByRole("alert")).toHaveTextContent(/Choose the language/);
  click("Kiswahili");
  click("Record voice");
  const stop = await screen.findByRole("button", { name: "Stop recording" });
  // The form stays as it is while someone is speaking.
  for (const name of ["Back", "Next"]) expect(screen.getByRole("button", { name })).toBeDisabled();
  fireEvent.click(stop);
  expect(await screen.findByRole("alert")).toHaveTextContent(/could not be read/);
  expect(screen.getByLabelText("Story")).toHaveValue("Mwanzo");

  job = { status: "completed", result: { transcript: "habari", language: "swahili" } };
  fireEvent.click(screen.getByRole("button", { name: "Try the recording again" }));
  expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  expect(await screen.findByText(/Written down ✓/)).toBeInTheDocument();
  expect(screen.getByLabelText("Story")).toHaveValue("Mwanzo habari");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();

  const uploads = fetch.mock.calls.filter(([, init]) => init?.method === "POST");
  expect(uploads).toHaveLength(2);
  for (const [url, init] of uploads) {
    expect(url).toMatch(/\/api\/jobs\/transcribe$/);
    expect((init!.body as FormData).get("language")).toBe("swahili");
  }

  // A bad take is dropped without being sent, and the text stays.
  const confirm = () => click("Yes, delete it");
  click("Record voice");
  fireEvent.click(await screen.findByRole("button", { name: "Delete this recording" }));
  confirm();
  expect(await screen.findByRole("button", { name: "Record voice" })).toBeEnabled();
  expect(fetch.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(2);
  expect(screen.getByLabelText("Story")).toHaveValue("Mwanzo habari");

  // Starting again empties the box, only after a confirmation, and needs no new consent.
  click("Delete and start again");
  click("Cancel");
  expect(screen.getByLabelText("Story")).toHaveValue("Mwanzo habari");
  click("Delete and start again");
  confirm();
  expect(screen.getByLabelText("Story")).toHaveValue("");
  expect(document.querySelector("audio")).toBeNull();
  expect(screen.queryByRole("button", { name: "Delete and start again" })).not.toBeInTheDocument();
  click("Record voice");
  fireEvent.click(await screen.findByRole("button", { name: "Stop recording" }));
  expect(await screen.findByText(/Written down ✓/)).toBeInTheDocument();
  expect(document.querySelector("audio")).not.toBeNull();
  expect(browserSpeech).not.toHaveBeenCalled();

  // The next narrator's form must not play this voice.
  click("Back");
  click("No");
  confirm();
  click("Start again");
  await giveConsent();
  expect(document.querySelector("audio")).toBeNull();
});

const submitReply = (analysis: object | null) => ({
  message: "ok",
  narrative_id: "abcdef12-1",
  status: "created",
  analysis,
});
const ANALYSIS = {
  prediction_label: "FGM",
  prediction_score: 0.9,
  confidence_breakdown: { FGM: 0.9 },
  detected_markers: [{ term: "ukeketaji", category: "FGM", meaning: "cutting" }],
  discourse_stance: "Descriptive",
  cultural_context_notes: "note from backend",
};
const heading = (name: string) => screen.findByRole("heading", { level: 2, name });

it("reads out the consent in both languages, and nothing can be entered before a yes", async () => {
  const getUserMedia = vi.fn();
  vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia } });
  const fetch = stubFetch(() => jsonResponse({}));
  renderWithQuery(<CaptureClient />);
  expect(await heading("Consent")).toHaveFocus();
  expect(screen.getByText("Step 1 of 4")).toBeInTheDocument();
  for (const part of ["What we keep", "Who can see it", "How to change your mind"])
    expect(screen.getByRole("heading", { name: part })).toBeInTheDocument();
  expect(screen.queryByText(/Unchecked draft/)).not.toBeInTheDocument();
  click("Kiswahili");
  expect(screen.getByText("Je, unakubali niandike simulizi yako?")).toBeInTheDocument();
  expect(screen.getByRole("note")).toHaveTextContent(/Kiswahili speaker must approve/);

  click("Hapana");
  expect(await heading("Nothing is recorded")).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Record voice" })).not.toBeInTheDocument();
  expect(getUserMedia).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  click("Start again");
  click("Ndiyo, amekubali");
  expect(await heading("Story")).toHaveFocus();
});

it("a later no deletes what was written, after a question", async () => {
  renderWithQuery(<CaptureClient />);
  await giveConsent();
  choose("Story", TEXT);
  click("Back");
  click("No");
  expect(screen.getByRole("alertdialog")).toHaveTextContent(/deletes what was written/);
  click("Cancel");
  await giveConsent();
  expect(screen.getByLabelText("Story")).toHaveValue(TEXT);
  click("Back");
  click("No");
  click("Yes, delete it");
  click("Start again");
  await giveConsent();
  expect(screen.getByLabelText("Story")).toHaveValue("");
});

it("capture suggests no answers and names the missing ones", async () => {
  const fetch = stubFetch(() => jsonResponse({}));
  renderWithQuery(<CaptureClient />);
  await giveConsent();
  for (const button of ["English", "Kiswahili", "Maa"])
    expect(screen.getByRole("button", { name: button })).toHaveAttribute("aria-pressed", "false");
  click("Next");
  expect(screen.getByRole("alert")).toHaveTextContent("Still missing: Language of the story.");
  click("English");
  choose("Story", "too short");
  click("Next");
  expect(screen.getByRole("alert")).toHaveTextContent("at least 10 characters");
  choose("Story", TEXT);
  click("Next");
  for (const box of screen.getAllByRole("combobox")) expect(box).toHaveValue("");
  expect(screen.getByLabelText("Source organisation")).toHaveValue("");
  choose("Gender", "Female");
  save();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Still missing: Age band, Sub-county, Source organisation, What is this story about?.",
  );
  expect(screen.getByLabelText("Age band")).toHaveAttribute("aria-invalid", "true");
  expect(fetch).not.toHaveBeenCalled();
});

it("a story from someone under 18 cannot be saved, only deleted", async () => {
  const fetch = stubFetch(() => jsonResponse(submitReply(null)));
  renderWithQuery(<CaptureClient />);
  expect(await screen.findByText(/Adults only for now/)).toBeInTheDocument();
  await fillIn();
  expect(screen.getByRole("button", { name: "Save story" })).toBeEnabled();
  choose("Age band", "Under 18");
  expect(screen.getByRole("alert")).toHaveTextContent(/this story cannot be saved/);
  const button = screen.getByRole("button", { name: "Save story" });
  expect(button).toBeDisabled();
  fireEvent.submit(button.closest("form")!);
  click("Delete this story");
  click("Cancel");
  click("Delete this story");
  click("Yes, delete it");
  expect(await heading("Consent")).toBeInTheDocument();
  await giveConsent();
  expect(screen.getByLabelText("Story")).toHaveValue("");
  expect(fetch).not.toHaveBeenCalled();
});

it.each<[Role, boolean]>([
  ["field_worker", false],
  ["reviewer", false],
  ["coordinator", true],
])("after saving, a %s sees the analysis: %s", async (role, seesAnalysis) => {
  // Even if the server did send it.
  const fetch = stubFetch(() => jsonResponse(submitReply(ANALYSIS)));
  const { container } = renderWithQuery(<CaptureClient />, { role });
  await fillIn();
  save();
  const saved = await heading("Saved");
  await waitFor(() => expect(saved).toHaveFocus());
  expect(!!screen.queryByText("note from backend")).toBe(seesAnalysis);
  // Closed until someone opens it: the narrator may be looking.
  for (const details of container.querySelectorAll("details")) expect(details.open).toBe(false);
  if (!seesAnalysis) expect(container).not.toHaveTextContent(/FGM|%|confidence|ukeketaji/i);
  const sent = JSON.parse(fetch.mock.calls[0]![1]!.body as string);
  expect(sent).toEqual({
    narrative_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    recorded_at: expect.stringMatching(/Z$/),
    narrative: TEXT,
    language: "Swahili",
    age_band: "26–35",
    gender: "Female",
    sub_county: "Narok North",
    source_org: "Tareto Africa Trust",
    label: "Not sure",
    consent_given: true,
  });
  const code = `KB-NAR-${sent.narrative_id.slice(0, 8).toUpperCase()}`;
  expect(screen.getByText(code, { selector: ".select-all" })).toBeInTheDocument();
  expect(screen.getByText(/slip of paper could expose them/)).toBeInTheDocument();
});

it("a saved story cannot be saved twice, and leaves only sub-county and language", async () => {
  const fetch = stubFetch(() => jsonResponse(submitReply(null)));
  renderWithQuery(<CaptureClient />, { role: "field_worker" });
  await fillIn();
  const button = screen.getByRole("button", { name: "Save story" });
  fireEvent.click(button);
  fireEvent.click(button);
  const another = await screen.findByRole("button", { name: "Record another" });
  expect(screen.queryByRole("button", { name: "Save story" })).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(Object.fromEntries(stored)).toEqual({
    [rememberedKey("u1")]: JSON.stringify({ language: "Swahili", sub_county: "Narok North" }),
  });

  fireEvent.click(another);
  expect(await heading("Consent")).toHaveFocus();
  await giveConsent();
  expect(screen.getByLabelText("Story")).toHaveValue("");
  expect(screen.getByRole("button", { name: "Kiswahili" })).toHaveAttribute("aria-pressed", "true");
  choose("Story", TEXT);
  click("Next");
  expect(screen.getByLabelText("Sub-county")).toHaveValue("Narok North");
  for (const label of ["Age band", "Gender", "Source organisation", "What is this story about?"])
    expect(screen.getByLabelText(label)).toHaveValue("");
});

it("a refused story stays in the form", async () => {
  stubFetch(() => jsonResponse({ detail: "Too long" }, 422));
  renderWithQuery(<CaptureClient />, { role: "field_worker" });
  await fillIn();
  save();
  expect(await screen.findByRole("alert")).toHaveTextContent("Too long");
  expect(screen.getByLabelText("Gender")).toHaveValue("Female");
  click("Back");
  expect(screen.getByLabelText("Story")).toHaveValue(`  ${TEXT}\n`);
});

it("lists and details cover the stories until one is asked for", async () => {
  stubFetch(() => jsonResponse([narrative()]));
  renderWithQuery(<ExplorerClient />);
  const show = await screen.findByRole("button", { name: "Show story KB-NAR-ABCDEF12" });
  expect(screen.queryByText("Mfano wa simulizi")).not.toBeInTheDocument();
  fireEvent.click(show);
  expect(screen.getByText("Mfano wa simulizi")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /^Details/ }));
  const record = screen.getByRole("dialog", { name: "About this story" });
  expect(record).not.toHaveTextContent("Mfano wa simulizi");
});

it("says on every page that demo data is made up, and only then", () => {
  const demo = profile({ role: "admin", org_slug: "demo-seed" });
  const { unmount } = renderWithQuery(<SiteHeader />, { auth: authAs(demo) });
  expect(screen.getByText(/^Demo data: these stories and numbers are made up$/)).toBeVisible();
  unmount();
  renderWithQuery(<SiteHeader />);
  expect(screen.queryByText(/^Demo data/)).not.toBeInTheDocument();
});

it("the help button offers the national lines to call, also without a login", () => {
  renderWithQuery(<SiteHeader />, { auth: authAs(null) });
  click("Report safely");
  const help = within(screen.getByRole("dialog", { name: "Someone needs help now" }));
  expect(help.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
    ["Call 1195", "tel:1195"],
    ["Call 116", "tel:116"],
    ["Call 999", "tel:999"],
  ]);
  expect(help.getByRole("note")).toHaveTextContent(/has not added its own contact yet/);
  expect(help.queryByText("What to do")).not.toBeInTheDocument();
});

it("ledger withdraws consent only after a confirmation that names the record", async () => {
  const other = { ...ledgerRow, narrative_id: "n2", pseudonymised_token: "KB-NAR-N2" };
  const fetch = stubFetch((url) =>
    jsonResponse(url.includes("withdraw") ? { status: "revoked" } : [ledgerRow, other]),
  );
  const posts = () => fetch.mock.calls.filter(([url]) => url.includes("withdraw"));
  renderWithQuery(<Ledger />);
  const buttons = await screen.findAllByRole("button", { name: "Withdraw consent" });
  fireEvent.click(buttons[1]!);
  expect(screen.getByText(/permanently deletes the story KB-NAR-N2/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByText(/permanently deletes/)).not.toBeInTheDocument();
  expect(posts()).toHaveLength(0);

  fireEvent.click(screen.getAllByRole("button", { name: "Withdraw consent" })[1]!);
  fireEvent.click(screen.getByRole("button", { name: "Yes, delete it" }));
  await waitFor(() => expect(posts().map(([url]) => url)).toEqual([expect.stringMatching(/n2$/)]));
});

it("ledger clears a record that the server no longer has", async () => {
  let gone = false;
  stubFetch((url) => {
    if (!url.includes("withdraw")) return jsonResponse([gone ? withdrawnRow : ledgerRow]);
    // The first withdrawal worked, but its reply never arrived.
    if (gone) return jsonResponse({ detail: "No stored narrative has this ID." }, 404);
    gone = true;
    throw new TypeError("Failed to fetch");
  });
  renderWithQuery(<Ledger />);
  fireEvent.click(await screen.findByRole("button", { name: "Withdraw consent" }));
  fireEvent.click(screen.getByRole("button", { name: "Yes, delete it" }));
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByText(/story deleted/)).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("the ledger loads further pages, then stops", async () => {
  const all = Array.from({ length: 51 }, (_, i) => ({
    ...ledgerRow,
    narrative_id: `n${i}`,
    pseudonymised_token: `KB-NAR-${i}`,
  }));
  const fetch = stubFetch((url) => {
    const { searchParams } = new URL(url, "http://x");
    const from = Number(searchParams.get("offset"));
    return jsonResponse({
      audit_ledger: all.slice(from, from + Number(searchParams.get("limit"))),
    });
  });
  renderWithQuery(<Ledger />);
  expect(await screen.findByText("KB-NAR-49")).toBeInTheDocument();
  expect(screen.queryByText("KB-NAR-50")).not.toBeInTheDocument();
  click("Load more");
  expect(await screen.findByText("KB-NAR-50")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("ledger shows what is on record and the result of a check", async () => {
  stubFetch((url) =>
    jsonResponse(url.endsWith("/ledger-check") ? { status: "altered" } : [ledgerRow]),
  );
  renderWithQuery(<Ledger />);
  expect(await screen.findByText(/Stated in the old files, not verified/)).toBeInTheDocument();
  expect(screen.getByText(/not signed/)).toBeInTheDocument();
  expect(screen.queryByText("✓")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Check the records" }));
  expect(await screen.findByText(/changed outside the app/)).toBeInTheDocument();
});

const EMPTY_STATS = {
  total_narratives: 0,
  by_language: {},
  by_category: {},
  by_sub_county: {},
  by_stance: {},
  signals_by_sub_county: {},
  by_review: {},
  by_consent: {},
};
const EMPTY_REPORT = {
  total_evaluated: 0,
  accuracy: 0,
  macro_f1: 0,
  cohens_kappa: 0,
  per_class: {},
  confusion_matrix: {},
  reviewed: 0,
  reviews: { waiting: 0, verified: 0, corrected: 0, flagged: 0 },
  agreement: { stories: 0, same_label: 0, same_stance: 0, label_kappa: null, stance_kappa: null },
  engines: {},
};
const backend =
  (stats: object, report: object, rows: object[]) =>
  (url: string): Response => {
    if (url.endsWith("/api/stats")) return jsonResponse(stats);
    return jsonResponse(url.endsWith("/validation-report") ? report : rows);
  };

it.each([
  ["dashboard", <Overview key="d" />, 3],
  ["validation", <Report key="v" />, 1],
  ["map", <SignalsClient key="m" />, 1],
  ["ledger", <Ledger key="l" />, 1],
])("%s shows an error and no figures when the backend fails", async (_, page, alerts) => {
  stubFetch(() => jsonResponse({ detail: "db down" }, 503));
  const { container } = renderWithQuery(page);
  await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(alerts));
  for (const alert of screen.getAllByRole("alert")) {
    expect(alert).toHaveTextContent("db down");
  }
  expect(container).not.toHaveTextContent(/\d/);
});

const SIGNALS = {
  total: 10,
  harm: 4,
  support: 1,
  advocacy: 2,
  neutral: 1,
  needs_review: 2,
  reviewed: 8,
  harm_fgm: 3,
  harm_child_marriage: 1,
  enough: true,
};
const FEW = {
  ...SIGNALS,
  total: 3,
  harm: 1,
  support: 0,
  advocacy: 0,
  neutral: 0,
  reviewed: 1,
  harm_fgm: 1,
  enough: false,
};

it("the signals page shows plain numbers and never a risk level", async () => {
  const places = { "Narok West": SIGNALS, "Kajiado East": FEW };
  const stats = { ...EMPTY_STATS, total_narratives: 12, signals_by_sub_county: places };
  stubFetch(backend(stats, EMPTY_REPORT, []));
  const { container } = renderWithQuery(<SignalsClient />);
  const west = (await screen.findByRole("heading", { name: "Narok West" })).closest("li")!;
  expect(west).toHaveTextContent(
    /Harm or concern reported4FGM: 3 · Child marriage: 1Speaking in favour of it1Speaking against it2None of these1Not reviewed, or unclear2$/,
  );
  const east = screen.getByRole("heading", { name: "Kajiado East" }).closest("li")!;
  expect(east).toHaveTextContent(/Too few stories to tell. At least 5 must/);
  expect(screen.getAllByText("No stories recorded")).toHaveLength(9);
  // The shades follow how much was reviewed, not how much harm was found.
  const place = (name: string) => screen.getByRole("button", { name });
  expect(place("Narok West: 8 reviewed")).toHaveClass("fill-primary/35");
  expect(place("Kajiado East: 1 reviewed")).toHaveClass("fill-primary/15");
  expect(screen.getAllByRole("button", { name: /: 0 reviewed$/ })).toHaveLength(9);
  expect(screen.getByText(/Darker means that more stories were reviewed/)).toBeInTheDocument();
  expect(container).not.toHaveTextContent(/risk|critical|moderate|%/i);
});

it("the map shows the numbers of a chosen place, one county, and new stories", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    let signals = SIGNALS;
    stubFetch(() =>
      jsonResponse({
        ...EMPTY_STATS,
        total_narratives: 12,
        signals_by_sub_county: { "Narok West": signals },
      }),
    );
    renderWithQuery(<SignalsClient />);
    const west = await screen.findByRole("button", { name: "Narok West: 8 reviewed" });
    const panel = screen.getByRole("status");
    expect(panel).toHaveTextContent("Choose a place");
    fireEvent.keyDown(west, { key: "Enter" });
    expect(panel).toHaveTextContent(/^Narok West.*Harm or concern reported4/);
    fireEvent.click(screen.getByRole("button", { name: "Trans Mara East: 0 reviewed" }));
    expect(panel).toHaveTextContent("Trans Mara EastNo stories recorded");

    signals = { ...SIGNALS, reviewed: 25 };
    await vi.advanceTimersByTimeAsync(STATS_EVERY_MS);
    expect(await screen.findByRole("button", { name: "Narok West: 25 reviewed" })).toHaveClass(
      "fill-primary/60",
    );
    fireEvent.click(screen.getByRole("button", { name: "Kajiado" }));
    expect(screen.queryByRole("button", { name: /Narok West/ })).toBeNull();
    expect(panel).toHaveTextContent("Choose a place");
    expect(screen.getAllByRole("button", { name: /reviewed$/ })).toHaveLength(5);
  } finally {
    vi.useRealTimers();
  }
});

it("the overview counts reviews, and warns about a small comparison", async () => {
  const stats = {
    ...EMPTY_STATS,
    total_narratives: 12,
    by_review: { waiting: 5 },
    signals_by_sub_county: { "Narok West": SIGNALS, "Kajiado East": FEW },
  };
  const report = { ...EMPTY_REPORT, total_evaluated: 7, accuracy: 0.7143 };
  stubFetch(backend(stats, report, [narrative()]));
  renderWithQuery(<Overview />);
  const card = async (label: string) =>
    (await screen.findAllByText(label))[0]!.parentElement!.textContent;
  expect(await card("Waiting for review")).toMatch(/review5Nobody/);
  expect(await card("Harm or concern reported")).toMatch(/reported5Found/);
  expect(await card("Speaking against it")).toMatch(/it2Found/);
  expect(await card("App matched people")).toBe("App matched people5 of 7Too few to judge");
  expect(await screen.findByText("Too few stories to tell")).toBeInTheDocument();
});

it("overview, accuracy and signals have empty states", async () => {
  stubFetch(backend(EMPTY_STATS, EMPTY_REPORT, []));
  renderWithQuery(<Overview />);
  expect(await screen.findAllByText("No stories recorded yet.")).toHaveLength(2);
  cleanup();
  renderWithQuery(<Report />);
  expect(await screen.findByText(/nothing to compare yet/)).toBeInTheDocument();
  cleanup();
  renderWithQuery(<SignalsClient />);
  expect(await screen.findAllByText("No stories recorded")).toHaveLength(11);
  expect(screen.getByRole("status")).toHaveTextContent("No stories recorded yet.");
});

it.each([
  [12, 0.41, "too few stories to interpret"],
  [40, null, "too few stories to interpret"],
  [40, 0.41, "Cohen's κ: 0.41"],
])("shows how far reviewers agree on %s stories, with kappa %s", async (n, kappa, shown) => {
  const agreement = {
    stories: n,
    same_label: 9,
    same_stance: 8,
    label_kappa: kappa,
    stance_kappa: null,
  };
  stubFetch(() => jsonResponse({ ...EMPTY_REPORT, agreement }));
  renderWithQuery(<Report />);
  const row = (await screen.findByText("Same topic")).parentElement!;
  expect(row).toHaveTextContent(`9 of ${n}`);
  expect(row).toHaveTextContent(shown);
});

it.each([
  [5, true],
  [40, false],
])("accuracy of %s stories comes with a warning: %s", async (n, warned) => {
  const report = {
    ...EMPTY_REPORT,
    total_evaluated: n,
    accuracy: 0.8,
    macro_f1: 0.4,
    kappa_interpretation: "Substantial Agreement",
    per_class: { FGM: { precision: 0.9, recall: 0.8, f1_score: 0.85, support: n } },
    confusion_matrix: { FGM: { FGM: n - 1, None: 1 } },
  };
  stubFetch(() => jsonResponse(report));
  renderWithQuery(<Report />);
  expect(await screen.findByText(new RegExp(`in ${n * 0.8} of ${n} stories`))).toBeInTheDocument();
  expect(screen.getByText(`Found ${n - 1} of ${n}`)).toBeInTheDocument();
  expect(!!screen.queryByText(/Too few stories to judge the app/)).toBe(warned);
  expect(!!screen.queryByText("Substantial Agreement")).toBe(!warned);
  expect(screen.getByText("Technical details").closest("details")).not.toHaveAttribute("open");
  const cells = [
    ...screen.getAllByRole("table", { hidden: true })[0]!.querySelectorAll("tbody td"),
  ];
  expect(cells.slice(0, 4).map((c) => c.textContent)).toEqual([String(n - 1), "0", "0", "1"]);
});

it("shows the accuracy of each language, and which one has too few stories", async () => {
  const by_language = {
    Swahili: { stories: 40, accuracy: 0.9, macro_f1: 0.81 },
    Maa: { stories: 5, accuracy: 0.2, macro_f1: 0.1 },
  };
  stubFetch(() => jsonResponse({ ...EMPTY_REPORT, total_evaluated: 45, by_language }));
  renderWithQuery(<Report />);
  await screen.findByRole("heading", { name: "Matched people, by language" });
  const row = (name: string) => screen.getByText(name).parentElement!;
  expect(row("Kiswahili")).toHaveTextContent("Kiswahili36 of 40Macro F1: 0.81");
  expect(row("Maa")).toHaveTextContent("Maa1 of 5Too few stories to judge this language");
  expect(row("English")).toHaveTextContent("EnglishNo stories to compare");
});
