import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { jsonResponse, stubFetch } from "@/test/helpers";
import { createApi } from "./api";
import { languageCode, pseudonym, toCategory } from "./domain";
import { explain, localize, NOT_SAVED } from "./errors";
import { isDay, typedDay } from "./filters";
import { translate, type Key } from "./i18n";
import { palette, TEXT_ON } from "./palette";
import { fileForm } from "./multipart";
import { temporaryPassword } from "./password";
import { createRequest, insecureAddress, isUnreachable } from "./http";

const api = createApi(createRequest({ baseUrl: "http://api" }));

it("builds narrative queries from non-empty filters only", async () => {
  const fetch = stubFetch(() => jsonResponse([]));
  await api.narratives({ language: "", sub_county: "Narok North", search: "a&b" });
  expect(fetch.mock.calls[0]![0]).toBe(
    "http://api/api/narratives?sub_county=Narok%20North&search=a%26b",
  );
});

it.each([
  [{ detail: "Consent is mandatory" }, "Consent is mandatory"],
  [{ detail: [{ loc: ["body", "narrative"], msg: "too short" }] }, "narrative: too short"],
  [{ oops: 1 }, '{"oops":1}'],
])("reports backend error %j", async (body, message) => {
  stubFetch(() => jsonResponse(body, 422));
  await expect(api.stats()).rejects.toThrow(message);
});

it("falls back to the HTTP status when the error body is not JSON", async () => {
  stubFetch(() => new Response("<html>", { status: 502 }));
  await expect(api.stats()).rejects.toThrow("HTTP 502");
});

it("lets the browser set the content type for form uploads", async () => {
  const fetch = stubFetch(() => jsonResponse({}));
  await createRequest({ baseUrl: "" })("/x", { method: "POST", body: new FormData() });
  expect(fetch.mock.calls[0]![1]!.headers).toEqual({});
});

it("times out and maps network errors when configured (mobile)", async () => {
  const request = createRequest({
    baseUrl: "",
    defaultTimeoutMs: 5,
    timeoutMessage: "slow",
    networkErrorMessage: "unreachable",
  });
  vi.stubGlobal("fetch", (_: string, init: RequestInit) => {
    return new Promise((_resolve, reject) =>
      init.signal!.addEventListener("abort", () =>
        reject(new DOMException("aborted", "AbortError")),
      ),
    );
  });
  await expect(request("/x")).rejects.toThrow("slow");
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
  await expect(request("/x")).rejects.toThrow("unreachable");
});

it("unwraps the consent ledger", async () => {
  stubFetch(() => jsonResponse({ audit_ledger: [{ narrative_id: "1" }] }));
  expect(await api.ethicsLedger()).toHaveLength(1);
  stubFetch(() => jsonResponse({}));
  expect(await api.ethicsLedger()).toEqual([]);
});

it("maps backend labels and ids", () => {
  expect(["FGM", "Child marriage", "Other", "None", undefined].map(toCategory)).toEqual([
    "fgm",
    "child_marriage",
    "other",
    "none",
    "none",
  ]);
  expect(["English", "Swahili", "Maa", "Kikuyu"].map(languageCode)).toEqual([
    "en",
    "sw",
    "maa",
    "Kikuyu",
  ]);
  expect(pseudonym("abcdef12-3456")).toBe("KB-NAR-ABCDEF12");
});

function session(refresh: () => Promise<boolean>) {
  let token = "old";
  const onSignedOut = vi.fn();
  const auth = {
    headers: () => ({ Authorization: `Bearer ${token}` }),
    refresh: vi.fn(async () => {
      const ok = await refresh();
      if (ok) token = "new";
      return ok;
    }),
    onSignedOut,
  };
  return { auth, onSignedOut, api: createApi(createRequest({ baseUrl: "", auth })) };
}
const sentToken = (init?: RequestInit) =>
  (init!.headers as Record<string, string>)["Authorization"];
const expired = () => jsonResponse({ detail: "Please log in." }, 401);

it("renews an expired login once for all waiting requests, then repeats them", async () => {
  const fetch = stubFetch((_, init) =>
    sentToken(init) === "Bearer new" ? jsonResponse([]) : expired(),
  );
  const { api, auth, onSignedOut } = session(async () => true);
  await Promise.all([api.narratives(), api.stats(), api.users()]);
  expect(auth.refresh).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledTimes(6);
  expect(onSignedOut).not.toHaveBeenCalled();
});

it.each([
  ["the refresh is refused", false, 1],
  ["the new token is refused too", true, 2],
])("ends the login when %s", async (_, refreshed, requests) => {
  const fetch = stubFetch(expired);
  const { api, onSignedOut } = session(async () => refreshed);
  await expect(api.stats()).rejects.toMatchObject({ status: 401 });
  expect(fetch).toHaveBeenCalledTimes(requests);
  expect(onSignedOut).toHaveBeenCalledTimes(1);
});

it("keeps the login when the refresh fails for another reason", async () => {
  stubFetch(expired);
  const { api, onSignedOut } = session(() => Promise.reject(new TypeError("Failed to fetch")));
  await expect(api.stats()).rejects.toThrow("Failed to fetch");
  expect(onSignedOut).not.toHaveBeenCalled();
});

it("does not refresh for a wrong password or a forbidden action", async () => {
  const { api, auth, onSignedOut } = session(async () => true);
  stubFetch(() => jsonResponse({ detail: "The email or password is wrong." }, 401));
  await expect(api.login("a", "b")).rejects.toThrow("wrong");
  stubFetch(() => jsonResponse({ detail: "Your role does not allow this." }, 403));
  await expect(api.users()).rejects.toThrow("Your role does not allow this.");
  stubFetch(() => new Response("<html>", { status: 403 }));
  await expect(api.users()).rejects.toThrow("You are not allowed to do this.");
  expect(auth.refresh).not.toHaveBeenCalled();
  expect(onSignedOut).not.toHaveBeenCalled();
});

it.each([
  ["https://api.example.org", false, true],
  ["https://api.example.org", true, true],
  ["http://192.168.1.5:8000", false, false],
  ["http://192.168.1.5:8000", true, true],
  ["http://10.0.2.2:8000", true, true],
  ["http://localhost:8000", true, true],
  ["http://api.example.org", true, false],
  ["http://192.168.1.5.evil.example", true, false],
])("address %s, development %s, allowed %s", (url, dev, allowed) => {
  expect(insecureAddress(url, dev) === "").toBe(allowed);
});

const job = (over: object) => jsonResponse({ id: "j1", attempts: 1, result: null, ...over });

async function translateWith(replies: (() => Response)[]) {
  vi.useFakeTimers();
  try {
    const fetch = stubFetch((url) => {
      if (url.endsWith("/api/jobs/translate")) return jsonResponse({ id: "j1" }, 202);
      return (replies.length > 1 ? replies.shift()! : replies[0]!)();
    });
    const outcome = api.translate("Hello").then(
      (r) => r.translated_text,
      (e: Error) => e.message,
    );
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    return { outcome: await outcome, fetch };
  } finally {
    vi.useRealTimers();
  }
}

it("waits for a job, through short connection problems", async () => {
  const { outcome, fetch } = await translateWith([
    () => job({ status: "queued", attempts: 0 }),
    () => {
      throw new TypeError("Failed to fetch");
    },
    () => jsonResponse({ detail: "restarting" }, 502),
    () => job({ status: "running" }),
    () => job({ status: "completed", result: { translated_text: "Supa" } }),
  ]);
  expect(outcome).toBe("Supa");
  expect(fetch).toHaveBeenCalledTimes(6);
  expect(fetch.mock.calls[5]![0]).toBe("http://api/api/jobs/j1");
});

it.each([
  [() => job({ status: "failed", error_message: "Not on this server." }), "Not on this server."],
  [() => jsonResponse({ detail: "This job does not exist" }, 404), "This job does not exist"],
  [() => job({ status: "queued", attempts: 0 }), "its worker is not running"],
  [() => job({ status: "running" }), "taking too long"],
])("says why a job gave no result (%#)", async (reply, message) => {
  expect((await translateWith([reply])).outcome).toContain(message);
});

it.each([
  ["a browser", new TypeError("Failed to fetch")],
  ["the phone app", new Error("fetch failed: Unable to resolve host")],
])("knows a failed connection in %s, so that the story is kept", async (_, failure) => {
  vi.stubGlobal("fetch", () => Promise.reject(failure));
  const error = await createRequest({ baseUrl: "http://x" })("/api/y").catch((e: unknown) => e);
  expect(isUnreachable(error)).toBe(true);
  expect((error as Error).message).toBe(failure.message);
});

it("knows a timeout whatever the error is called", async () => {
  vi.stubGlobal(
    "fetch",
    (_: string, { signal }: RequestInit) =>
      new Promise((_resolve, reject) =>
        signal!.addEventListener("abort", () => reject(new Error("fetch failed: aborted"))),
      ),
  );
  const request = createRequest({ baseUrl: "", defaultTimeoutMs: 10, timeoutMessage: "Too slow" });
  const error = await request("/x").catch((e: unknown) => e);
  expect(isUnreachable(error)).toBe(true);
  expect((error as Error).message).toBe("Too slow");
});

it("builds a file upload that servers can read", async () => {
  const bytes = new Uint8Array([0, 255, 13, 10, 45, 45]);
  const { body, contentType } = fileForm(
    { field: "audio", name: "recording.m4a", type: "audio/mp4", bytes },
    { language: "swahili" },
    "kb-1234",
  );
  expect(contentType).toBe("multipart/form-data; boundary=kb-1234");
  expect(Buffer.from(body).toString("latin1")).toBe(
    [
      "--kb-1234",
      'Content-Disposition: form-data; name="language"',
      "",
      "swahili",
      "--kb-1234",
      'Content-Disposition: form-data; name="audio"; filename="recording.m4a"',
      "Content-Type: audio/mp4",
      "",
      Buffer.from(bytes).toString("latin1"),
      "--kb-1234--",
      "",
    ].join("\r\n"),
  );
});

/** Contrast of two colours as in WCAG 2. */
function contrast(a: string, b: string): number {
  const light = (hex: string) =>
    [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
}

it("all texts are easy to read, and warnings can be seen", () => {
  for (const [text, on] of TEXT_ON)
    expect(contrast(palette[text], palette[on]), `${text} on ${on}`).toBeGreaterThanOrEqual(4.5);
  for (const on of ["background", "card", "muted"] as const)
    expect(contrast(palette.warning, palette[on]), `warning on ${on}`).toBeGreaterThanOrEqual(3);
});

it("the web app has the same colours as the mobile app", () => {
  const css = readFileSync("src/styles.css", "utf8");
  for (const [name, value] of Object.entries(palette)) {
    const variable = name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    expect(css.toLowerCase()).toContain(`--${variable}: ${value.toLowerCase()};`);
  }
});

it("says known problems in the user's language and shows others as they are", () => {
  const t = (key: Key) => translate("sw", key);
  const wrong = "The email or password is wrong.";
  expect(explain(t, new Error(wrong))).toBe(t("errLogin"));
  expect(localize(t, `${NOT_SAVED} ${wrong}`)).toBe(`${t("errNotSaved")} ${t("errLogin")}`);
  expect(localize(t, "Translation disabled via TRANSLATOR_ENABLED=false.")).toBe(t("errNoAI"));
  expect(explain(t, new Error("db down"))).toBe("db down");
  expect(explain(t, "?", "fallback")).toBe("fallback");
});

it("reads typed days, and only accepts real ones", () => {
  expect(["2026", "202612", "20261231", "2026-12-", "31/12"].map(typedDay)).toEqual([
    "2026",
    "2026-12",
    "2026-12-31",
    "2026-12",
    "3112",
  ]);
  expect(["2026-12-31", "2026-02-30", "2026-13-01", "2026-12", ""].map(isDay)).toEqual([
    true,
    false,
    false,
    false,
    false,
  ]);
});

it("makes temporary passwords from the bytes that favour no letter", () => {
  expect(temporaryPassword((n) => new Uint8Array(n).fill(0).fill(255, 0, 10))).toBe("a".repeat(16));
  const random = () => crypto.getRandomValues(new Uint8Array(64));
  expect(temporaryPassword(random)).toMatch(/^[a-hjkmnp-z2-9]{16}$/);
});
