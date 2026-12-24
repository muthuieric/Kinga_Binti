import { createApi } from "@/shared/api";
import { createRequest } from "@/shared/http";
import type { TranscribeResponse } from "@/shared/types";

export const API_BASE =
  process.env["NEXT_PUBLIC_API_URL"]?.replace(/\/$/, "") || "http://localhost:8000";

const request = createRequest({ baseUrl: API_BASE });

export const api = {
  ...createApi(request),
  exportUrl: (format: "json" | "csv") => `${API_BASE}/api/export?format=${format}`,
  transcribeAudio: (blob: Blob, language = "english") => {
    const form = new FormData();
    form.append("audio", blob, "recording.webm");
    form.append("language", language);
    return request<TranscribeResponse>("/api/transcribe", { method: "POST", body: form });
  },
};
