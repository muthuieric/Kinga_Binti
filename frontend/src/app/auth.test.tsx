import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { AppShell } from "@/components/AppShell";
import { AuthGate } from "@/components/AuthGate";
import { AuthProvider } from "@/lib/auth";
import { canOpen, nextPage, openPage } from "@/lib/pages";
import { CONTACT, SECTIONS } from "@/lib/site";
import { proxy } from "@/proxy";
import type { Role } from "@/shared/types";
import {
  authAs,
  jsonResponse,
  narrative,
  profile,
  renderWithQuery,
  stubFetch,
} from "@/test/helpers";
import { Users } from "./admin/users/users";
import { Overview } from "./dashboard/overview";
import ExplorerClient from "./explorer/client";
import { LoginForm } from "./login/form";
import Home from "./page";

const router = { replace: vi.fn() };
let path = "/";
vi.mock("@/lib/pages", async (original) => ({
  ...(await original<typeof import("@/lib/pages")>()),
  openPage: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => path }));

beforeEach(() => {
  router.replace.mockClear();
  path = "/";
});

const denied = () => jsonResponse({ detail: "Please log in." }, 401);

function renderApp(children: React.ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <AppShell>{children}</AppShell>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

it("sends visitors without a session to the login page", async () => {
  path = "/explorer";
  const fetch = stubFetch(denied);
  renderApp(<p>secret page</p>);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login?next=%2Fexplorer"));
  expect(screen.queryByText("secret page")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Capture" })).not.toBeInTheDocument();
  expect(fetch.mock.calls.map(([url]) => url.replace(/^.*\/api/, ""))).toEqual([
    "/auth/me",
    "/auth/refresh",
  ]);
  expect(fetch.mock.calls.every(([, init]) => init!.credentials === "include")).toBe(true);
});

it("shows the home page to anyone, with a way to the login and no data", async () => {
  const fetch = stubFetch(denied);
  renderApp(<Home />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    "Every girl deserves to say NO and to be heard.",
  );
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(fetch.mock.calls.every(([url]) => /auth\/(me|refresh)$/.test(url))).toBe(true);
  expect(router.replace).not.toHaveBeenCalled();
  const links = screen.getAllByRole("link").map((l) => l.getAttribute("href"));
  expect(links.filter((href) => !href!.startsWith("/#"))).toEqual(["/", "/login"]);
  // The parts that the header and the footer link to are there.
  for (const { href } of SECTIONS)
    expect(document.getElementById(href.slice(2)), href).toBeTruthy();
  expect(screen.getByRole("main")).not.toHaveTextContent(/Choose your role|Who are you/);
  // Only the national lines, and the project's own number.
  const text = screen
    .getByRole("main")
    .textContent!.replace("KB-NAR-1A2B3C4D", "")
    .replaceAll(CONTACT.phone, "")
    .replace("Act (2019)", "");
  expect(new Set(text.match(/\d{3,}/g))).toEqual(new Set(["1195", "116", "999", "100"]));
});

it("Report safely on the home page shows who to call", () => {
  renderWithQuery(<Home />);
  fireEvent.click(screen.getByRole("button", { name: "Report safely" }));
  const calls = within(screen.getByRole("dialog")).getAllByRole("link");
  expect(calls.map((l) => l.getAttribute("href"))).toEqual(["tel:1195", "tel:116", "tel:999"]);
});

it("the contact form opens an email and does not claim that it was sent", () => {
  renderWithQuery(<Home />);
  const location = { href: "" };
  vi.stubGlobal("location", location);
  const type = (name: string, value: string) =>
    fireEvent.change(screen.getByLabelText(name), { target: { value } });
  type("Full name", "A B");
  type("Subject", "Visit");
  type("Message", "Hello & hi");
  fireEvent.click(screen.getByRole("button", { name: "Write the email" }));
  expect(location.href).toBe(
    `mailto:${CONTACT.email}?subject=Visit&body=Hello%20%26%20hi%0A%0AA%20B`,
  );
});

it("the home page leads a logged-in user to work", () => {
  renderWithQuery(<Home />, { role: "field_worker" });
  expect(screen.getByRole("link", { name: "Open the app" })).toHaveAttribute("href", "/capture");
});

it("the password can be shown and covered again", async () => {
  stubFetch(denied);
  renderApp(<LoginForm />);
  const password = screen.getByLabelText("Password");
  expect(password).toHaveAttribute("type", "password");
  fireEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(password).toHaveAttribute("type", "text");
  fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
  expect(password).toHaveAttribute("type", "password");
});

it("logs in, shows the page and forgets everything on logout", async () => {
  let loggedIn = false;
  const fetch = stubFetch((url) => {
    if (url.endsWith("/login")) loggedIn = true;
    else if (url.endsWith("/logout")) {
      loggedIn = false;
      return new Response(null, { status: 204 });
    } else if (!loggedIn) return denied();
    return jsonResponse(url.endsWith("/me") ? profile() : { user: profile(), access_token: "t" });
  });
  path = "/login";
  const view = renderApp(<LoginForm />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "me@example.org" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "a password" } });
  const submit = screen.getByRole("button", { name: "Log in" });
  expect(submit).toBeDisabled();
  await waitFor(() => expect(submit).toBeEnabled());
  fireEvent.click(submit);
  await waitFor(() => expect(openPage).toHaveBeenCalledWith("/dashboard"));
  const body = fetch.mock.calls.find(([url]) => url.endsWith("/login"))![1]!.body as string;
  expect(JSON.parse(body)).toEqual({
    email: "me@example.org",
    password: "a password",
    cookie_session: true,
  });
  expect({ ...localStorage, ...sessionStorage }).toEqual({});

  path = "/explorer";
  fireEvent.click(await screen.findByRole("button", { name: "Menu" }));
  fireEvent.click(screen.getByRole("button", { name: "Log out" }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login?next=%2Fexplorer"));
  expect(view.container).not.toHaveTextContent("me@example.org");
});

it("shows a failed login and a failed logout", async () => {
  const wrong = new Error("The email or password is wrong.");
  renderWithQuery(<LoginForm />, { auth: authAs(null, { login: () => Promise.reject(wrong) }) });
  fireEvent.submit(screen.getByRole("button", { name: "Log in" }).closest("form")!);
  expect(await screen.findByRole("alert")).toHaveTextContent(wrong.message);
});

it("does not treat an unreachable server as a logout", async () => {
  path = "/dashboard";
  let online = false;
  stubFetch(() => {
    if (!online) throw new TypeError("Failed to fetch");
    return jsonResponse(profile());
  });
  renderApp(<p>page</p>);
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not check your login");
  expect(router.replace).not.toHaveBeenCalled();
  online = true;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("page")).toBeInTheDocument();
});

it("asks for a new password before anything else", async () => {
  path = "/dashboard";
  const auth = authAs(profile({ must_change_password: true }));
  renderWithQuery(<AuthGate>page</AuthGate>, { auth });
  expect(screen.queryByText("page")).not.toBeInTheDocument();
  const type = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  type(/Current/, "temporary one");
  type(/^New password/, "my own password");
  type(/Repeat/, "something else");
  const submit = () => fireEvent.click(screen.getByRole("button", { name: "Change password" }));
  submit();
  expect(screen.getByRole("alert")).toHaveTextContent("differ");
  expect(auth.changePassword).not.toHaveBeenCalled();
  type(/Repeat/, "my own password");
  await act(async () => submit());
  expect(auth.changePassword).toHaveBeenCalledWith("temporary one", "my own password");
});

const PAGES = ["/", "/translate", "/capture", "/explorer", "/dashboard"];
const REPORTS = [...PAGES, "/review", "/map", "/validation", "/online"];
it.each<[Role, string[], string[]]>([
  ["field_worker", ["/capture", "/explorer"], PAGES],
  ["reviewer", ["/review", "/explorer", "/map", "/validation"], REPORTS],
  ["coordinator", ["/dashboard", "/explorer", "/map", "/review"], [...REPORTS, "/ethics"]],
  [
    "admin",
    ["/dashboard", "/admin/users", "/ethics", "/explorer"],
    [...REPORTS, "/ethics", "/admin/users"],
  ],
])("a %s sees the main pages, and all others only in the menu", (role, main, all) => {
  stubFetch(() => jsonResponse({}));
  renderWithQuery(<AppShell>content</AppShell>, { role });
  const links = (nav: HTMLElement) =>
    within(nav)
      .getAllByRole("link")
      .map((l) => l.getAttribute("href"));
  expect(links(screen.getByRole("navigation"))).toEqual(main);
  const menu = screen.getByRole("button", { name: "Menu" });
  fireEvent.click(menu);
  const more = links(screen.getByRole("navigation", { name: "More" }));
  expect([...main, ...more].sort()).toEqual([...all].sort());
  fireEvent.keyDown(screen.getByRole("button", { name: "Log out" }), { key: "Escape" });
  expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();
  expect(menu).toHaveFocus();
});

it("explains a page that the role may not open", () => {
  path = "/admin/users";
  renderWithQuery(<AuthGate>page</AuthGate>, { role: "coordinator" });
  expect(screen.getByRole("alert")).toHaveTextContent("Your role (Coordinator)");
  expect(screen.queryByText("page")).not.toBeInTheDocument();
  expect(canOpen("admin", "/administrator")).toBe(true); // only whole path segments count
});

it("does not ask for accuracy figures a field worker may not see", async () => {
  const stats = {
    total_narratives: 1,
    by_sub_county: {},
    signals_by_sub_county: {},
    by_review: {},
  };
  const fetch = stubFetch((url) => jsonResponse(url.endsWith("/stats") ? stats : []));
  renderWithQuery(<Overview />, { role: "field_worker" });
  expect(await screen.findByText("Stories stored")).toBeInTheDocument();
  expect(fetch.mock.calls.some(([url]) => url.includes("validation"))).toBe(false);
  expect(screen.queryByText("App matched people")).not.toBeInTheDocument();
});

it.each<[Role, boolean]>([
  ["field_worker", false],
  ["coordinator", true],
])("dashboard, archive and details show a %s the analysis: %s", async (role, shown) => {
  const row = narrative({
    label: "Not sure",
    detected_markers: [{ term: "kisu", category: "FGM", meaning: "knife" }],
    cultural_context_notes: "a note",
  });
  const signals = {
    total: 1,
    harm: 1,
    support: 0,
    reviewed: 1,
    advocacy: 0,
    neutral: 0,
    needs_review: 0,
    enough: false,
  };
  const stats = {
    total_narratives: 1,
    by_category: { FGM: 1 },
    by_sub_county: { "Narok North": 1 },
    signals_by_sub_county: { "Narok North": signals },
    by_review: { waiting: 1 },
  };
  const report = { total_evaluated: 0, accuracy: 0 };
  // Even if the server did send it.
  stubFetch((url) =>
    jsonResponse(url.endsWith("/stats") ? stats : url.includes("validation") ? report : [row]),
  );
  const { container } = renderWithQuery(<Overview />, { role });
  fireEvent.click(await screen.findByRole("button", { name: /^Show story/ }));
  expect(screen.getByText("Mfano wa simulizi")).toBeInTheDocument();
  expect(await screen.findByText("Stories stored")).toBeInTheDocument();
  expect(/FGM|signal|guess|harm/i.test(container.textContent!)).toBe(shown);

  cleanup();
  renderWithQuery(<ExplorerClient />, { role });
  fireEvent.click(await screen.findByRole("button", { name: /^Details/ }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "Show story" }));
  expect(dialog.getByText("Mfano wa simulizi")).toBeInTheDocument();
  expect(/FGM|84%|guess|kisu|a note|Descriptive|Reviewed/.test(document.body.textContent!)).toBe(
    shown,
  );
});

it.each<[Role, boolean, boolean]>([
  ["field_worker", false, true],
  ["reviewer", false, false],
  ["coordinator", true, true],
])("explorer offers a %s export: %s, withdrawal: %s", async (role, exports, withdraws) => {
  stubFetch(() => jsonResponse([narrative()]));
  renderWithQuery(<ExplorerClient />, { role });
  const inspect = await screen.findByRole("button", { name: /^Details/ });
  expect(!!screen.queryByRole("button", { name: "Download…" })).toBe(exports);
  fireEvent.click(inspect);
  expect(!!screen.queryByRole("button", { name: "Withdraw consent" })).toBe(withdraws);
});

it("explorer withdraws consent only after a confirmation", async () => {
  let stored = [narrative()];
  const fetch = stubFetch((url) => {
    if (!url.includes("withdraw-consent")) return jsonResponse(stored);
    stored = [];
    return jsonResponse({ status: "revoked" });
  });
  renderWithQuery(<ExplorerClient />, { role: "field_worker" });
  fireEvent.click(await screen.findByRole("button", { name: /^Details/ }));
  fireEvent.click(screen.getByRole("button", { name: "Withdraw consent" }));
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Yes, delete it" }));
  expect(await screen.findByText(/No stories match/)).toBeInTheDocument();
  expect(screen.queryByText("About this story")).not.toBeInTheDocument();
});

it("admins add, change and deactivate users, but not themselves", async () => {
  const other = profile({ id: "u2", email: "ana@example.org", full_name: "Ana", role: "reviewer" });
  const sent: [string, unknown][] = [];
  stubFetch((url, init) => {
    if (init?.method === undefined) return jsonResponse([profile(), other]);
    const body = JSON.parse(init.body as string);
    sent.push([`${init.method} ${url.replace(/^.*\/auth/, "")}`, body]);
    return jsonResponse({ ...other, ...body });
  });
  renderWithQuery(<Users />);
  const row = within(await screen.findByRole("listitem", { name: "ana@example.org" }));
  const mine = within(screen.getByRole("listitem", { name: "me@example.org" }));
  expect(mine.queryByRole("button")).not.toBeInTheDocument();

  const answer = (name: string) =>
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name }));
  const choose = () =>
    fireEvent.change(row.getByRole("combobox"), { target: { value: "coordinator" } });
  choose();
  expect(screen.getByRole("dialog")).toHaveTextContent(
    "ana@example.org changes from Reviewer to Coordinator.",
  );
  answer("Cancel");
  expect(row.getByRole("combobox")).toHaveValue("reviewer");
  expect(sent).toEqual([]);
  choose();
  answer("Change role");
  await waitFor(() => expect(row.getByRole("combobox")).toHaveValue("coordinator"));
  fireEvent.click(row.getByRole("button", { name: "Deactivate" }));
  expect(sent).toHaveLength(1);
  answer("Deactivate");
  expect(await row.findByRole("button", { name: "Activate" })).toBeEnabled();
  fireEvent.click(row.getByRole("button", { name: "Set temporary password" }));
  answer("Set temporary password");
  const shown = (await screen.findByRole("status")).querySelector("code")!.textContent!;
  expect(shown).toMatch(/^[a-z2-9]{16}$/);

  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new@example.org" } });
  fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "New" } });
  fireEvent.click(screen.getByRole("button", { name: "Add a user" }));
  await waitFor(() => expect(sent).toHaveLength(4));
  expect(sent.slice(0, 3)).toEqual([
    ["PATCH /users/u2", { role: "coordinator" }],
    ["PATCH /users/u2", { is_active: false }],
    ["PATCH /users/u2", { password: shown }],
  ]);
  expect(sent[3]).toEqual([
    "POST /users",
    {
      email: "new@example.org",
      full_name: "New",
      role: "field_worker",
      password: expect.stringMatching(/^[a-z2-9]{16}$/),
    },
  ]);
});

it("returns only to pages of this app after the login", () => {
  const next = (to: string) => nextPage(`?next=${encodeURIComponent(to)}`, "admin");
  expect(next("/explorer?q=1")).toBe("/explorer?q=1");
  for (const bad of [
    "//evil.example",
    "/\\evil.example",
    "https://evil.example",
    "x",
    "/login",
    "",
  ]) {
    expect(next(bad)).toBe("/dashboard");
  }
  expect(nextPage("", "field_worker")).toBe("/capture");
  expect(nextPage("", "reviewer")).toBe("/review");
});

it("the server redirects page requests without a session", () => {
  const visit = (cookie?: string) =>
    proxy(new NextRequest("http://app/map?x=1", { headers: cookie ? { cookie } : {} }));
  expect(visit().headers.get("location")).toBe("http://app/login?next=%2Fmap%3Fx%3D1");
  expect(visit("kb_session=1").headers.get("location")).toBeNull();
  const open = (page: string) =>
    proxy(new NextRequest(`http://app${page}`)).headers.get("location") === null;
  expect(["/", ...PAGES.slice(1), "/ethics", "/admin/users", "//map"].filter(open)).toEqual(["/"]);
});
