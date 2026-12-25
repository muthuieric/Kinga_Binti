"use client";

import { LifeBuoy, Phone } from "lucide-react";
import { useRef } from "react";
import { useT } from "@/lib/i18n";
import { useOnHide } from "@/lib/privacy";
import { helpIsReady, inLang, safeguarding, telLink } from "@/shared/safeguarding";

/** On every page, also without a login. All contacts and steps come from safeguarding.json. */
export function HelpButton() {
  const { t, lang } = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();
  useOnHide(close);
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-label={t("helpButton")}
        className="inline-flex items-center gap-2 rounded-full bg-primary px-3 text-sm font-semibold text-primary-foreground sm:px-4"
      >
        <LifeBuoy aria-hidden className="hidden h-5 w-5 shrink-0 sm:block" />
        <span className="xl:hidden">{t("helpShort")}</span>
        <span className="hidden xl:inline">{t("helpButton")}</span>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="help-title"
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-card p-5 text-foreground backdrop:bg-black/60"
      >
        <div className="space-y-5">
          <h2 id="help-title" className="text-2xl">
            {t("helpButton")}
          </h2>
          {!helpIsReady(safeguarding) && (
            <p role="note" className="rounded-xl border-2 border-destructive p-4 font-medium">
              {t("helpNotReady")}
            </p>
          )}
          <section>
            <h3 className="text-lg">{t("helpContacts")}</h3>
            <ul className="mt-2 space-y-3">
              {safeguarding.contacts.map(({ name, phone, note }) => (
                <li key={name.en} className="space-y-2 rounded-xl bg-muted p-4">
                  <p className="font-semibold">{inLang(name, lang)}</p>
                  <p className="text-sm">{inLang(note, lang)}</p>
                  {phone.trim() ? (
                    <a
                      href={telLink(phone)}
                      className="inline-flex min-h-12 items-center gap-2 rounded-full bg-primary px-5 font-semibold text-primary-foreground"
                    >
                      <Phone aria-hidden className="h-5 w-5" />
                      {t("helpCall", { phone })}
                    </a>
                  ) : (
                    <p className="text-sm">{t("helpNoNumber")}</p>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className="text-lg">{t("helpSteps")}</h3>
            <ol className="mt-2 list-decimal space-y-2 pl-6">
              {safeguarding.steps.map((step) => (
                <li key={step.en}>{inLang(step, lang)}</li>
              ))}
            </ol>
          </section>
          <button
            type="button"
            onClick={close}
            className="min-h-12 w-full rounded-full border px-4 font-semibold"
          >
            {t("close")}
          </button>
        </div>
      </dialog>
    </>
  );
}
