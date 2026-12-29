import { Logo } from "@/components/Logo";
import { T } from "@/lib/i18n";
import { pageMetadata } from "@/lib/metadata";
import { LoginForm } from "./form";

export const metadata = pageMetadata("Log in — Kinga Binti", "Log in to Kinga Binti.");

export default function Login() {
  return (
    <div className="mx-auto max-w-md sm:pt-10">
      <div className="card-soft p-6 sm:p-10">
        <Logo />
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
