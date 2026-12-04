import type { HTMLAttributes, ReactNode } from "react";

/**
 * The portal's only white card. Optional header (title / description /
 * actions) is laid out the same everywhere; `padded={false}` lets a table or
 * list run edge-to-edge under the header.
 */
export function Card({
  title,
  description,
  actions,
  padded = true,
  className = "",
  bodyClassName = "",
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLDivElement>, "title"> & {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  padded?: boolean;
  bodyClassName?: string;
}) {
  const hasHeader = title || description || actions;
  return (
    <section {...rest} className={`portal-card min-w-0 ${className}`}>
      {hasHeader && (
        <CardHeader
          title={title}
          description={description}
          actions={actions}
          className={
            padded
              ? "px-4 pt-4 sm:px-5 sm:pt-5"
              : "border-b border-pine/10 px-4 py-3 sm:px-5 sm:py-4"
          }
        />
      )}
      <div
        className={`${padded ? (hasHeader ? "px-4 pb-4 pt-4 sm:px-5 sm:pb-5" : "p-4 sm:p-5") : ""} ${bodyClassName}`}
      >
        {children}
      </div>
    </section>
  );
}

export function CardHeader({
  title,
  description,
  actions,
  className = "",
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-start justify-between gap-3 ${className}`}>
      <div className="min-w-0">
        {title && <h3 className="portal-section-title text-pine">{title}</h3>}
        {description && <p className="mt-0.5 text-sm text-ink/60">{description}</p>}
      </div>
      {actions && (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
          {actions}
        </div>
      )}
    </div>
  );
}
