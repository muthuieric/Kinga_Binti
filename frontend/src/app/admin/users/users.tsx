"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { QueryNotice } from "@/components/QueryNotice";
import { Field, FormError, SelectField, fieldClass, submitClass } from "@/components/form-fields";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useT, type Key } from "@/lib/i18n";
import { ROLES } from "@/shared/auth";
import { explain } from "@/shared/errors";
import type { Role, UserChanges, UserProfile } from "@/shared/types";

const USERS = ["users"];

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
    <form onSubmit={submit} className="card-soft h-fit space-y-4 p-6">
      <p className="font-display text-xl">{t("userAdd")}</p>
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
  const button = "rounded-full border bg-card px-5 text-sm font-medium disabled:opacity-50";

  const save = async (changes: UserChanges) => {
    setError("");
    setBusy(true);
    try {
      const saved = await api.updateUser(user.id, changes);
      queryClient.setQueryData<UserProfile[]>(USERS, (all) =>
        all?.map((u) => (u.id === saved.id ? saved : u)),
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
    <li className="flex flex-wrap items-center gap-3 p-4" aria-label={user.email}>
      <div className="min-w-0 basis-full sm:flex-1 sm:basis-48">
        <p className={user.is_active ? "font-medium" : "font-medium text-muted-foreground"}>
          {user.full_name} {isMe && t("userYou")}
        </p>
        {!user.is_active && <p className="text-sm font-semibold">{t("userInactive")}</p>}
        <p className="text-sm break-words text-muted-foreground">
          {user.email} ·{" "}
          {user.last_login_at
            ? t("userLastLogin", { day: user.last_login_at.slice(0, 10) })
            : t("userNeverLogin")}
        </p>
      </div>
      {isMe ? (
        <span>{t(`role_${user.role}`)}</span>
      ) : (
        <>
          <select
            aria-label={t("roleOf", { email: user.email })}
            className="rounded-full border bg-card px-4 text-sm"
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
  const users = useQuery({ queryKey: USERS, queryFn: api.users });
  const [handover, setHandover] = useState<Handover | null>(null);

  return (
    <div className="space-y-6">
      {handover && (
        <div
          role="status"
          className="card-soft flex flex-wrap items-center gap-3 border-primary p-4"
        >
          <div className="min-w-0 flex-1 space-y-1">
            <p className="break-words">{t("userHandover", { email: handover.email })}</p>
            <code className="block w-fit rounded bg-muted px-3 py-2 text-lg">
              {handover.password}
            </code>
            <p className="text-sm">{t("userHandoverHint")}</p>
          </div>
          <button className="rounded-full border px-6" onClick={() => setHandover(null)}>
            {t("done")}
          </button>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card-soft lg:col-span-2">
          <QueryNotice query={users} what={t("what_users")} />
          <ul className="divide-y">
            {users.data?.map((u) => (
              <UserRow key={u.id} user={u} isMe={u.id === me?.id} onPassword={setHandover} />
            ))}
          </ul>
        </div>
        <NewUserForm
          onCreated={(h) => {
            setHandover(h);
            void queryClient.invalidateQueries({ queryKey: USERS });
          }}
        />
      </div>
    </div>
  );
}
