import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LangSwitch, MaaNotice } from "@/components/site-header";
import { I18nProvider, T, optionLabel, translate, type Key } from "@/lib/i18n";
import { en } from "@/shared/messages/en";
import { maa } from "@/shared/messages/maa";
import { sw } from "@/shared/messages/sw";
import { BACKEND_LABEL, GENDERS } from "@/shared/domain";

const KEYS = Object.keys(en) as Key[];
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

let saved: Map<string, string>;
beforeEach(() => {
  saved = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("has every text in Kiswahili, with the same placeholders", () => {
  expect(Object.keys(sw).sort()).toEqual([...KEYS].sort());
  for (const key of KEYS) {
    expect(sw[key].trim(), key).not.toBe("");
    expect(placeholders(sw[key]), key).toEqual(placeholders(en[key]));
  }
});

it("never shows an unchecked Maa text about consent, withdrawal or deleting", () => {
  const sensitive = KEYS.filter((key) => /consent|withdr|delet/i.test(`${key} ${en[key]}`));
  expect(sensitive).toEqual(
    expect.arrayContaining(["scriptWithdrawText", "consentYes", "withdrawConfirm", "delete"]),
  );
  for (const key of sensitive) {
    expect(maa[key], key).toBeUndefined();
    expect(translate("maa", key)).toBe(sw[key]);
  }
});

it("fills in placeholders", () => {
  expect(translate("en", "newPassword", { n: 12 })).toBe("New password (at least 12 characters)");
});

it("translates form values for display only", () => {
  const t = (key: Key) => translate("sw", key);
  for (const value of [...GENDERS, "Under 18", BACKEND_LABEL.fgm, BACKEND_LABEL.child_marriage])
    expect(optionLabel(t, value), value).not.toBe(value);
  expect(optionLabel(t, "18–25")).toBe("18–25");
  expect(optionLabel(t, "Tareto Africa Trust")).toBe("Tareto Africa Trust");
});

const app = (
  <I18nProvider>
    <LangSwitch />
    <MaaNotice />
    <p data-testid="text">
      <T k="login" />
    </p>
  </I18nProvider>
);

it("switches the language, marks Maa as unchecked and remembers the choice", () => {
  render(app);
  expect(screen.getByTestId("text")).toHaveTextContent(en.login);
  expect(screen.queryByRole("note")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: /maa/i }));
  expect(screen.getByTestId("text")).toHaveTextContent(sw.login);
  expect(screen.getByRole("note")).toHaveTextContent(sw.maaNotice);
  expect(document.documentElement.lang).toBe("mas");

  cleanup();
  render(app);
  expect(screen.getByRole("note")).toBeInTheDocument();
});

it("works where the browser blocks storage", () => {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  });
  render(app);
  fireEvent.click(screen.getByRole("button", { name: /maa/i }));
  expect(screen.getByRole("note")).toBeInTheDocument();
});
