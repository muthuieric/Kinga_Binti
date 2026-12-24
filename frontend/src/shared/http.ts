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

export type RequestFn = <T>(path: string, init?: RequestInit, timeoutMs?: number) => Promise<T>;

interface RequestOptions {
  baseUrl: string;
  /** Leave out to never time out; per-call timeouts are then ignored too. */
  defaultTimeoutMs?: number;
  timeoutMessage?: string;
  /** Replaces the platform's generic "failed to fetch" text. */
  networkErrorMessage?: string;
}

export function createRequest({
  baseUrl,
  defaultTimeoutMs,
  timeoutMessage = "Request timed out.",
  networkErrorMessage,
}: RequestOptions): RequestFn {
  return async <T>(path: string, init: RequestInit = {}, timeoutMs = defaultTimeoutMs) => {
    const controller = defaultTimeoutMs === undefined ? undefined : new AbortController();
    const timer = controller && setTimeout(() => controller.abort(), timeoutMs);
    // FormData must set its own multipart boundary.
    const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
    try {
      const res = await fetch(`${baseUrl}${path}`, {
        ...init,
        ...(controller ? { signal: controller.signal } : {}),
        headers: {
          ...(isForm ? {} : { "Content-Type": "application/json" }),
          ...(init.headers as Record<string, string> | undefined),
        },
      });
      if (!res.ok) throw new HttpError(await readErrorDetail(res), res.status);
      return (await res.json()) as T;
    } catch (e) {
      if (controller && (e as Error | undefined)?.name === "AbortError") {
        throw new Error(timeoutMessage);
      }
      if (networkErrorMessage && e instanceof TypeError) throw new Error(networkErrorMessage);
      throw e;
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
}
