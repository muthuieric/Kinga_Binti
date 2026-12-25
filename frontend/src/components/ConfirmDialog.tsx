"use client";

import { useEffect, useId, useRef } from "react";
import { useT } from "@/lib/i18n";
import { useOnHide } from "@/lib/privacy";

/** Asks before something that is hard to undo. Open for as long as it is rendered. */
export function ConfirmDialog({
  title,
  confirm,
  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  /** Says what will happen, never just "OK". */
  confirm: string;
  onConfirm: () => void;
  onCancel: () => void;
  children: React.ReactNode;
}) {
  const { t } = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useOnHide(onCancel);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-card p-5 text-foreground backdrop:bg-black/60"
    >
      <h2 id={id} className="text-2xl">
        {title}
      </h2>
      <p className="mt-3 break-words">{children}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        {/* First, so that it gets the focus: it is safe to press by accident. */}
        <button type="button" onClick={onCancel} className="rounded-full border px-6 font-semibold">
          {t("cancel")}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-full bg-primary px-6 font-semibold text-primary-foreground"
        >
          {confirm}
        </button>
      </div>
    </dialog>
  );
}
