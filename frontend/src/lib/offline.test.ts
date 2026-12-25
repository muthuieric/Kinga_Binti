import { readdirSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { keepPages } from "./offline";
import { isPublic, WORK_PAGES } from "./pages";

it("knows every page of the app", () => {
  const files = readdirSync("src/app", { recursive: true }).map(String);
  const paths = files.filter((f) => /(^|\/)page\.tsx$/.test(f)).map((f) => `/${f.slice(0, -9)}`);
  expect(paths.filter((p) => !isPublic(p)).sort()).toEqual([...WORK_PAGES].sort());
});

it("asks the service worker for the pages of the role only", async () => {
  const postMessage = vi.fn();
  vi.stubGlobal("navigator", {
    serviceWorker: { ready: Promise.resolve({ active: { postMessage } }) },
  });
  await keepPages("field_worker");
  const { type, pages } = postMessage.mock.calls[0]![0];
  expect(type).toBe("KEEP_PAGES");
  expect(pages).toContain("/capture");
  expect(pages).not.toContain("/admin/users");
  vi.unstubAllGlobals();
});
