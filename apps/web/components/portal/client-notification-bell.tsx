"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bell, PackageCheck } from "lucide-react";
import { fetchCases } from "@/lib/api/client";
import type { Case, CaseStatus } from "@/lib/types/portal";
import { OpenedMark } from "./notification-bell";
import {
  NOTIFICATION_LIST_CLASS,
  NOTIFICATION_POPOVER_CLASS,
  notificationRowClass,
  useOpenedNotifications,
} from "./use-opened-notifications";

const REFRESH_MS = 60_000;
const WINDOW_MS = 30 * 86_400_000;
/** Older builds cleared the whole badge when the bell opened; sends before that count as opened. */
const LEGACY_SEEN_KEY = "client-bell-seen";
const DELIVERED: CaseStatus[] = ["DELIVERED", "FOLLOW_UP", "PAYMENT_PENDING", "CLOSED"];

/**
 * The client's bell: cases whose deliverables were sent to them in the last
 * 30 days. The badge counts the ones not clicked open yet.
 */
export function ClientNotificationBell() {
  const [open, setOpen] = useState(false);
  const [legacySeenAt, setLegacySeenAt] = useState(0);
  const { isOpened, markOpened } = useOpenedNotifications("client-bell-opened");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLegacySeenAt(Number(window.localStorage.getItem(LEGACY_SEEN_KEY) ?? 0));
  }, []);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const { data } = useQuery({
    queryKey: ["cases", "client-deliveries"],
    queryFn: () =>
      fetchCases({ status: DELIVERED, sortBy: "createdAt", sortDir: "desc", pageSize: 50 }),
    refetchInterval: REFRESH_MS,
  });

  const now = Date.now();
  const sent = (data?.data ?? [])
    .filter((c) => c.sentToClientAt && now - Date.parse(c.sentToClientAt) < WINDOW_MS)
    .sort((a, b) => Date.parse(b.sentToClientAt!) - Date.parse(a.sentToClientAt!));
  const key = (c: Case) => `sent:${c.id}:${c.sentToClientAt}`;
  const opened = (c: Case) => isOpened(key(c)) || Date.parse(c.sentToClientAt!) <= legacySeenAt;
  const unread = sent.filter((c) => !opened(c)).length;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={unread ? `Notifications (${unread} new)` : "Notifications"}
        className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-colors duration-fast ${
          open ? "bg-mint/60 text-emerald" : "text-ink/50 hover:bg-mint/40 hover:text-ink"
        }`}
      >
        <Bell size={18} />
        {unread > 0 && (
          <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-2xs font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className={NOTIFICATION_POPOVER_CLASS}>
          <div className="border-b border-mint px-5 py-3">
            <h3 className="portal-card-title text-pine">Notifications</h3>
          </div>
          <div className={`${NOTIFICATION_LIST_CLASS} p-2`}>
            {sent.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-ink/50">
                You&rsquo;re all caught up.
              </p>
            )}
            {sent.map((c) => (
              <Link
                key={c.id}
                href={`/portal/cases/${c.id}`}
                onClick={() => {
                  markOpened(key(c));
                  setOpen(false);
                }}
                className={notificationRowClass(opened(c))}
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald/10 text-emerald">
                  <PackageCheck size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-ink">{c.matterName}</div>
                  <div className="text-xs text-ink/50">
                    {c.caseNumber} · deliverables and invoice ready ·{" "}
                    {new Date(c.sentToClientAt!).toLocaleDateString()}
                  </div>
                </div>
                <OpenedMark opened={opened(c)} />
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
