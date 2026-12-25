/** Turns a failed backend response into a readable message (FastAPI `detail` aware). */
export async function readErrorDetail(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (typeof body?.detail === "string") return body.detail;
    if (Array.isArray(body?.detail)) {
      // Pydantic validation errors: [{ loc, msg, ... }]
      return body.detail
        .map(
          (d: { loc?: unknown[]; msg?: string }) =>
            `${d.loc?.[d.loc.length - 1] ?? "field"}: ${d.msg}`,
        )
        .join("; ");
    }
    return JSON.stringify(body);
  } catch {
    if (res.status === 403) return "You are not allowed to do this.";
    return `HTTP ${res.status}`;
  }
}

export function errorMessage(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

/** The backend answered with an error status. */
export class HttpError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** No answer: offline, unreachable or too slow. The server may still have received the request. */
export class NetworkError extends Error {}

/** The server was not reached, also when a proxy in front of it answered instead. */
export const isUnreachable = (e: unknown) =>
  e instanceof NetworkError || (e instanceof HttpError && [502, 503, 504].includes(e.status));

export type RequestFn = <T>(path: string, init?: RequestInit, timeoutMs?: number) => Promise<T>;

/** Lets a request recover once from an expired login. */
export interface RequestAuth {
  /** Headers for apps that keep their own tokens; the web app relies on cookies. */
  headers?: () => Record<string, string>;
  /** Gets a new access token. False if the login has ended; throws if that is unknown. */
  refresh: () => Promise<boolean>;
  /** The login has ended: show the login page. */
  onSignedOut: () => void;
}

// These answer 401 themselves, so a new access token would not help.
const NO_REFRESH = ["/api/auth/login", "/api/auth/refresh", "/api/auth/logout"];

interface RequestOptions {
  baseUrl: string;
  /** Leave out to never time out; per-call timeouts are then ignored too. */
  defaultTimeoutMs?: number;
  timeoutMessage?: string;
  /** Replaces the platform's generic "failed to fetch" text. */
  networkErrorMessage?: string;
  credentials?: RequestCredentials;
  auth?: RequestAuth;
}

export function createRequest({
  baseUrl,
  defaultTimeoutMs,
  timeoutMessage = "Request timed out.",
  networkErrorMessage,
  credentials,
  auth,
}: RequestOptions): RequestFn {
  let refreshing: Promise<boolean> | undefined;
  // Requests that fail together share one refresh, because each refresh token works only once.
  const refresh = () =>
    (refreshing ??= auth!.refresh().finally(() => {
      refreshing = undefined;
    }));

  const send = async <T>(path: string, init: RequestInit = {}, timeoutMs = defaultTimeoutMs) => {
    const controller = defaultTimeoutMs === undefined ? undefined : new AbortController();
    const timer = controller && setTimeout(() => controller.abort(), timeoutMs);
    // FormData must set its own multipart boundary.
    const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
    const headers = {
      ...(isForm ? {} : { "Content-Type": "application/json" }),
      ...auth?.headers?.(),
      ...(init.headers as Record<string, string> | undefined),
    };
    try {
      const res = await fetch(`${baseUrl}${path}`, {
        ...init,
        ...(controller ? { signal: controller.signal } : {}),
        ...(credentials ? { credentials } : {}),
        headers,
      });
      if (!res.ok) throw new HttpError(await readErrorDetail(res), res.status);
      if (res.status === 204) return undefined as T;
      const isCsv = res.headers.get("content-type")?.startsWith("text/csv");
      return (isCsv ? await res.text() : await res.json()) as T;
    } catch (e) {
      // An answer that is not JSON is still an answer.
      if (e instanceof HttpError || e instanceof SyntaxError) throw e;
      if (controller?.signal.aborted) throw new NetworkError(timeoutMessage);
      // Browsers throw a TypeError for a failed connection, Expo an error class of its own.
      throw new NetworkError(networkErrorMessage ?? errorMessage(e, "The server was not reached."));
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  if (!auth) return send;
  return async <T>(path: string, init?: RequestInit, timeoutMs?: number) => {
    const expired = (e: unknown) =>
      e instanceof HttpError && e.status === 401 && !NO_REFRESH.includes(path);
    const usedHeaders = auth.headers?.()["Authorization"];
    try {
      return await send<T>(path, init, timeoutMs);
    } catch (e) {
      if (!expired(e)) throw e;
      // Another request may have renewed the token while this one was on its way.
      const renewed = usedHeaders !== auth.headers?.()["Authorization"] || (await refresh());
      if (renewed) {
        try {
          return await send<T>(path, init, timeoutMs);
        } catch (again) {
          if (!expired(again)) throw again;
        }
      }
      auth.onSignedOut();
      throw new HttpError("Your login has ended. Please log in again.", 401);
    }
  };
}

const LOCAL_HOST =
  /^http:\/\/(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[\w-]+\.local)(:\d+)?(\/|$)/;

/** Why the app must not send logins and narratives to this address, or "" if it may. */
export function insecureAddress(baseUrl: string, isDevelopment: boolean): string {
  if (baseUrl.startsWith("https://")) return "";
  if (!isDevelopment) return "This app only works with a secure (https://) server address.";
  return LOCAL_HOST.test(baseUrl)
    ? ""
    : "http:// is only allowed for servers on the local network.";
}
