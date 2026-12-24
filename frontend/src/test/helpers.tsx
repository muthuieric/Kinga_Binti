import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { vi } from "vitest";
import type { NarrativeRecord } from "@/shared/types";

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

export function stubFetch(handler: (url: string, init?: RequestInit) => Response) {
  const mock = vi.fn(async (url: string, init?: RequestInit) => handler(url, init));
  vi.stubGlobal("fetch", mock);
  return mock;
}

export const narrative = (over: Partial<NarrativeRecord> = {}): NarrativeRecord => ({
  narrative_id: "abcdef12-0000",
  narrative: "Mfano wa simulizi",
  language: "Swahili",
  label: "FGM",
  sub_county: "Narok North",
  age_band: "26–35",
  gender: "Female",
  source_org: "Tareto Africa Trust",
  consent_given: true,
  date_collected: "2026-10-24T10:00:00",
  prediction_label: "FGM",
  prediction_score: 0.84,
  discourse_stance: "Descriptive",
  detected_markers: [],
  cultural_context_notes: "",
  origin: "field",
  is_synthetic: false,
  ...over,
});

export function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}
