import type { ReviewState, Role } from "./types";

export const ROLE_LABEL: Record<Role, string> = {
  field_worker: "Field worker",
  reviewer: "Reviewer",
  coordinator: "Coordinator",
  admin: "Admin",
};
export const ROLES = Object.keys(ROLE_LABEL) as Role[];

export const PASSWORD_MIN_CHARS = 12;

// What the apps offer to each role. The server decides on its own: see ACCESS in
// backend/app/security.py and change both together.
const ALLOWED = {
  /** What the keywords suggest. The server does not send it to field workers at all. */
  seeAnalysis: ["reviewer", "coordinator", "admin"],
  /** Also before a review. Reviewers decide for themselves first. */
  seeUnreviewedGuess: ["coordinator", "admin"],
  readReports: ["reviewer", "coordinator", "admin"],
  reviewStories: ["reviewer", "coordinator", "admin"],
  exportNarratives: ["coordinator", "admin"],
  readConsentLedger: ["coordinator", "admin"],
  /** Field workers only for the narratives they recorded, which are the only ones they see. */
  withdrawConsent: ["field_worker", "coordinator", "admin"],
  /** Trial: searching public sources, and deleting what was found. */
  collectOnline: ["coordinator", "admin"],
  manageUsers: ["admin"],
} satisfies Record<string, Role[]>;
export type Action = keyof typeof ALLOWED;

export const can = (role: Role | undefined, action: Action): boolean =>
  role !== undefined && (ALLOWED[action] as Role[]).includes(role);

/** Whether this user may see what the app guessed about a story in this state. */
export const guessShown = (role: Role | undefined, status: ReviewState | null): boolean =>
  can(role, "seeAnalysis") &&
  (can(role, "seeUnreviewedGuess") || (status !== null && status !== "waiting"));

/** Whether this user may see what was chosen when the story was recorded. */
export const recordedLabelShown = (role: Role | undefined, status: ReviewState | null): boolean =>
  role !== "reviewer" || guessShown(role, status);
