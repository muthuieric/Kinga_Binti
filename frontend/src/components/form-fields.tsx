import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { Notice } from "@/components/Notice";
import { useT } from "@/lib/i18n";

export const fieldClass =
  "min-h-12 w-full rounded-xl border bg-card px-3.5 py-2.5 text-base outline-none transition-colors hover:border-muted-foreground focus:border-ring focus:ring-1 focus:ring-ring disabled:opacity-60 aria-invalid:border-destructive";

export const labelClass = "mb-1.5 block text-sm font-semibold";

interface FieldProps {
  label: string;
  children: React.ReactNode;
}

export function Field({ label, children }: FieldProps) {
  return (
    <div>
      <p className={labelClass}>{label}</p>
      {children}
    </div>
  );
}

interface SelectFieldProps {
  label: string;
  /** "" while nothing is chosen. */
  value: string;
  options: readonly string[];
  /** Shown while nothing is chosen. Cannot be chosen again. */
  placeholder?: string;
  invalid?: boolean;
  /** What to show for an option. The value stays the same. */
  format?: (option: string) => string;
  onChange: (value: string) => void;
}

export function SelectField({
  label,
  value,
  options,
  placeholder,
  invalid,
  format = (option) => option,
  onChange,
}: SelectFieldProps) {
  return (
    <Field label={label}>
      <select
        aria-label={label}
        aria-invalid={invalid}
        className={fieldClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {placeholder && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map((o) => (
          <option key={o} value={o}>
            {format(o)}
          </option>
        ))}
      </select>
    </Field>
  );
}

export const submitClass = "btn btn-primary w-full";

interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  minLength?: number;
}

/** Covered until the eye is pressed, so that a typing mistake can be found. */
export function PasswordInput({
  label,
  onChange,
  ...input
}: PasswordFieldProps & { placeholder?: string }) {
  const { t } = useT();
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <div className="relative">
      <input
        aria-label={label}
        type={shown ? "text" : "password"}
        required
        maxLength={128}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={`${fieldClass} pr-14`}
        onChange={(e) => onChange(e.target.value)}
        {...input}
      />
      <button
        type="button"
        onClick={() => setShown(!shown)}
        aria-label={t(shown ? "passwordHide" : "passwordShow")}
        title={t(shown ? "passwordHide" : "passwordShow")}
        className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-xl text-muted-foreground hover:text-foreground"
      >
        <Icon aria-hidden className="h-5 w-5" />
      </button>
    </div>
  );
}

export function PasswordField(props: PasswordFieldProps) {
  return (
    <Field label={props.label}>
      <PasswordInput {...props} />
    </Field>
  );
}

export function FormError({ children }: { children: string }) {
  return children ? (
    <Notice tone="error" role="alert">
      {children}
    </Notice>
  ) : null;
}
