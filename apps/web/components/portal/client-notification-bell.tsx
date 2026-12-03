"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bell, PackageCheck } from "lucide-react";
import { fetchCases } from "@/lib/api/client";
import type { CaseStatus } from "@/lib/types/portal";

const REFRESH_MS = 60_000;
const WINDOW_MS = 30 * 86_400_000;
const SEEN_KEY = "client-bell-seen";
const DELIVERED: CaseStatus[] = ["DELIVERED", "FOLLOW_UP", "PAYMENT_PENDING", "CLOSED"];

/**
 * The client's bell: cases whose deliverables were sent to them in the last
 * 30 days. The badge counts sends since the bell was last opened.
 */
export function ClientNotificationBell() {
  const [open, setOpen] = useState(false);
  const [seenAt, setSeenAt] = useState(() =>
    typeof window === "undefined" ? 0 : Number(window.localStorage.getItem(SEEN_KEY) ?? 0),
  );
  const ref = useRef<HTMLDivElement>(null);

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
  const unread = sent.filter((c) => Date.parse(c.sentToClientAt!) > seenAt).length;

  const toggle = () => {
    setOpen((v) => !v);
    if (!open) {
      const t = Date.now();
      setSeenAt(t);
      window.localStorage.setItem(SEEN_KEY, String(t));
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={toggle}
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
        <div className="portal-popover absolute right-0 top-[calc(100%+10px)] z-popover w-96 max-w-[92vw] overflow-hidden">
          <div className="border-b border-mint px-5 py-3">
            <h3 className="portal-card-title text-pine">Notifications</h3>
          </div>
          <div className="no-scrollbar max-h-96 overflow-y-auto p-2">
            {sent.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-ink/50">
                You&rsquo;re all caught up.
              </p>
            )}
            {sent.map((c) => (
              <Link
                key={c.id}
                href={`/portal/cases/${c.id}`}
                onClick={() => setOpen(false)}
                className="flex items-start gap-2.5 rounded-xl px-3 py-2.5 transition-colors duration-fast hover:bg-mint/30"
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald/10 text-emerald">
                  <PackageCheck size={14} />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-ink">{c.matterName}</div>
                  <div className="text-xs text-ink/50">
                    {c.caseNumber} · deliverables and invoice ready ·{" "}
                    {new Date(c.sentToClientAt!).toLocaleDateString()}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
