import { T } from "@/lib/i18n";
import { pageMetadata } from "@/lib/metadata";
import { LoginForm } from "./form";

export const metadata = pageMetadata("Log in — Kinga Binti", "Log in to Kinga Binti.");

export default function Login() {
  return (
    <div className="mx-auto max-w-md sm:pt-10">
      <div className="card-soft p-6 sm:p-10">
        <span
          aria-hidden
          className="grid h-12 w-12 place-items-center rounded-full bg-primary font-display text-2xl text-primary-foreground"
        >
          K
        </span>
        <h1 className="type-page mt-6">
          <T k="login" />
        </h1>
        <p className="mt-2 mb-8 text-muted-foreground">
          <T k="loginHint" />
        </p>
        <LoginForm />
      </div>
    </div>
  );
}
