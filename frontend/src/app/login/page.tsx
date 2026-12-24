import { T } from "@/lib/i18n";
import { pageMetadata } from "@/lib/metadata";
import { LoginForm } from "./form";

export const metadata = pageMetadata("Log in — Kinga Binti", "Log in to Kinga Binti.");

export default function Login() {
  return (
    <div className="card-soft mx-auto mt-10 max-w-md p-8">
      <h1 className="font-display text-3xl">
        <T k="login" />
      </h1>
      <p className="mt-2 mb-6 text-sm text-muted-foreground">
        <T k="loginHint" />
      </p>
      <LoginForm />
    </div>
  );
}
