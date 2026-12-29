import type { Key } from "@/shared/i18n";

/** The parts of the home page, as the header and the footer link to them. */
export const SECTIONS: { href: string; k: Key }[] = [
  { href: "/#about", k: "navAbout" },
  { href: "/#work", k: "navWork" },
  { href: "/#how", k: "homeHow" },
  { href: "/#why", k: "navWhy" },
  { href: "/#consent", k: "navConsent" },
  { href: "/#contact", k: "homeContact" },
];

export const CONTACT = {
  place: "Riverside Drive, Nairobi, Kenya",
  email: "care@kingabinti.com",
  phone: "+254 718 774 587",
};

/** Opens the visitor's own email program: nothing on this site receives messages. */
export function openEmail(subject: string, body: string) {
  window.location.href = `mailto:${CONTACT.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
