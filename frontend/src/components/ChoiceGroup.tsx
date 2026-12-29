"use client";

import { useId } from "react";

interface ChoiceGroupProps<T extends string> {
  label: string;
  options: readonly T[];
  /** "" while nothing is chosen. */
  value: T | "";
  format: (option: T) => string;
  hint?: (option: T) => string;
  invalid?: boolean;
  onChange: (value: T) => void;
}

/** One answer out of a few, all visible, each large enough for a thumb. */
export function ChoiceGroup<T extends string>({
  label,
  options,
  value,
  format,
  hint,
  invalid,
  onChange,
}: ChoiceGroupProps<T>) {
  const name = useId();
  return (
    <fieldset aria-invalid={invalid} className="min-w-0">
      <legend className="mb-2.5 font-semibold">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option}
            className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border bg-card px-4 py-3 transition-colors hover:border-muted-foreground has-checked:border-primary has-checked:bg-primary-soft has-focus-visible:ring-2 has-focus-visible:ring-ring ${invalid ? "border-destructive" : ""}`}
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
            />
            <span className="min-w-0">
              <span className="block font-medium">{format(option)}</span>
              {hint && <span className="type-meta block">{hint(option)}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
