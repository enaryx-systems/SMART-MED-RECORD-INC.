"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { LogOut, Mail, Menu, ShieldCheck } from "lucide-react";
import type { AuthUser } from "@/lib/types/portal";
import { initials } from "@/lib/utils/initials";
import { NotificationBell } from "@/components/portal/notification-bell";
import { ClientNotificationBell } from "@/components/portal/client-notification-bell";
import { MenuItem } from "@/components/portal/button";
import { useAppDispatch } from "@/redux/hooks";
import { setMobileNavOpen } from "@/redux/uiSlice";

export function PortalHeader({ user, onLogout }: { user: AuthUser; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const dispatch = useAppDispatch();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  return (
    <header className="relative flex h-16 shrink-0 items-stretch border-b border-pine/10 bg-white">
      <div className="flex shrink-0 items-center gap-1 overflow-hidden pl-2 pr-3 sm:pl-3 lg:w-64 lg:gap-0 lg:p-0">
        <button
          type="button"
          onClick={() => dispatch(setMobileNavOpen(true))}
          aria-label="Open menu"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink/60 transition-colors duration-fast hover:bg-mint/50 hover:text-ink lg:hidden"
        >
          <Menu size={20} />
        </button>
        {/* Phones/tablets: logo centred in the header. Desktop: the icon sits in
            an 80px box = the sidebar rail, so it lines up with the nav icons. */}
        <span className="flex items-center max-lg:absolute max-lg:left-1/2 max-lg:top-1/2 max-lg:-translate-x-1/2 max-lg:-translate-y-1/2 max-lg:gap-1">
          <span className="flex shrink-0 items-center justify-center lg:w-20">
            <Image
              src="/images/brand/white_bg_logo-removebg-preview.png"
              alt="Smart Med Records"
              width={453}
              height={503}
              priority
              className="h-8 w-auto object-contain sm:h-9"
            />
          </span>
          <Image
            src="/images/brand/white_bg_text-removebg-preview.png"
            alt="Smart Med Records Inc."
            width={936}
            height={267}
            priority
            className="h-7 w-auto object-contain min-[400px]:h-9 lg:-ml-2"
          />
        </span>
      </div>
      <div className="flex flex-1 items-center justify-end gap-1.5 px-3 sm:gap-2 sm:px-5 lg:px-6">
        {user.role === "ADMIN" && <NotificationBell />}
        {user.role === "CLIENT" && <ClientNotificationBell />}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-haspopup="true"
            aria-expanded={open}
            aria-label={`Account menu for ${user.name}`}
            className={`flex items-center gap-2.5 rounded-full py-1 pl-1 pr-3 transition-colors duration-fast ${
              open ? "bg-mint/50" : "hover:bg-mint/40"
            }`}
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-pine text-xs font-semibold text-white">
              {initials(user.name)}
            </div>
            <span className="hidden max-w-[9rem] truncate text-sm font-medium text-ink/80 sm:inline">
              {user.name}
            </span>
          </button>

          {open && (
            <div className="portal-popover absolute right-0 top-[calc(100%+10px)] z-popover w-72 overflow-hidden">
              <div className="flex items-center gap-3 border-b border-pine/10 px-4 py-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-pine text-sm font-semibold text-white">
                  {initials(user.name)}
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="truncate text-sm font-semibold text-ink">{user.name}</div>
                  <div className="flex items-center gap-1.5 text-xs text-ink/55">
                    <ShieldCheck size={12} />
                    <span className="capitalize">{user.role.toLowerCase()} account</span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-ink/45">{user.organizationName}</div>
                </div>
              </div>

              <div className="space-y-1 px-4 py-3">
                <div className="flex items-center gap-2 text-sm text-ink/70">
                  <Mail size={14} />
                  <span className="truncate">{user.email}</span>
                </div>
              </div>

              <div className="border-t border-pine/10 p-1.5">
                <MenuItem tone="danger" className="w-full" onClick={onLogout}>
                  <LogOut size={16} />
                  Log out
                </MenuItem>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
