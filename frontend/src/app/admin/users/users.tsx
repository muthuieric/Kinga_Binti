"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { LoadMore } from "@/components/LoadMore";
import { QueryNotice } from "@/components/QueryNotice";
import { Field, FormError, SelectField, fieldClass, submitClass } from "@/components/form-fields";
import { inPages, queryKeys, useUsers } from "@/hooks/use-queries";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useT, type Key } from "@/lib/i18n";
import { ROLES } from "@/shared/auth";
import { explain } from "@/shared/errors";
import type { Role, UserChanges, UserProfile } from "@/shared/types";

/** 16 characters without look-alikes such as O and 0, so it can be read out loud. */
function temporaryPassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789"; // 31 characters
  const bytes = crypto.getRandomValues(new Uint8Array(64));
  // Bytes from 248 up would make the first letters more likely.
  return [...bytes]
    .filter((b) => b < 248)
    .slice(0, 16)
    .map((b) => letters[b % 31])
    .join("");
}

/** What the admin has to pass on; the password cannot be shown again later. */
type Handover = { email: string; password: string };

function NewUserForm({ onCreated }: { onCreated: (h: Handover) => void }) {
  const { t } = useT();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("field_worker");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const password = temporaryPassword();
      const user = await api.createUser({ email, full_name: name, role, password });
      onCreated({ email: user.email, password });
      setEmail("");
      setName("");
    } catch (err) {
      setError(`${t("userNotAdded")} ${explain(t, err)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card-soft h-fit space-y-5 p-5 sm:p-6">
      <p className="type-section">{t("userAdd")}</p>
      <Field label={t("email")}>
        <input
          aria-label={t("email")}
          type="email"
          required
          className={fieldClass}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>
      <Field label={t("fullName")}>
        <input
          aria-label={t("fullName")}
          required
          maxLength={200}
          className={fieldClass}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <SelectField
        label={t("role")}
        value={role}
        options={ROLES}
        format={(r) => t(`role_${r as Role}`)}
        onChange={(r) => setRole(r as Role)}
      />
      <FormError>{error}</FormError>
      <button type="submit" disabled={busy} className={submitClass}>
        {t(busy ? "userAdding" : "userAdd")}
      </button>
    </form>
  );
}

const questionFor = (changes: UserChanges): Record<"title" | "text" | "yes", Key> =>
  changes.role
    ? { title: "userRoleTitle", text: "userRoleText", yes: "userRoleYes" }
    : changes.password
      ? { title: "userPasswordTitle", text: "userPasswordText", yes: "userSetPassword" }
      : { title: "userOffTitle", text: "userOffText", yes: "userDeactivate" };

function UserRow({
  user,
  isMe,
  onPassword,
}: {
  user: UserProfile;
  isMe: boolean;
  onPassword: (h: Handover) => void;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** Nothing is sent before the admin has confirmed it. */
  const [asked, setAsked] = useState<UserChanges>();
  const button = "btn btn-secondary flex-1 px-4 sm:flex-none";

  const save = async (changes: UserChanges) => {
    setError("");
    setBusy(true);
    try {
      const saved = await api.updateUser(user.id, changes);
      queryClient.setQueryData(
        queryKeys.users,
        inPages<UserProfile>((u) => (u.id === saved.id ? saved : u)),
      );
      if (changes.password) onPassword({ email: user.email, password: changes.password });
    } catch (e) {
      setError(`${t("nothingChanged")} ${explain(t, e)}`);
    } finally {
      setBusy(false);
    }
  };

  const question = asked && questionFor(asked);
  return (
    <li
      className="flex flex-wrap items-center gap-x-3 gap-y-3 p-4 sm:px-6 sm:py-5"
      aria-label={user.email}
    >
      <div className="min-w-0 basis-full">
        <p className={user.is_active ? "font-semibold" : "font-semibold text-muted-foreground"}>
          {user.full_name} {isMe && t("userYou")}
          {!user.is_active && (
            <span className="ml-2 inline-block rounded-full bg-muted px-2.5 py-1 text-xs leading-none font-semibold text-foreground">
              {t("userInactive")}
            </span>
          )}
        </p>
        <p className="type-meta break-words">
          {user.email} ·{" "}
          <span className="whitespace-nowrap">
            {user.last_login_at
              ? t("userLastLogin", { day: user.last_login_at.slice(0, 10) })
              : t("userNeverLogin")}
          </span>
        </p>
      </div>
      {isMe ? (
        <span className="rounded-full bg-muted px-4 py-1.5 text-sm font-semibold">
          {t(`role_${user.role}`)}
        </span>
      ) : (
        <>
          <select
            aria-label={t("roleOf", { email: user.email })}
            className="w-full rounded-full border bg-card px-4 text-[0.9375rem] font-semibold transition-colors hover:border-muted-foreground disabled:opacity-60 sm:w-auto"
            disabled={busy}
            value={user.role}
            onChange={(e) => setAsked({ role: e.target.value as Role })}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`role_${r}`)}
              </option>
            ))}
          </select>
          <button
            className={button}
            disabled={busy}
            onClick={() => setAsked({ password: temporaryPassword() })}
          >
            {t("userSetPassword")}
          </button>
          <button
            className={button}
            disabled={busy}
            // Giving access back takes nothing away, so it needs no question.
            onClick={() =>
              user.is_active ? setAsked({ is_active: false }) : void save({ is_active: true })
            }
          >
            {t(user.is_active ? "userDeactivate" : "userActivate")}
          </button>
        </>
      )}
      {error && (
        <div className="w-full">
          <FormError>{error}</FormError>
        </div>
      )}
      {asked && question && (
        <ConfirmDialog
          title={t(question.title)}
          confirm={t(question.yes)}
          onCancel={() => setAsked(undefined)}
          onConfirm={() => {
            setAsked(undefined);
            void save(asked);
          }}
        >
          {t(question.text, {
            email: user.email,
            from: t(`role_${user.role}`),
            to: t(`role_${asked.role ?? user.role}`),
          })}
        </ConfirmDialog>
      )}
    </li>
  );
}

export function Users() {
  const { t } = useT();
  const { user: me } = useAuth();
  const queryClient = useQueryClient();
  const users = useUsers();
  const [handover, setHandover] = useState<Handover | null>(null);

  return (
    <div className="space-y-6">
      {handover && (
        <div
          role="status"
          className="card-soft flex flex-wrap items-center gap-4 border-primary p-5 sm:p-6"
        >
          <div className="min-w-0 flex-1 basis-64 space-y-2">
            <p className="break-words">{t("userHandover", { email: handover.email })}</p>
            <code className="block w-fit max-w-full rounded-xl bg-muted px-4 py-3 text-lg font-semibold break-all select-all">
              {handover.password}
            </code>
            <p className="type-meta">{t("userHandoverHint")}</p>
          </div>
          <button className="btn btn-secondary" onClick={() => setHandover(null)}>
            {t("done")}
          </button>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="card-soft h-fit">
            {(users.isPending || (users.error && !users.isFetchNextPageError)) && (
              <div className="p-4 sm:p-6">
                <QueryNotice query={users} what={t("what_users")} />
              </div>
            )}
            <ul className="divide-y">
              {users.data?.map((u) => (
                <UserRow key={u.id} user={u} isMe={u.id === me?.id} onPassword={setHandover} />
              ))}
            </ul>
          </div>
          <LoadMore query={users} />
        </div>
        <NewUserForm
          onCreated={(h) => {
            setHandover(h);
            void queryClient.invalidateQueries({ queryKey: queryKeys.users });
          }}
        />
      </div>
    </div>
  );
}
