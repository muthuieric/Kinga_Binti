import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { AuthContext, type Auth } from "@/lib/auth";
import type { NarrativeRecord, Role, UserProfile } from "@/shared/types";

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
  consent_status: "granted" as const,
  date_collected: "2026-10-24T10:00:00",
  prediction_label: "FGM",
  prediction_score: 0.84,
  discourse_stance: "Descriptive",
  detected_markers: [],
  cultural_context_notes: "",
  review_status: "waiting",
  review_label: null,
  review_stance: null,
  origin: "field",
  is_synthetic: false,
  ...over,
});

export const profile = (over: Partial<UserProfile> = {}): UserProfile => ({
  id: "u1",
  email: "me@example.org",
  full_name: "Me",
  role: "admin",
  is_active: true,
  must_change_password: false,
  created_at: "2026-12-01T10:00:00Z",
  last_login_at: null,
  org_id: "o1",
  org_name: "Default organization",
  org_slug: "default",
  ...over,
});

export const authAs = (user: Auth["user"], over: Partial<Auth> = {}): Auth => ({
  user,
  error: "",
  offline: false,
  retry: vi.fn(),
  login: vi.fn(async () => {}),
  logout: vi.fn(async () => {}),
  changePassword: vi.fn(async () => {}),
  ...over,
});

export function renderWithQuery(
  ui: React.ReactNode,
  { role = "admin", auth = authAs(profile({ role })) }: { role?: Role; auth?: Auth } = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>{ui}</AuthContext.Provider>
    </QueryClientProvider>,
  );
}

// --- The steps of a recording ---

export const TEXT = "Wazee wanasema ukeketaji";
export const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
export const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** Waits first: the page has to find out whether there is a draft. */
export const giveConsent = async () =>
  fireEvent.click(await screen.findByRole("button", { name: "Yes, they agree" }));
export const save = () => click("Save story");

/** Answers everything. The text has spaces around it, which must not be sent. */
export async function fillIn() {
  await giveConsent();
  click("Kiswahili");
  choose("Story", `  ${TEXT}\n`);
  click("Next");
  choose("Age band", "26–35");
  choose("Gender", "Female");
  choose("Sub-county", "Narok North");
  choose("Source organisation", "Tareto Africa Trust");
  choose("What is this story about?", "Not sure");
}
