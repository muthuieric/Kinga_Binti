import { errorMessage } from "./http";
import type { Key, Translate } from "./i18n";

export const TIMEOUT = "The server did not answer in time.";
export const UNREACHABLE = "The server cannot be reached.";
/** Followed by the reason. */
export const NOT_SAVED =
  "Not sent, and not saved on this device either. Keep this page open and try again.";

/** What the server and the apps say in English, and how to say it in the user's language. */
const KNOWN: Record<string, Key> = {
  [TIMEOUT]: "errTimeout",
  [UNREACHABLE]: "errUnreachable",
  "Stored narratives could not be read or saved. Please try again later.": "errStorage",
  "The email or password is wrong.": "errLogin",
  "Please log in.": "errLoginEnded",
  "Please log in again.": "errLoginEnded",
  "Your login has ended. Please log in again.": "errLoginEnded",
  "Too many failed logins. Please try again later.": "errTooMany",
  "The current password is wrong.": "errPassword",
  "The new password must be different.": "errSamePassword",
  "This password is too easy to guess. Use a few words that do not belong together.":
    "errEasyPassword",
  "This email is already in use.": "errEmailUsed",
  "Your role does not allow this.": "errRole",
  "You are not allowed to do this.": "errRole",
  "Someone else has already reviewed this story.": "errReviewed",
  "You and a colleague answered differently, so someone else has to decide.":
    "reviewColleagueDiffers",
  "This story no longer exists.": "errStoryGone",
  "No stored narrative has this ID.": "errStoryGone",
  "Stories from anyone under 18 cannot be saved until the partner organisation has confirmed its rules.":
    "errUnder18",
  "Consent for this narrative was withdrawn, so it cannot be stored again.": "errWithdrawn",
  "Translation failed. Please try again.": "errTranslate",
  "Transcription failed. Please try again.": "errTranscribe",
  "The app cannot turn spoken Maa into text yet. Please type the story.": "maaTypeStory",
  "This is not available on this server.": "errNoAI",
  "This could not be done.": "errUnknown",
  "This could not be done. Please try again.": "errUnknown",
  "This browser cannot keep encrypted narratives (it needs https://).": "errNoEncryption",
  "This narrative is no longer in this browser.": "errKeyGone",
  "The key is no longer in this browser.": "errKeyGone",
  "It can no longer be decrypted on this device.": "errKeyGone",
  "Wrong password. If it was changed since, enter the one you had when you saved them.":
    "errOldPassword",
  "Log in once while you are online to make this possible.": "errLoginOnce",
  "There is no draft in this browser.": "errNoDraft",
  "This app only works with a secure (https://) server address.": "errInsecure",
  "http:// is only allowed for servers on the local network.": "errInsecure",
  "This is taking too long. Please try again later.": "errBusy",
  "The server has not started on this yet. It may be busy, or its worker is not running.":
    "errBusy",
};

/** The message in the user's language if it is a known one, or else as it is. */
export function localize(t: Translate, message: string): string {
  if (message.startsWith(NOT_SAVED))
    return `${t("errNotSaved")} ${localize(t, message.slice(NOT_SAVED.length).trim())}`.trim();
  // Written for whoever runs the server, who finds the same text in its log.
  if (/_ENABLED=|not installed|Missing Python/.test(message)) return t("errNoAI");
  return KNOWN[message] ? t(KNOWN[message]) : message;
}

/** What went wrong, for the user. */
export const explain = (t: Translate, e: unknown, fallback = "") =>
  localize(t, errorMessage(e, fallback));
