import { createApi } from "@/shared/api";
import { TIMEOUT, UNREACHABLE } from "@/shared/errors";
import { HttpError, createRequest } from "@/shared/http";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace NodeJS {
    interface ProcessEnv {
      NEXT_PUBLIC_API_URL?: string;
    }
  }
}

/**
 * In production the API is on the same address as the pages (see Caddyfile). In development it is
 * on port 8000 of the same host, so that its cookies also reach the pages.
 */
function apiBase(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
  if (configured) return configured;
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return "";
  return `http://${window.location.hostname}:8000`;
}

let onSignedOut = () => {};
/** Called when the login has ended. */
export const setSignedOutHandler = (handler: () => void) => {
  onSignedOut = handler;
};

async function refresh(): Promise<boolean> {
  try {
    await sessionApi.refresh();
    return true;
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) return false;
    throw e;
  }
}

// The login is in HttpOnly cookies, which scripts on the page cannot read.
const connection = {
  baseUrl: apiBase(),
  credentials: "include" as const,
  defaultTimeoutMs: 30_000,
  timeoutMessage: TIMEOUT,
  networkErrorMessage: UNREACHABLE,
};
const sessionApi = createApi(createRequest(connection), { cookies: true });
const request = createRequest({
  ...connection,
  auth: {
    // One tab at a time: a refresh token works once, and all tabs share the cookie.
    refresh: async () =>
      typeof navigator !== "undefined" && navigator.locks
        ? await navigator.locks.request("kb-refresh", refresh)
        : refresh(),
    onSignedOut: () => onSignedOut(),
  },
});

const shared = createApi(request, { cookies: true });
export const api = {
  ...shared,
  transcribeAudio: (blob: Blob, language = "english") => {
    const form = new FormData();
    form.append("audio", blob, "recording.webm");
    form.append("language", language);
    return shared.transcribe({ method: "POST", body: form });
  },
};
