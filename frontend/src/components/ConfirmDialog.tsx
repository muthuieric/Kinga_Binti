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
      className="sheet m-auto w-[calc(100%-2rem)] max-w-md p-5 backdrop:bg-black/60 sm:p-6"
    >
      <h2 id={id} className="type-section">
        {title}
      </h2>
      <p className="mt-3 leading-relaxed break-words">{children}</p>
      <div className="mt-6 grid gap-3 sm:flex sm:justify-end">
        {/* First, so that it gets the focus: it is safe to press by accident. */}
        <button type="button" onClick={onCancel} className="btn btn-secondary">
          {t("cancel")}
        </button>
        <button type="button" onClick={onConfirm} className="btn btn-primary">
          {confirm}
        </button>
      </div>
    </dialog>
  );
}
