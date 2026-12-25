import settings from "./safeguarding.json";
import type { UiLang } from "./i18n";

/**
 * What the "Someone needs help now" button shows in both apps. Everything comes from
 * safeguarding.json: national lines, until the partner organisation has confirmed its own contacts and
 * steps. Then add those and set "confirmed" to true. Before that, the apps say that they are missing.
 */
interface Text {
  en: string;
  sw: string;
}
export interface SafeguardingSettings {
  contacts: { name: Text; phone: string; note: Text }[];
  steps: Text[];
  confirmed: boolean;
}
export const safeguarding: SafeguardingSettings = settings;

/** There are no Maa texts here: nobody has confirmed any. */
export const inLang = (text: Text, lang: UiLang) => (lang === "en" ? text.en : text.sw);

/** Whether the partner organisation has confirmed these settings. */
export const helpIsReady = ({ confirmed, contacts }: SafeguardingSettings) =>
  confirmed && contacts.some((c) => c.phone.trim());

export const telLink = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
