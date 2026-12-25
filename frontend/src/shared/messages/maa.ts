import type { Key } from "./en";

/**
 * UNVERIFIED DRAFTS. No Maa speaker has checked any of these texts.
 *
 * Only short labels are here. Whatever is missing is shown in Kiswahili. Do not add texts about
 * consent, withdrawal or deleting before a native speaker has written or confirmed them: a narrator
 * could agree to something else than what is meant.
 */
export const maa: Partial<Record<Key, string>> = {
  home: "Enkang",
  translate: "Aibelekenya",
  dashboard: "Enkiterunoto",
  capture: "Aigil",
  explorer: "Inkuapi",
  map: "Enkop",
  validation: "Aisisa",
  ethics: "Ilomon",
  online: "Ewuang",
  offline: "Mewuang",
  queued: "eiseriki",
};
