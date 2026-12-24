"use client";

import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { LOGIN_PAGE, canOpen } from "@/lib/pages";
import { ROLE_LABEL } from "@/shared/auth";
import { ChangePassword } from "./ChangePassword";

const box = "card-soft mx-auto mt-10 max-w-md p-8";

/** Shows a page only to users who may see it. The API enforces the same rules. */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, error, retry } = useAuth();
  const pathname = usePathname();

  if (pathname === LOGIN_PAGE) return children;
  if (user?.must_change_password) {
    return (
      <div className={box}>
        <h1 className="font-display text-2xl">Choose your own password</h1>
        <p className="mt-2 mb-6 text-sm text-muted-foreground">
          An admin set the current one. Replace it to continue.
        </p>
        <ChangePassword />
      </div>
    );
  }
  if (user && canOpen(user.role, pathname)) return children;
  if (user) {
    return (
      <div role="alert" className={box}>
        <h1 className="font-display text-2xl">You cannot open this page</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your role ({ROLE_LABEL[user.role]}) does not include it. Ask an admin if you need access.
        </p>
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className={box}>
        <h1 className="font-display text-2xl">Could not check your login</h1>
        <p className="mt-2 mb-4 text-sm text-muted-foreground">{error}</p>
        <button onClick={retry} className="rounded-full border px-4 py-2 text-sm">
          Try again
        </button>
      </div>
    );
  }
  return (
    <p role="status" className="py-16 text-center text-sm text-muted-foreground">
      Loading…
    </p>
  );
}
