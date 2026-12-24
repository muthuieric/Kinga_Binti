import { expect, it, vi } from "vitest";
import { jsonResponse, stubFetch } from "@/test/helpers";
import { createApi } from "./api";
import { languageCode, pseudonym, toCategory } from "./domain";
import { createRequest } from "./http";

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
