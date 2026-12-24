/** Every text of the interface. The other languages have the same keys. */
export const en = {
  home: "Home",
  translate: "Translate",
  dashboard: "Dashboard",
  capture: "Capture",
  explorer: "Explorer",
  map: "Risk map",
  validation: "Validation",
  ethics: "Ethics ledger",
  users: "Users",
  online: "Online",
  offline: "Offline",
  queued: "waiting to be sent",
  sending: "Sending…",
  sendNow: "Send now",
  password: "Password",
  outboxTitle: "Waiting in this browser",
  outboxHint:
    "Encrypted here, sent automatically when the server can be reached, and then deleted from this browser.",
  outboxLocked: "To read and send them after the page was reloaded, enter your password.",
  unlockAndSend: "Unlock and send",
  recordedAt: "Recorded",
  notAccepted: "Not accepted:",
  delete: "Delete",
  deleteForGood: "Delete for good",
  deleteWarning:
    "It is deleted from this browser and cannot be recovered. If it may have reached the server already, withdraw consent in the Explorer too.",
  cancel: "Cancel",
  savedTitle: "Saved in this browser",
  savedHint:
    "The server cannot be reached. The narrative is encrypted here and will be sent and analysed when you are online again.",
} as const;

export type Key = keyof typeof en;
