import "fake-indexeddb/auto";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import { webcrypto } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import CaptureClient from "@/app/capture/client";
import { PendingBadge } from "@/components/OutboxPanel";
import { authAs, jsonResponse, profile, renderWithQuery, stubFetch } from "@/test/helpers";
import type { NarrativeSubmission } from "@/shared/types";
import { OutboxSync, outbox } from "./outbox";
import {
  changeKeyPassword,
  forgetUser,
  lock,
  outboxStore as store,
  prepareKeys,
  rememberUser,
  rememberedUser,
  unlock,
} from "./outbox-store";

const PASSWORD = "correct horse battery";
const TEXT = "Wazee wanasema ukeketaji";
const submission: NarrativeSubmission = {
  narrative: TEXT,
  language: "Swahili",
  age_band: "26–35",
  gender: "Female",
  sub_county: "Narok North",
  source_org: "CBO",
  label: "FGM",
  consent_given: true,
};
const analysis = {
  prediction_label: "FGM",
  prediction_score: 0.9,
  confidence_breakdown: { FGM: 0.9 },
  detected_markers: [],
  discourse_stance: "Needs review",
  cultural_context_notes: "note from backend",
};
const unreachable = (): Response => {
  throw new TypeError("Failed to fetch");
};
const accept = (_: string, init?: RequestInit) => {
  const { narrative_id } = JSON.parse(init!.body as string);
  return jsonResponse({ message: "ok", status: "created", narrative_id, analysis }, 201);
};
const bodies = (fetch: ReturnType<typeof stubFetch>) =>
  fetch.mock.calls.map(([, init]) => JSON.parse(init!.body as string));

// Real encryption, but passwords are not made as slow to guess as in the app.
const deriveKey = (
  algorithm: Pbkdf2Params,
  base: CryptoKey,
  type: AesDerivedKeyParams,
  extractable: boolean,
  usages: KeyUsage[],
) =>
  webcrypto.subtle.deriveKey({ ...algorithm, iterations: 1000 }, base, type, extractable, usages);
const subtle = new Proxy(webcrypto.subtle, {
  get: (target, name: keyof SubtleCrypto) =>
    name === "deriveKey" ? deriveKey : (target[name] as () => unknown).bind(target),
});

beforeEach(async () => {
  vi.stubGlobal("crypto", {
    subtle,
    randomUUID: () => webcrypto.randomUUID(),
    getRandomValues: (array: Uint8Array) => webcrypto.getRandomValues(array),
  });
  globalThis.indexedDB = new IDBFactory();
  lock();
  await outbox.setUser(null);
  await prepareKeys("u1", PASSWORD);
  await outbox.setUser("u1");
});

/** Everything that is on disk, as text. */
async function disk() {
  const db = await new Promise<IDBDatabase>((resolve) => {
    const request = indexedDB.open("kinga-binti-outbox");
    request.onsuccess = () => resolve(request.result);
  });
  const rows = await Promise.all(
    ["keys", "items", "session"].map(
      (name) =>
        new Promise<unknown[]>((resolve) => {
          const request = db.transaction(name).objectStore(name).getAll();
          request.onsuccess = () => resolve(request.result);
        }),
    ),
  );
  db.close();
  const text = (value: unknown): string => {
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value))
      return Buffer.from(value as Uint8Array).toString("latin1");
    if (Object.prototype.toString.call(value) === "[object ArrayBuffer]")
      return Buffer.from(value as ArrayBuffer).toString("latin1");
    return value && typeof value === "object"
      ? Object.values(value).map(text).join("|")
      : String(value);
  };
  return text(rows);
}

async function queueOne() {
  stubFetch(unreachable);
  const outcome = await outbox.submit(submission);
  if (outcome.status !== "queued") throw new Error("not queued");
  return outcome.id;
}

it("keeps an unsent narrative encrypted, then sends it once and deletes it", async () => {
  const id = await queueOne();
  expect(outbox.getState().entries).toMatchObject([{ id, user_id: "u1" }]);
  const stored = await disk();
  expect(stored).toContain(id);
  for (const secret of [TEXT, "Narok North", PASSWORD]) expect(stored).not.toContain(secret);

  const fetch = stubFetch(accept);
  await Promise.all([outbox.sync(), outbox.sync()]);
  expect(bodies(fetch)).toEqual([
    { ...submission, narrative_id: id, recorded_at: expect.stringMatching(/Z$/) },
  ]);
  expect(outbox.getState()).toMatchObject({ entries: [], sending: false, message: "" });
  expect(await disk()).not.toContain(id);
});

it("sends the same ID again after a request without an answer", async () => {
  const fetch = stubFetch(unreachable);
  await outbox.submit(submission);
  await outbox.sync();
  const [first, second] = bodies(fetch);
  expect(first.narrative_id).toMatch(/^[0-9a-f-]{36}$/);
  expect(second.narrative_id).toBe(first.narrative_id);
  expect(outbox.getState().entries).toHaveLength(1);
  expect(outbox.getState().message).toMatch(/Failed to fetch/);
});

it("needs the password after a page reload, but not to save", async () => {
  const first = await queueOne();
  lock(); // a reload
  await queueOne();
  const fetch = stubFetch(accept);
  await outbox.sync();
  // The second one was saved since then, so it can already be sent.
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(outbox.getState()).toMatchObject({ locked: true, entries: [{ id: first }] });

  await expect(unlock("u1", "wrong")).rejects.toThrow(/Wrong password/);
  await unlock("u1", PASSWORD);
  await outbox.sync();
  expect(bodies(fetch)[1]).toMatchObject({ narrative: TEXT, narrative_id: first });
  expect(outbox.getState()).toMatchObject({ locked: false, entries: [] });
});

it("survives a password change, and a reset by an admin", async () => {
  await queueOne();
  await changeKeyPassword("u1", PASSWORD, "second password");
  lock();
  await expect(unlock("u1", PASSWORD)).rejects.toThrow();
  await prepareKeys("u1", "set by an admin"); // the next login
  await expect(store.read(outbox.getState().entries[0]!.id)).rejects.toThrow();
  await unlock("u1", "second password");
  stubFetch(accept);
  await outbox.sync();
  expect(outbox.getState().entries).toEqual([]);
  // Nothing needs the old key any more.
  await prepareKeys("u1", "set by an admin");
  lock();
  await unlock("u1", "set by an admin");
});

it.each([
  [410, "Consent was withdrawn", 0, undefined],
  [422, "narrative: too short", 1, "narrative: too short"],
  [409, "ID taken", 1, "ID taken"],
  [503, "Database down", 1, undefined],
  [401, "Please log in", 1, undefined],
])("after %i the copy is kept only if it is still needed", async (code, detail, left, problem) => {
  await queueOne();
  stubFetch(() => jsonResponse({ detail }, code));
  await outbox.sync();
  const { entries, message } = outbox.getState();
  expect(entries).toHaveLength(left);
  expect(entries[0]?.problem).toBe(problem);
  if (!problem) expect(message).toBeTruthy();
});

it("a refused narrative does not hold up the others, and is retried only on request", async () => {
  const bad = await queueOne();
  await queueOne();
  const refuse = (url: string, init?: RequestInit) =>
    (init!.body as string).includes(bad) ? jsonResponse({ detail: "no" }, 422) : accept(url, init);
  stubFetch(refuse);
  await outbox.sync();
  expect(outbox.getState().entries).toMatchObject([{ id: bad, problem: "no" }]);
  const fetch = stubFetch(accept);
  await outbox.sync();
  expect(fetch).not.toHaveBeenCalled();
  await outbox.sync({ retryRefused: true });
  expect(outbox.getState().entries).toEqual([]);
});

it("never sends one user's narratives as another", async () => {
  await queueOne();
  await prepareKeys("u2", "another password");
  await outbox.setUser("u2");
  const fetch = stubFetch(accept);
  await outbox.sync();
  expect(outbox.getState().entries).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
  await outbox.setUser("u1");
  expect(outbox.getState().entries).toHaveLength(1);
});

it("does not hide that a narrative could not be saved", async () => {
  await outbox.setUser("no-keys");
  stubFetch(unreachable);
  await expect(outbox.submit(submission)).rejects.toThrow(/not saved on this device either/);
  stubFetch(() => jsonResponse({ detail: "Consent is mandatory" }, 400));
  await expect(outbox.submit(submission)).rejects.toThrow("Consent is mandatory");
});

it("remembers who is logged in until the logout", async () => {
  await rememberUser(profile());
  expect(await rememberedUser()).toEqual(profile());
  await forgetUser();
  expect(await rememberedUser()).toBeUndefined();
});

it("capture saves offline, shows what is waiting, and sends it on reconnect", async () => {
  stubFetch(unreachable);
  renderWithQuery(
    <>
      <OutboxSync />
      <PendingBadge />
      <CaptureClient />
    </>,
    { auth: authAs(profile()) },
  );
  fireEvent.change(screen.getByLabelText("Narrative"), { target: { value: TEXT } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Analyse narrative" }));
  expect(await screen.findByText("Saved in this browser")).toBeInTheDocument();
  expect(screen.getByText("1 waiting to be sent")).toBeInTheDocument();
  expect(screen.getByLabelText("Narrative")).toHaveValue("");
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  expect(screen.queryByText(TEXT)).not.toBeInTheDocument();

  const fetch = stubFetch(accept);
  act(() => void window.dispatchEvent(new Event("online")));
  await waitFor(() => expect(screen.queryByText(/waiting to be sent/)).not.toBeInTheDocument());
  expect(bodies(fetch)[0].narrative).toBe(TEXT);
});

it("a waiting narrative is deleted only after a second click", async () => {
  const id = await queueOne();
  renderWithQuery(<CaptureClient />, { auth: authAs(profile()) });
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(outbox.getState().entries).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Delete for good" }));
  await waitFor(() => expect(screen.queryByText(/Waiting in this/)).not.toBeInTheDocument());
  expect(await disk()).not.toContain(id);
});
