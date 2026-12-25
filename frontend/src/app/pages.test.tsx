import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { rememberedKey } from "@/shared/capture";
import type { Role } from "@/shared/types";
import {
  TEXT,
  choose,
  fillIn,
  giveConsent,
  jsonResponse,
  narrative,
  renderWithQuery,
  save,
  stubFetch,
} from "@/test/helpers";
import CaptureClient from "./capture/client";
import { Overview } from "./dashboard/overview";
import { Ledger } from "./ethics/ledger";
import ExplorerClient from "./explorer/client";
import MapClient from "./map/client";
import { Report } from "./validation/report";

let stored: Map<string, string>;
beforeEach(() => {
  stored = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });
});

it("explorer debounces search and opens record details", async () => {
  const fetch = stubFetch(() => jsonResponse([narrative()]));
  renderWithQuery(<ExplorerClient />);
  fireEvent.click(await screen.findByRole("button", { name: "Inspect" }));
  expect(screen.getByText("KB-NAR-ABCDEF12")).toBeInTheDocument();

  const box = screen.getByPlaceholderText(/Search text/);
  for (const value of ["m", "ma", "mah"]) fireEvent.change(box, { target: { value } });
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(fetch.mock.calls[1]![0]).toContain("search=mah");
});

it("record details are a real dialog", async () => {
  stubFetch(() => jsonResponse([narrative()]));
  renderWithQuery(<ExplorerClient />);
  const inspect = await screen.findByRole("button", { name: "Inspect" });
  inspect.focus();
  fireEvent.click(inspect);
  const dialog = screen.getByRole("dialog", { name: "Record details" });
  expect(dialog).toHaveAttribute("aria-modal", "true");
  await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await waitFor(() => expect(inspect).toHaveFocus());
});

it("explorer loads further pages, then stops", async () => {
  const all = Array.from({ length: 51 }, (_, i) => narrative({ narrative_id: `id-${i}` }));
  const fetch = stubFetch((url) => {
    // Something was recorded in between, so the second page repeats a row.
    const offset = Number(new URL(url, "http://x").searchParams.get("offset") ?? 0);
    return jsonResponse(offset ? all.slice(49) : all.slice(0, 50));
  });
  renderWithQuery(<ExplorerClient />);
  fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
  expect(await screen.findByText("id-50")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "Inspect" })).toHaveLength(51);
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
  expect(screen.queryByText(/record purged/)).not.toBeInTheDocument();

  stored = withdrawnRow;
  confirm(jsonResponse({ status: "revoked" }));
  expect(await screen.findByText(/record purged/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /withdraw/i })).not.toBeInTheDocument();
});

it.each([
  ["a server error", () => jsonResponse({ detail: "db down" }, 500), /db down/],
  ["an unconfirmed reply", () => jsonResponse({}), /did not confirm/],
  [
    "a network failure",
    () => {
      throw new TypeError("Failed to fetch");
    },
    /Failed to fetch/,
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
  expect(screen.queryByText(/record purged/)).not.toBeInTheDocument();

  reply = () => jsonResponse({ status: "revoked" });
  stored = withdrawnRow;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText(/record purged/)).toBeInTheDocument();
});

it.each(["", "Maneno halisi ya msimulizi"])(
  "a microphone failure leaves the narrative %j untouched",
  async (typed) => {
    const getUserMedia = () => Promise.reject(new DOMException("denied", "NotAllowedError"));
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia } });
    renderWithQuery(<CaptureClient />);
    giveConsent();
    choose("Narrative", typed);
    fireEvent.click(screen.getByRole("button", { name: "Kiswahili" }));
    fireEvent.click(screen.getByRole("button", { name: "Oral capture" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Microphone access denied/);
    // The old fallback filled the box 1.2 s after the failure.
    await new Promise((r) => setTimeout(r, 1300));
    expect(screen.getByLabelText("Narrative")).toHaveValue(typed);
    expect(screen.queryByText(/Transcribed/)).not.toBeInTheDocument();
  },
);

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
  giveConsent();
  choose("Narrative", "Mwanzo");
  fireEvent.click(screen.getByRole("button", { name: "Oral capture" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/Choose the narrative language/);
  fireEvent.click(screen.getByRole("button", { name: "Kiswahili" }));
  fireEvent.click(screen.getByRole("button", { name: "Oral capture" }));
  const stop = await screen.findByRole("button", { name: "Stop recording" });
  expect(screen.getByRole("checkbox")).toBeDisabled(); // consent cannot end while recording
  fireEvent.click(stop);
  expect(await screen.findByRole("alert")).toHaveTextContent(/could not be read/);
  expect(screen.getByLabelText("Narrative")).toHaveValue("Mwanzo");

  job = { status: "completed", result: { transcript: "habari", language: "swahili" } };
  fireEvent.click(screen.getByRole("button", { name: "Transcribe again" }));
  expect(screen.getByRole("button", { name: "Save narrative" })).toBeDisabled();
  expect(await screen.findByText(/Transcribed ✓/)).toBeInTheDocument();
  expect(screen.getByLabelText("Narrative")).toHaveValue("Mwanzo habari");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();

  const uploads = fetch.mock.calls.filter(([, init]) => init?.method === "POST");
  expect(uploads).toHaveLength(2);
  for (const [url, init] of uploads) {
    expect(url).toMatch(/\/api\/jobs\/transcribe$/);
    expect((init!.body as FormData).get("language")).toBe("swahili");
  }
  expect(browserSpeech).not.toHaveBeenCalled();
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
it("capture is locked until consent is ticked", async () => {
  const getUserMedia = vi.fn();
  vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia } });
  const fetch = stubFetch(() => jsonResponse({}));
  renderWithQuery(<CaptureClient />);
  const locked = () => [
    screen.getByLabelText("Narrative"),
    screen.getByRole("button", { name: "Oral capture" }),
    screen.getByRole("button", { name: "Kiswahili" }),
    screen.getByLabelText("Age band"),
    screen.getByRole("button", { name: "Save narrative" }),
  ];
  for (const field of locked()) expect(field).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Oral capture" }));
  expect(getUserMedia).not.toHaveBeenCalled();
  giveConsent();
  for (const field of locked()) expect(field).toBeEnabled();
  giveConsent();
  for (const field of locked()) expect(field).toBeDisabled();
  expect(fetch).not.toHaveBeenCalled();
});

it("capture suggests no answers and names the missing ones", () => {
  const fetch = stubFetch(() => jsonResponse({}));
  renderWithQuery(<CaptureClient />);
  giveConsent();
  for (const box of screen.getAllByRole("combobox")) expect(box).toHaveValue("");
  expect(screen.getByLabelText("Source organisation")).toHaveValue("");
  for (const button of ["English", "Kiswahili", "Maa"])
    expect(screen.getByRole("button", { name: button })).toHaveAttribute("aria-pressed", "false");
  choose("Narrative", TEXT);
  choose("Gender", "Female");
  save();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Still missing: Narrative language, Age band, Sub-county, Source organisation, Ground-truth annotation.",
  );
  expect(screen.getByLabelText("Age band")).toHaveAttribute("aria-invalid", "true");
  expect(fetch).not.toHaveBeenCalled();
});

it.each<[Role, boolean]>([
  ["field_worker", false],
  ["reviewer", true],
])("after saving, a %s sees the analysis: %s", async (role, seesAnalysis) => {
  // Even if the server did send it.
  const fetch = stubFetch(() => jsonResponse(submitReply(ANALYSIS)));
  const { container } = renderWithQuery(<CaptureClient />, { role });
  fillIn();
  save();
  expect(await screen.findByRole("heading", { name: "Saved" })).toHaveFocus();
  expect(screen.getByText("KB-NAR-ABCDEF12", { selector: ".select-all" })).toBeInTheDocument();
  expect(!!screen.queryByText("note from backend")).toBe(seesAnalysis);
  if (!seesAnalysis) expect(container).not.toHaveTextContent(/FGM|%|confidence|ukeketaji/i);
  expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({
    narrative_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    narrative: TEXT,
    language: "Swahili",
    age_band: "26–35",
    gender: "Female",
    sub_county: "Narok North",
    source_org: "Tareto Africa Trust",
    label: "Not sure",
    consent_given: true,
  });
});

it("a saved narrative cannot be saved twice, and leaves only sub-county and language", async () => {
  const fetch = stubFetch(() => jsonResponse(submitReply(null)));
  renderWithQuery(<CaptureClient />, { role: "field_worker" });
  fillIn();
  const button = screen.getByRole("button", { name: "Save narrative" });
  fireEvent.click(button);
  fireEvent.click(button);
  const another = await screen.findByRole("button", { name: "Record another" });
  expect(screen.queryByRole("button", { name: "Save narrative" })).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(Object.fromEntries(stored)).toEqual({
    [rememberedKey("u1")]: JSON.stringify({ language: "Swahili", sub_county: "Narok North" }),
  });

  fireEvent.click(another);
  await waitFor(() => expect(screen.getByRole("checkbox")).toHaveFocus());
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  expect(screen.getByLabelText("Sub-county")).toHaveValue("Narok North");
  expect(screen.getByRole("button", { name: "Kiswahili" })).toHaveAttribute("aria-pressed", "true");
  for (const label of ["Narrative", "Age band", "Gender", "Source organisation"])
    expect(screen.getByLabelText(label)).toHaveValue("");
  expect(screen.getByLabelText("Ground-truth annotation")).toHaveValue("");
});

it("a refused narrative stays in the form", async () => {
  stubFetch(() => jsonResponse({ detail: "Too long" }, 422));
  renderWithQuery(<CaptureClient />, { role: "field_worker" });
  fillIn();
  save();
  expect(await screen.findByRole("alert")).toHaveTextContent("Too long");
  expect(screen.getByLabelText("Narrative")).toHaveValue(`  ${TEXT}\n`);
  expect(screen.getByRole("checkbox")).toBeChecked();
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
  expect(screen.getByText(/permanently deletes the narrative KB-NAR-N2/)).toBeInTheDocument();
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
  expect(await screen.findByText(/record purged/)).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("ledger shows what is on record and the result of a check", async () => {
  stubFetch((url) =>
    jsonResponse(url.endsWith("/ledger-check") ? { status: "altered" } : [ledgerRow]),
  );
  renderWithQuery(<Ledger />);
  expect(await screen.findByText(/Stated in the old files, not verified/)).toBeInTheDocument();
  expect(screen.getByText(/not signed/)).toBeInTheDocument();
  expect(screen.queryByText("✓")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Check the log" }));
  expect(await screen.findByText(/changed outside the app/)).toBeInTheDocument();
});

const EMPTY_STATS = {
  total_narratives: 0,
  by_language: {},
  by_category: {},
  by_sub_county: {},
  by_stance: {},
  signals_by_sub_county: {},
  by_consent: {},
};
const EMPTY_REPORT = {
  total_evaluated: 0,
  accuracy: 0,
  macro_f1: 0,
  cohens_kappa: 0,
  per_class: {},
  confusion_matrix: {},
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
  ["map", <MapClient key="m" />, 1],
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

it("map and hotspots use the server's counts of all narratives", async () => {
  const signals = { total: 90, fgm: 60, child_marriage: 7, advocacy: 3 };
  const stats = { ...EMPTY_STATS, signals_by_sub_county: { "Narok West": signals } };
  stubFetch(backend(stats, EMPTY_REPORT, [narrative()]));
  renderWithQuery(<MapClient />);
  expect(await screen.findByText("90")).toBeInTheDocument();
  renderWithQuery(<Overview />);
  expect(await screen.findByText("67")).toBeInTheDocument();
});

it("dashboard shows the backend's figures", async () => {
  const stats = { ...EMPTY_STATS, total_narratives: 8, by_category: { FGM: 6 } };
  const report = { ...EMPTY_REPORT, total_evaluated: 7, macro_f1: 0.6981 };
  stubFetch(backend(stats, report, [narrative()]));
  renderWithQuery(<Overview />);
  expect(await screen.findByText("75% of narratives")).toBeInTheDocument();
  expect(await screen.findByText("0.70")).toBeInTheDocument();
  expect(await screen.findByText("Mfano wa simulizi")).toBeInTheDocument();
  expect(screen.getByText("0% of narratives")).toBeInTheDocument();
});

it("dashboard, validation and map have empty states", async () => {
  stubFetch(backend(EMPTY_STATS, EMPTY_REPORT, []));
  renderWithQuery(<Overview />);
  expect(await screen.findByText("No verified field narratives yet")).toBeInTheDocument();
  expect(await screen.findByText("No signals recorded yet.")).toBeInTheDocument();
  renderWithQuery(<Report />);
  expect(await screen.findByText(/nothing to evaluate/)).toBeInTheDocument();
  renderWithQuery(<MapClient />);
  expect(await screen.findAllByText("No data")).toHaveLength(11);
});

it("validation shows the backend's report", async () => {
  const report = {
    ...EMPTY_REPORT,
    total_evaluated: 5,
    macro_f1: 0.4,
    kappa_interpretation: "Moderate Agreement",
    per_class: { FGM: { precision: 0.9, recall: 0.8, f1_score: 0.85, support: 5 } },
    confusion_matrix: { FGM: { FGM: 4, None: 1 } },
  };
  stubFetch(() => jsonResponse(report));
  renderWithQuery(<Report />);
  expect(await screen.findByText("Moderate Agreement")).toBeInTheDocument();
  const [matrix] = screen.getAllByRole("table");
  const cells = [...matrix!.querySelectorAll("td")].map((c) => c.textContent);
  expect(cells.slice(0, 4)).toEqual(["4", "0", "0", "1"]);
});
