"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Inbox } from "lucide-react";
import { fetchQueue } from "@/lib/api/workflow";
import { lineHref } from "@/lib/auth/role-routes";
import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import { usDate } from "@/lib/types/deliverable";
import { PageHeader } from "@/components/portal/page-header";
import { StatCard } from "@/components/portal/stat-card";
import { LineStatusPill } from "@/components/portal/line-status-pill";
import { DueBadge } from "@/components/portal/due-badge";

const card =
  "rounded-2xl border-[1.5px] border-pine/30 bg-white p-6 shadow-[0_16px_36px_rgba(0,69,58,0.16),0_4px_10px_rgba(0,69,58,0.08)]";

const COPY = {
  producer: {
    title: "My production queue",
    description:
      "Services assigned to you. Acknowledge, build the deliverable in the portal, verify every row against its page, then submit for MD review.",
    empty: "Nothing assigned to you right now.",
  },
  reviewer: {
    title: "MD review queue",
    description:
      "Check each row against its source page, add comments, then pass to final audit or return to the producer.",
    empty: "Nothing waiting for your review.",
  },
  auditor: {
    title: "Final audit queue",
    description: "Run the QA checklist and release to the client — or return with notes.",
    empty: "Nothing waiting for final audit.",
  },
} as const;

export function LineQueue({ as }: { as: "producer" | "reviewer" | "auditor" }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["queue", as],
    queryFn: () => fetchQueue(as),
    refetchInterval: 60_000,
  });
  const copy = COPY[as];
  const active = data?.active ?? [];
  const overdue = active.filter((l) => l.case.dueAt && new Date(l.case.dueAt) < new Date()).length;

  return (
    <div className="space-y-6">
      <PageHeader title={copy.title} description={copy.description} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Waiting on you" value={active.length} color="#00453A" />
        <StatCard label="Overdue" value={overdue} color="#B5651D" />
        <StatCard
          label="Returned"
          value={active.filter((l) => l.status === "RETURNED").length}
          color="#C79A3F"
        />
        <StatCard label="Recently done" value={data?.done.length ?? 0} color="#8A6425" />
      </div>

      {isError && (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          Could not load your queue.
        </p>
      )}

      <div className={card}>
        <h3 className="mb-4 text-lg font-semibold text-pine">Active</h3>
        {isLoading ? (
          <p className="text-sm text-ink/50">Loading…</p>
        ) : active.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-ink/50">
            <Inbox size={28} />
            <p className="text-sm">{copy.empty}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-mint text-left text-[11px] font-bold uppercase tracking-wide text-ink/50">
                  <th className="px-3 py-2">Case</th>
                  <th className="px-3 py-2">Service</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Pages</th>
                  <th className="px-3 py-2">Due</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {active.map((l) => (
                  <tr key={l.id} className="border-b border-mint/60 last:border-0">
                    <td className="px-3 py-3">
                      <div className="font-semibold text-pine">{l.case.caseNumber}</div>
                      <div className="text-xs text-ink/60">{l.case.matterName}</div>
                      {l.case.organization && (
                        <div className="text-[11px] text-ink/40">{l.case.organization.name}</div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-ink">
                        {SERVICE_BY_CODE[l.service].name}
                      </div>
                      <div className="text-[11px] text-ink/50">
                        {SERVICE_BY_CODE[l.service].trackerCode}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <LineStatusPill status={l.status} />
                    </td>
                    <td className="px-3 py-3 text-xs text-ink/70">{l.case.mmrPageCount || "—"}</td>
                    <td className="px-3 py-3 text-xs">
                      <div>{usDate(l.case.dueAt)}</div>
                      {l.case.dueAt && <DueBadge dueAt={l.case.dueAt} status={l.case.status} />}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <Link
                        href={lineHref(l.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-pine px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald"
                      >
                        {as === "producer" && l.status === "NOT_STARTED"
                          ? "Acknowledge"
                          : as === "producer"
                            ? "Work on it"
                            : as === "reviewer"
                              ? "Review"
                              : "Audit"}
                        <ArrowRight size={12} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {(data?.done.length ?? 0) > 0 && (
        <div className={card}>
          <h3 className="mb-3 text-lg font-semibold text-pine">Recently moved on</h3>
          <ul className="divide-y divide-mint text-sm">
            {data!.done.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className="font-semibold text-pine">{l.case.caseNumber}</span>
                <span className="text-ink/70">{SERVICE_BY_CODE[l.service].name}</span>
                <LineStatusPill status={l.status} />
                <Link
                  href={lineHref(l.id)}
                  className="ml-auto text-xs font-semibold text-emerald hover:underline"
                >
                  Open
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
