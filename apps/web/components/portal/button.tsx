import { forwardRef, type ButtonHTMLAttributes } from "react";

/**
 * The portal's only button. Every clickable action — primary, secondary,
 * destructive, inline link, dashed "add row" — goes through `Button`, and
 * every icon-only control through `IconButton`, so sizes and states are coded
 * once.
 *
 * Sizes: sm = 32px tall / 12px text (table rows, card toolbars)
 *        md = 36px tall / 14px text (page actions, forms, modals — matches inputs)
 */
export type ButtonVariant =
  "primary" | "secondary" | "outline" | "ghost" | "danger" | "link" | "dashed";
export type ButtonSize = "sm" | "md";

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: "bg-pine text-white shadow-sm hover:bg-pine/90",
  secondary:
    "border border-pine/15 bg-white text-pine shadow-sm hover:border-pine/30 hover:bg-mint/40",
  outline: "border border-pine/40 bg-white text-pine hover:bg-mint/40",
  ghost: "text-ink/70 hover:bg-mint/60 hover:text-ink",
  danger: "bg-red-600 text-white shadow-sm hover:bg-red-700",
  link: "!h-auto !px-0 text-emerald hover:underline",
  dashed: "border border-dashed border-pine/40 bg-white text-pine hover:bg-mint/40",
};

const SIZE_CLASS: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs",
  md: "h-9 px-4 text-sm",
};

const BASE =
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-semibold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald/30 disabled:cursor-not-allowed disabled:opacity-50";

/** Button look for non-button elements (e.g. a Next <Link> that acts as a button). */
export function buttonClass({
  variant = "primary",
  size = "md",
}: { variant?: ButtonVariant; size?: ButtonSize } = {}) {
  return `${BASE} ${SIZE_CLASS[size]} ${VARIANT_CLASS[variant]}`;
}

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }
>(function Button({ variant = "primary", size = "md", className = "", type, ...props }, ref) {
  return (
    <button
      ref={ref}
      type={type ?? "button"}
      {...props}
      className={`${BASE} ${SIZE_CLASS[size]} ${VARIANT_CLASS[variant]} ${className}`}
    />
  );
});

export type IconButtonTone = "default" | "danger" | "active";

const ICON_TONE: Record<IconButtonTone, string> = {
  default: "text-ink/50 hover:bg-mint/60 hover:text-ink",
  danger: "text-ink/40 hover:bg-red-50 hover:text-red-600",
  active: "bg-mint/70 text-emerald",
};

/** Square icon-only button. `label` is required for screen readers. */
export const IconButton = forwardRef<
  HTMLButtonElement,
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
    label: string;
    size?: ButtonSize;
    tone?: IconButtonTone;
    bordered?: boolean;
  }
>(function IconButton(
  { label, size = "sm", tone = "default", bordered = false, className = "", type, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type ?? "button"}
      aria-label={label}
      title={props.title ?? label}
      {...props}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-lg transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald/30 disabled:cursor-not-allowed disabled:opacity-40 ${
        size === "sm" ? "h-8 w-8" : "h-9 w-9"
      } ${bordered ? "border border-pine/30" : ""} ${ICON_TONE[tone]} ${className}`}
    />
  );
});

/** Pill toggle used for quick filters / view switches (one shared look). */
export function Chip({
  active,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors duration-fast disabled:opacity-50 ${
        active
          ? "border-pine bg-pine text-white"
          : "border-pine/15 bg-white text-pine hover:bg-mint/50"
      } ${className}`}
    />
  );
}

/**
 * Joined toggle buttons for switching a view (Form | Word, By date | By page,
 * Unpaid | Paid …). One shared look everywhere.
 */
export function SegmentedControl<V extends string>({
  value,
  onChange,
  options,
  size = "sm",
  className = "",
  "aria-label": ariaLabel,
}: {
  value: V;
  onChange: (value: V) => void;
  options: readonly { value: V; label: React.ReactNode; disabled?: boolean }[];
  size?: ButtonSize;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex shrink-0 overflow-hidden rounded-lg border border-pine/30 bg-white ${className}`}
    >
      {options.map((o, i) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap font-semibold transition-colors duration-fast disabled:opacity-50 ${
              size === "sm" ? "h-8 px-3 text-xs" : "h-9 px-4 text-sm"
            } ${i > 0 ? "border-l border-pine/30" : ""} ${
              active ? "bg-pine text-white" : "text-pine hover:bg-mint/60"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Row inside a dropdown / popover menu. */
export function MenuItem({
  tone = "default",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "default" | "danger" | "warning" }) {
  const toneClass =
    tone === "danger"
      ? "text-red-600 hover:bg-red-50"
      : tone === "warning"
        ? "text-gold hover:bg-gold/10"
        : "text-ink/80 hover:bg-mint/60";
  return (
    <button
      type="button"
      {...props}
      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors duration-fast disabled:opacity-50 ${toneClass} ${className}`}
    />
  );
}
