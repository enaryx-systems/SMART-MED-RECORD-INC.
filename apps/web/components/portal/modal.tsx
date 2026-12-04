"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

const WIDTH = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-xl", xl: "max-w-3xl" } as const;
export type ModalSize = keyof typeof WIDTH;

/**
 * The one modal frame every portal dialog uses.
 *
 * - Rendered into <body> through a portal, so it is always centred on the
 *   screen — never offset or clipped by a scrolling / transformed ancestor.
 * - Dimmed, blurred backdrop over the whole app (header included); click it
 *   or press Escape to close.
 * - Black round close button on the dialog's top-right corner.
 * - Tall content scrolls inside the dialog; the dialog never leaves the screen.
 */
export function ModalFrame({
  open = true,
  onClose,
  size = "md",
  labelledBy,
  className = "",
  children,
}: {
  open?: boolean;
  onClose: () => void;
  size?: ModalSize;
  /** id of the dialog's title element, for screen readers. */
  labelledBy?: string;
  className?: string;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  return createPortal(
    <div
      className="portal-modal-root fixed inset-0 z-modal-backdrop flex items-center justify-center bg-ink/35 p-3 backdrop-blur-[2px] sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={`relative z-modal w-full ${WIDTH[size]}`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          title="Close"
          className="absolute -right-2 -top-2 z-10 flex h-7 w-7 items-center sm:-right-3 sm:-top-3 sm:h-8 sm:w-8 justify-center rounded-full bg-ink text-white shadow-[0_6px_16px_rgba(0,0,0,0.25)] ring-2 ring-white transition-colors duration-fast hover:bg-black focus-visible:outline-none focus-visible:ring-emerald/50"
        >
          <X size={16} strokeWidth={2.5} />
        </button>
        <div
          className={`portal-modal no-scrollbar max-h-[calc(100dvh-1.5rem)] overflow-y-auto sm:max-h-[calc(100dvh-3rem)] ${className}`}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Convenience dialog on top of ModalFrame: title / description header, body,
 * and an optional right-aligned footer.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  size = "md",
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  size?: ModalSize;
  footer?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <ModalFrame open={open} onClose={onClose} size={size}>
      {(title || description) && (
        <div className="mb-4 pr-4">
          {title && <h3 className="portal-section-title text-pine">{title}</h3>}
          {description && <p className="mt-0.5 text-sm text-ink/60">{description}</p>}
        </div>
      )}
      {children}
      {footer && <div className="mt-5 flex flex-wrap justify-end gap-2">{footer}</div>}
    </ModalFrame>
  );
}
