"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, KeyRound, MoreVertical, Pencil, ShieldOff, Trash2 } from "lucide-react";
import type { UserSummary } from "@/lib/types/portal";
import { IconButton, MenuItem } from "@/components/portal/button";

export function UserRowMenu({
  user,
  onEdit,
  onResetPassword,
  onToggleActive,
  onDelete,
}: {
  user: UserSummary;
  onEdit: () => void;
  onResetPassword: () => void;
  onToggleActive: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <IconButton
        onClick={() => setOpen((v) => !v)}
        label={`Actions for ${user.name}`}
        tone={open ? "active" : "default"}
      >
        <MoreVertical size={16} />
      </IconButton>

      {open && (
        <div className="portal-popover absolute right-0 top-[calc(100%+6px)] z-dropdown w-48 overflow-hidden p-1">
          <MenuItem
            className="w-full"
            onClick={() => {
              setOpen(false);
              onEdit();
            }}
          >
            <Pencil size={15} />
            Edit User
          </MenuItem>
          <MenuItem
            className="w-full"
            onClick={() => {
              setOpen(false);
              onResetPassword();
            }}
          >
            <KeyRound size={15} />
            Reset Password
          </MenuItem>
          <MenuItem
            tone="warning"
            className="w-full"
            onClick={() => {
              setOpen(false);
              onToggleActive();
            }}
          >
            {user.isActive === false ? <CheckCircle2 size={15} /> : <ShieldOff size={15} />}
            {user.isActive === false ? "Activate User" : "Suspend User"}
          </MenuItem>
          <div className="my-1 border-t border-mint" />
          <MenuItem
            tone="danger"
            className="w-full"
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
          >
            <Trash2 size={15} />
            Delete User
          </MenuItem>
        </div>
      )}
    </div>
  );
}
