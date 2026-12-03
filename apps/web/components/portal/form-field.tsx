import {
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { Card } from "@/components/portal/card";

/**
 * Shared form building blocks. Every portal form uses these so inputs share
 * one height (36px), one border, one label style and one grid rhythm.
 *
 *   <FormSection title="Patient" columns={3}>
 *     <Field label="Full name" htmlFor="name" required span={3}><Input id="name" /></Field>
 *   </FormSection>
 */

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className = "", ...props }, ref) {
    return <input ref={ref} {...props} className={`portal-input ${className}`} />;
  },
);

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className = "", rows = 2, ...props }, ref) {
  return <textarea ref={ref} rows={rows} {...props} className={`portal-textarea ${className}`} />;
});

const SPAN: Record<number, string> = {
  1: "",
  2: "sm:col-span-2",
  3: "sm:col-span-2 lg:col-span-3",
  4: "sm:col-span-2 lg:col-span-4",
};

export function Field({
  label,
  htmlFor,
  required,
  hint,
  error,
  span = 1,
  className = "",
  children,
}: {
  label?: ReactNode;
  htmlFor?: string;
  required?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  /** Columns to span inside a FormSection / FormGrid. */
  span?: 1 | 2 | 3 | 4;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`min-w-0 ${SPAN[span]} ${className}`}>
      {label && (
        <label htmlFor={htmlFor} className="portal-field-label">
          {label}
          {required && <span className="ml-0.5 text-red-500">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="portal-field-error">{error}</p>
      ) : hint ? (
        <p className="portal-field-hint">{hint}</p>
      ) : null}
    </div>
  );
}

const GRID: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
};

/** Responsive field grid with the standard gap. */
export function FormGrid({
  columns = 2,
  className = "",
  children,
}: {
  columns?: 1 | 2 | 3 | 4;
  className?: string;
  children: ReactNode;
}) {
  return <div className={`grid gap-x-4 gap-y-3 ${GRID[columns]} ${className}`}>{children}</div>;
}

/**
 * A titled group of fields. Sections never get their own card: put all the
 * sections of one form inside a single <Card> (or <FormCard>) — consecutive
 * sections are split by a thin divider, never nested cards.
 */
export function FormSection({
  title,
  description,
  columns = 2,
  actions,
  children,
}: {
  title?: ReactNode;
  description?: ReactNode;
  columns?: 1 | 2 | 3 | 4;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-pine/10 pt-5 first:border-t-0 first:pt-0">
      {(title || description || actions) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h4 className="portal-label text-emerald">{title}</h4>}
            {description && <p className="mt-0.5 text-sm text-ink/60">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <FormGrid columns={columns}>{children}</FormGrid>
    </section>
  );
}

/** One white card holding a whole form (one or more FormSections). */
export function FormCard({
  title,
  description,
  actions,
  footer,
  children,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Right-aligned buttons under the fields (Save / Cancel …). */
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card title={title} description={description} actions={actions}>
      <div className="space-y-5">{children}</div>
      {footer && (
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-pine/10 pt-4">
          {footer}
        </div>
      )}
    </Card>
  );
}

export function Checkbox({
  label,
  className = "",
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label?: ReactNode }) {
  const box = <input type="checkbox" {...props} className="portal-checkbox" />;
  if (!label) return box;
  return (
    <label
      className={`inline-flex cursor-pointer items-center gap-2 text-sm text-ink/80 ${className}`}
    >
      {box}
      {label}
    </label>
  );
}

/** Horizontal set of custom-styled radio options (no native radio look). */
export function RadioGroup<V extends string>({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: V | undefined | null;
  options: readonly { value: V; label: ReactNode }[];
  onChange: (value: V) => void;
}) {
  return (
    <div role="radiogroup" className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-2">
      {options.map((option) => {
        const checked = value === option.value;
        return (
          <label
            key={option.value}
            className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink/80"
          >
            <input
              type="radio"
              name={name}
              checked={checked}
              onChange={() => onChange(option.value)}
              className="peer sr-only"
            />
            <span
              aria-hidden
              className={`flex h-4 w-4 items-center justify-center rounded-full border transition-colors duration-fast peer-focus-visible:ring-2 peer-focus-visible:ring-emerald/30 ${
                checked ? "border-emerald" : "border-pine/40"
              }`}
            >
              {checked && <span className="h-2 w-2 rounded-full bg-emerald" />}
            </span>
            {option.label}
          </label>
        );
      })}
    </div>
  );
}
