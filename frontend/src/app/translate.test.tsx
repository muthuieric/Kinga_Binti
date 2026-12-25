import { fireEvent, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { jsonResponse, renderWithQuery, stubFetch } from "@/test/helpers";
import TranslateClient from "./translate/client";

const MESSAGE = "Stop child marriage";
const WARNING = "Draft: a Maa speaker must check this";

/** The server's answer to a translation into any language. */
function translateWith(job: object) {
  stubFetch((url) => jsonResponse(url.endsWith("/translate") ? { id: "j1" } : job));
  renderWithQuery(<TranslateClient />);
  fireEvent.change(screen.getByLabelText(/^Message in/), { target: { value: MESSAGE } });
  fireEvent.click(screen.getByRole("button", { name: "Translate" }));
}

it("labels every Maa draft as unchecked, also when it is copied", async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  translateWith({ status: "completed", result: { translated_text: "Rasimu ya Maa" } });
  expect(await screen.findByText("Rasimu ya Maa")).toBeInTheDocument();
  expect(screen.getByRole("note")).toHaveTextContent(WARNING);
  expect(screen.getByText(/not a translation of the message/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Copy" }));
  expect(await screen.findByText("Copied")).toBeInTheDocument();
  expect(writeText).toHaveBeenCalledWith(`[${WARNING}]\nRasimu ya Maa`);

  // The draft belongs to the message that it was made from.
  fireEvent.change(screen.getByLabelText(/^Message in/), { target: { value: "Other" } });
  expect(screen.queryByText("Rasimu ya Maa")).not.toBeInTheDocument();
});

it.each([
  [{ status: "failed", error_message: "Translation failed. Please try again." }, /Please try/],
  [{ status: "completed", result: { translated_text: "" } }, /sent no text/],
])("shows a failure as a failure, never as a draft", async (job, message) => {
  translateWith(job);
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  expect(screen.getByRole("alert")).toHaveTextContent("No translation was made.");
  expect(screen.queryByRole("button", { name: "Copy" })).not.toBeInTheDocument();
  expect(document.body).not.toHaveTextContent("enkiyieu");
});

it.each([
  ["Kiswahili → English", /anayemkeketa msichana/],
  ["English → Kiswahili", /anayepiga msichana/],
])("warns of the known mistake about cutting: %s", async (pair, warning) => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  stubFetch((url) =>
    jsonResponse(
      url.endsWith("/translate")
        ? { id: "j1" }
        : { status: "completed", result: { translated_text: "The draft" } },
    ),
  );
  renderWithQuery(<TranslateClient />);
  // Maa drafts have a warning of their own.
  expect(screen.queryByText(warning)).not.toBeInTheDocument();
  // Before anything is translated, and still there next to the draft.
  fireEvent.click(screen.getByRole("button", { name: pair }));
  expect(screen.getByText(warning)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/^Message in/), { target: { value: "Habari" } });
  fireEvent.click(screen.getByRole("button", { name: "Translate" }));
  expect(await screen.findByText("The draft")).toBeInTheDocument();
  expect(screen.getByText(warning)).toBeInTheDocument();
  // And it goes along when the draft is copied.
  fireEvent.click(screen.getByRole("button", { name: "Copy" }));
  expect(await screen.findByText("Copied")).toBeInTheDocument();
  expect(writeText).toHaveBeenCalledWith(
    expect.stringMatching(new RegExp(`^\\[Draft made.*${warning.source}.*\\]\\nThe draft$`)),
  );
});
