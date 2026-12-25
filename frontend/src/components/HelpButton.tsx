"use client";

import { LifeBuoy, Phone } from "lucide-react";
import { useRef } from "react";
import { Notice } from "@/components/Notice";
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
        className="btn btn-primary px-3 sm:px-4"
      >
        <LifeBuoy aria-hidden className="hidden h-5 w-5 shrink-0 sm:block" />
        <span className="xl:hidden">{t("helpShort")}</span>
        <span className="hidden xl:inline">{t("helpButton")}</span>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="help-title"
        className="sheet m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto p-5 backdrop:bg-black/60 sm:p-6"
      >
        <div className="space-y-6">
          <h2 id="help-title" className="type-section">
            {t("helpButton")}
          </h2>
          {!helpIsReady(safeguarding) && (
            <Notice tone="danger" role="note" className="font-medium">
              {t("helpNotReady")}
            </Notice>
          )}
          <section>
            <h3 className="type-card">{t("helpContacts")}</h3>
            <ul className="mt-2 space-y-3">
              {safeguarding.contacts.map(({ name, phone, note }) => (
                <li key={name.en} className="panel space-y-2">
                  <p className="font-semibold">{inLang(name, lang)}</p>
                  <p className="text-sm">{inLang(note, lang)}</p>
                  {phone.trim() ? (
                    <a href={telLink(phone)} className="btn btn-primary">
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
            <h3 className="type-card">{t("helpSteps")}</h3>
            <ol className="mt-3 list-decimal space-y-2.5 pl-6 marker:font-semibold marker:text-primary">
              {safeguarding.steps.map((step) => (
                <li key={step.en}>{inLang(step, lang)}</li>
              ))}
            </ol>
          </section>
          <button type="button" onClick={close} className="btn btn-secondary w-full">
            {t("close")}
          </button>
        </div>
      </dialog>
    </>
  );
}
