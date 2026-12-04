"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Bell, Clock, FilePlus2 } from "lucide-react";
import { fetchCases } from "@/lib/api/client";
import { getDueUrgency, type DueUrgency } from "@/lib/utils/due-urgency";
import { OPEN_CASE_STATUSES, type Case } from "@/lib/types/portal";
import {
  NOTIFICATION_LIST_CLASS,
  NOTIFICATION_POPOVER_CLASS,
  notificationRowClass,
  useOpenedNotifications,
} from "./use-opened-notifications";

const OPEN_STATUSES = OPEN_CASE_STATUSES;
const REFRESH_MS = 60_000;

// Both lists are self-clearing rather than needing a persisted read/unread
// flag: a "new submission" drops off once it's assigned or moved out of NEW,
// and a "due soon" drops off once delivered/canceled or its date passes out
// of getDueUrgency's window — so the badge always reflects what's still
// actually actionable. On top of that, rows the admin has clicked open are
// remembered in this browser: they stay listed (marked "Opened") but no
// longer count towards the badge.
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const { isOpened, markOpened } = useOpenedNotifications("admin-bell-opened");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const { data: newCasesPage } = useQuery({
    queryKey: ["notifications", "new-cases"],
    queryFn: () =>
      fetchCases({ status: "RECORDS_RECEIVED", sortBy: "createdAt", sortDir: "desc", pageSize: 8 }),
    refetchInterval: REFRESH_MS,
  });

  const { data: openCasesPage } = useQuery({
    queryKey: ["notifications", "due-soon"],
    queryFn: () =>
      fetchCases({ status: OPEN_STATUSES, sortBy: "dueAt", sortDir: "asc", pageSize: 30 }),
    refetchInterval: REFRESH_MS,
  });

  const newCases = newCasesPage?.data ?? [];
  const dueSoon = (openCasesPage?.data ?? [])
    .map((c) => ({ case: c, urgency: getDueUrgency(c.dueAt, c.status) }))
    .filter((row): row is { case: Case; urgency: DueUrgency } => row.urgency !== null);

  const total = newCases.length + dueSoon.length;
  const newKey = (c: Case) => `new:${c.id}`;
  const dueKey = (c: Case, u: DueUrgency) => `due:${c.id}:${u.level}`;
  const unread =
    newCases.filter((c) => !isOpened(newKey(c))).length +
    dueSoon.filter(({ case: c, urgency }) => !isOpened(dueKey(c, urgency))).length;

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

          <div className={NOTIFICATION_LIST_CLASS}>
            {total === 0 && (
              <p className="px-5 py-6 text-center text-sm text-ink/50">
                You&rsquo;re all caught up.
              </p>
            )}

            {newCases.length > 0 && (
              <div className="px-2 pt-2">
                <div className="px-3 pb-1.5 text-xs font-bold uppercase tracking-wide text-emerald">
                  New submissions
                </div>
                {newCases.map((c) => (
                  <Link
                    key={c.id}
                    href={`/portal/admin/cases/${c.id}`}
                    onClick={() => {
                      markOpened(newKey(c));
                      setOpen(false);
                    }}
                    className={notificationRowClass(isOpened(newKey(c)))}
                  >
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald/10 text-emerald">
                      <FilePlus2 size={14} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-ink">{c.matterName}</div>
                      <div className="text-xs text-ink/50">
                        {c.caseNumber} · {c.organization?.name ?? "—"} submitted this case
                      </div>
                    </div>
                    <OpenedMark opened={isOpened(newKey(c))} />
                  </Link>
                ))}
              </div>
            )}

            {dueSoon.length > 0 && (
              <div className="px-2 pb-2 pt-2">
                <div className="px-3 pb-1.5 text-xs font-bold uppercase tracking-wide text-gold">
                  Due soon
                </div>
                {dueSoon.map(({ case: c, urgency }) => (
                  <Link
                    key={c.id}
                    href={`/portal/admin/cases/${c.id}`}
                    onClick={() => {
                      markOpened(dueKey(c, urgency));
                      setOpen(false);
                    }}
                    className={notificationRowClass(isOpened(dueKey(c, urgency)))}
                  >
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                        urgency.level === "overdue"
                          ? "bg-red-50 text-red-600"
                          : "bg-gold/15 text-gold"
                      }`}
                    >
                      {urgency.level === "overdue" ? (
                        <AlertTriangle size={14} />
                      ) : (
                        <Clock size={14} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-ink">{c.matterName}</div>
                      <div
                        className={`text-xs ${urgency.level === "overdue" ? "text-red-600" : "text-gold"}`}
                      >
                        {c.caseNumber} · {urgency.label}
                      </div>
                    </div>
                    <OpenedMark opened={isOpened(dueKey(c, urgency))} />
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** "Opened" label for clicked rows, a small dot for new ones. */
export function OpenedMark({ opened }: { opened: boolean }) {
  return opened ? (
    <span className="mt-0.5 shrink-0 text-2xs font-medium text-ink/40">Opened</span>
  ) : (
    <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-red-500" aria-label="New" />
  );
}
