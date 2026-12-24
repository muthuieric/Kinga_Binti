"use client";

import { useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { ROLE_LABEL } from "@/shared/auth";
import { errorMessage } from "@/shared/http";
import { ChangePassword } from "./ChangePassword";

const item = "whitespace-nowrap text-xs text-muted-foreground underline-offset-2 hover:underline";

export function AccountMenu() {
  const { user, logout } = useAuth();
  const dialog = useRef<HTMLDialogElement>(null);
  // A new key empties the form each time it opens.
  const [opened, setOpened] = useState(0);
  const [error, setError] = useState("");
  if (!user) return null;

  const leave = async () => {
    setError("");
    try {
      await logout();
    } catch (e) {
      setError(`You are still logged in. ${errorMessage(e, "")}`);
    }
  };

  return (
    <div className="flex items-center gap-3">
      <span className="hidden text-right text-xs leading-tight sm:block">
        <b className="block max-w-40 truncate">{user.full_name}</b>
        <span className="text-muted-foreground">{ROLE_LABEL[user.role]}</span>
      </span>
      {!user.must_change_password && (
        <button
          className={item}
          onClick={() => {
            setOpened((n) => n + 1);
            dialog.current?.showModal();
          }}
        >
          Password
        </button>
      )}
      <button className={item} onClick={leave}>
        Log out
      </button>
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
      {!user.must_change_password && (
        <dialog
          ref={dialog}
          aria-label="Change password"
          className="m-auto w-full max-w-md rounded-2xl bg-card p-6 text-foreground backdrop:bg-black/50"
        >
          <div className="mb-4 flex items-center justify-between">
            <p className="font-display text-xl">Change password</p>
            <button
              onClick={() => dialog.current?.close()}
              className="rounded-full border px-3 py-1 text-sm"
            >
              Close
            </button>
          </div>
          <ChangePassword key={opened} onDone={() => dialog.current?.close()} />
        </dialog>
      )}
    </div>
  );
}
