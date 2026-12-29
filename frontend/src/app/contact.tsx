"use client";

import { Mail, MapPin, Phone, Send, type LucideIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Field, fieldClass, submitClass } from "@/components/form-fields";
import { IconTile } from "@/components/IconTile";
import { useT, type Key } from "@/lib/i18n";
import { CONTACT, openEmail } from "@/lib/site";

const DETAILS: [LucideIcon, Key, string][] = [
  [MapPin, "contactOffice", CONTACT.place],
  [Mail, "contactEmail", CONTACT.email],
  [Phone, "contactPhone", CONTACT.phone],
];

/** Google sees who loads its map, so it loads only when asked for. */
function OfficeMap() {
  const { t } = useT();
  const [shown, setShown] = useState(false);
  return (
    <div className="grid h-72 place-items-center overflow-hidden rounded-xl bg-primary-soft">
      {shown ? (
        <iframe
          title={CONTACT.place}
          src={`https://www.google.com/maps?q=${encodeURIComponent(CONTACT.place)}&output=embed`}
          referrerPolicy="no-referrer"
          className="h-full w-full"
        />
      ) : (
        <button type="button" onClick={() => setShown(true)} className="btn btn-secondary">
          <MapPin aria-hidden className="h-5 w-5" />
          {t("contactMap")}
        </button>
      )}
    </div>
  );
}

function EmailForm() {
  const { t } = useT();
  const write = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    openEmail(`${form.get("subject")}`, `${form.get("message")}\n\n${form.get("name")}`);
  };
  const input = (name: string, k: Key) => (
    <Field label={t(k)}>
      <input name={name} aria-label={t(k)} required className={fieldClass} />
    </Field>
  );
  return (
    <form onSubmit={write} className="card-soft space-y-5 p-6 sm:p-10">
      <div className="grid gap-5 sm:grid-cols-2">
        {input("name", "contactName")}
        {input("subject", "contactSubject")}
      </div>
      <Field label={t("contactMessage")}>
        <textarea
          name="message"
          aria-label={t("contactMessage")}
          required
          rows={6}
          className={fieldClass}
        />
      </Field>
      <p className="type-meta">{t("contactHint")}</p>
      <button className={submitClass}>
        {t("contactSend")}
        <Send aria-hidden className="h-4 w-4" />
      </button>
    </form>
  );
}

export function Contact() {
  const { t } = useT();
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[2fr_3fr]">
      <div className="card-soft space-y-6 p-6 sm:p-10">
        <ul className="space-y-6">
          {DETAILS.map(([icon, k, text]) => (
            <li key={k} className="flex items-center gap-4">
              <IconTile icon={icon} />
              <div>
                <p className="font-semibold">{t(k)}</p>
                <p className="type-meta">{text}</p>
              </div>
            </li>
          ))}
        </ul>
        <OfficeMap />
      </div>
      <EmailForm />
    </div>
  );
}
