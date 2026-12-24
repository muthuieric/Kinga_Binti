import { configure } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// The default of one second is too short when the computer is busy, e.g. on a small CI server.
configure({ asyncUtilTimeout: 8_000 });
