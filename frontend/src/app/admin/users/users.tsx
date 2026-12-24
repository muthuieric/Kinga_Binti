"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { QueryNotice } from "@/components/QueryNotice";
import { Field, FormError, SelectField, fieldClass, submitClass } from "@/components/form-fields";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ROLES, ROLE_LABEL } from "@/shared/auth";
import { errorMessage } from "@/shared/http";
import type { Role, UserChanges, UserProfile } from "@/shared/types";

const USERS = ["users"];
const ROLE_NAMES = ROLES.map((r) => ROLE_LABEL[r]);
const roleOf = (name: string) => ROLES.find((r) => ROLE_LABEL[r] === name)!;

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
      setError(errorMessage(err, "The account was not created."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card-soft h-fit space-y-4 p-6">
      <p className="font-display text-xl">Add a user</p>
      <Field label="Email">
        <input
          aria-label="Email"
          type="email"
          required
          className={fieldClass}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>
      <Field label="Full name">
        <input
          aria-label="Full name"
          required
          maxLength={200}
          className={fieldClass}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <SelectField
        label="Role"
        value={ROLE_LABEL[role]}
        options={ROLE_NAMES}
        onChange={(v) => setRole(roleOf(v))}
      />
      <FormError>{error}</FormError>
      <button type="submit" disabled={busy} className={submitClass}>
        {busy ? "Adding…" : "Add user"}
      </button>
    </form>
  );
}

function UserRow({
  user,
  isMe,
  onPassword,
}: {
  user: UserProfile;
  isMe: boolean;
  onPassword: (h: Handover) => void;
}) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const button = "rounded-full border px-3 py-1 text-xs disabled:opacity-50";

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
      setError(errorMessage(e, "Nothing was changed."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="flex flex-wrap items-center gap-3 p-4" aria-label={user.email}>
      <div className="min-w-48 flex-1">
        <p className={user.is_active ? "font-medium" : "font-medium text-muted-foreground"}>
          {user.full_name} {isMe && "(you)"} {!user.is_active && "— deactivated"}
        </p>
        <p className="text-xs text-muted-foreground">
          {user.email} ·{" "}
          {user.last_login_at ? `last login ${user.last_login_at.slice(0, 10)}` : "never logged in"}
        </p>
      </div>
      {isMe ? (
        <span className="text-sm">{ROLE_LABEL[user.role]}</span>
      ) : (
        <>
          <select
            aria-label={`Role of ${user.email}`}
            className="rounded-full border bg-card px-3 py-1 text-sm"
            disabled={busy}
            value={user.role}
            onChange={(e) => save({ role: e.target.value as Role })}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
          <button
            className={button}
            disabled={busy}
            onClick={() => save({ password: temporaryPassword() })}
          >
            Set temporary password
          </button>
          <button
            className={button}
            disabled={busy}
            onClick={() => save({ is_active: !user.is_active })}
          >
            {user.is_active ? "Deactivate" : "Activate"}
          </button>
        </>
      )}
      {error && (
        <div className="w-full">
          <FormError>{error}</FormError>
        </div>
      )}
    </li>
  );
}

export function Users() {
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
          <p className="flex-1 text-sm">
            Temporary password for <b>{handover.email}</b>:{" "}
            <code className="rounded bg-muted px-2 py-1 font-mono">{handover.password}</code>
            <br />
            Pass it on privately. It is not shown again.
          </p>
          <button
            className="rounded-full border px-3 py-1 text-sm"
            onClick={() => setHandover(null)}
          >
            Done
          </button>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card-soft lg:col-span-2">
          <QueryNotice query={users} what="users" />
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
