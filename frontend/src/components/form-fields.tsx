import { Notice } from "@/components/Notice";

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

export function PasswordField({ label, onChange, ...input }: PasswordFieldProps) {
  return (
    <Field label={label}>
      <input
        aria-label={label}
        type="password"
        required
        maxLength={128}
        className={fieldClass}
        onChange={(e) => onChange(e.target.value)}
        {...input}
      />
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
