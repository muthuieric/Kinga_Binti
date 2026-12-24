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
  onChange: (value: string) => void;
}

export function SelectField({ label, large = false, value, options, onChange }: SelectFieldProps) {
  return (
    <Field label={label} large={large}>
      <select
        aria-label={label}
        className={fieldClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </Field>
  );
}
