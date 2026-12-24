export const fieldClass =
  "w-full rounded-xl border bg-card px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring";

const smallLabel = "mb-1 text-xs font-medium text-muted-foreground";
const largeLabel = "mb-2 text-sm font-medium";

interface FieldProps {
  label: string;
  large?: boolean;
  children: React.ReactNode;
}

export function Field({ label, large = false, children }: FieldProps) {
  return (
    <div>
      <p className={large ? largeLabel : smallLabel}>{label}</p>
      {children}
    </div>
  );
}

interface SelectFieldProps {
  label: string;
  large?: boolean;
  value: string;
  options: readonly string[];
  /** What to show for an option. The value stays the same. */
  format?: (option: string) => string;
  onChange: (value: string) => void;
}

export function SelectField({
  label,
  large = false,
  value,
  options,
  format = (option) => option,
  onChange,
}: SelectFieldProps) {
  return (
    <Field label={label} large={large}>
      <select
        aria-label={label}
        className={fieldClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {format(o)}
          </option>
        ))}
      </select>
    </Field>
  );
}

export const submitClass =
  "w-full rounded-full bg-primary py-3 font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-50";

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
    <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
      {children}
    </p>
  ) : null;
}
