"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { fetchCases } from "@/lib/api/client";
import { fetchStaffOptions } from "@/lib/api/workflow";
import { lineHref } from "@/lib/auth/role-routes";
import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import { ROLE_LABEL, type LineStatus } from "@/lib/types/portal";
import { usDate } from "@/lib/types/deliverable";
import { PageHeader } from "@/components/portal/page-header";

// Workload board (Build Spec §7.4.6): every open service as a card in its
// production stage, plus each person's open load.

const COLUMNS: { title: string; statuses: LineStatus[] }[] = [
  { title: "To acknowledge", statuses: ["NOT_STARTED"] },
  {
    title: "In production",
    statuses: ["IN_PRODUCTION", "RETURNED", "REVISION_REQUESTED", "NEEDS_UPDATE"],
  },
  { title: "MD review", statuses: ["UNDER_REVIEW"] },
  { title: "Final audit", statuses: ["FINAL_AUDIT"] },
];

export default function WorkloadPage() {
  const { data } = useQuery({
    queryKey: ["cases", "workload"],
    queryFn: () =>
      fetchCases({
        status: [
          "APPROVED_ASSIGNED",
          "IN_PROCESSING",
          "UNDER_REVIEW",
          "FINAL_AUDIT",
          "DELIVERED",
          "FOLLOW_UP",
        ],
        pageSize: 100,
        sortBy: "dueAt",
        sortDir: "asc",
      }),
  });
  const { data: staff = [] } = useQuery({
    queryKey: ["staff-options"],
    queryFn: fetchStaffOptions,
  });
  const lines = (data?.data ?? []).flatMap((c) => (c.lines ?? []).map((l) => ({ ...l, case: c })));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workload board"
        description="Open services by stage, oldest deadline first."
      />
      <div className="grid gap-4 lg:grid-cols-4">
        {COLUMNS.map((col) => {
          const items = lines.filter((l) => col.statuses.includes(l.status));
          return (
            <div key={col.title} className="rounded-2xl border border-pine/20 bg-white/80 p-3">
              <h3 className="mb-3 flex items-center justify-between text-xs font-bold uppercase tracking-wide text-pine">
                {col.title}{" "}
                <span className="rounded-full bg-mint px-2 py-0.5 text-pine">{items.length}</span>
              </h3>
              <div className="space-y-2">
                {items.map((l) => {
                  const overdue = l.case.dueAt && new Date(l.case.dueAt) < new Date();
                  return (
                    <Link
                      key={l.id}
                      href={lineHref(l.id)}
                      className={`block rounded-xl border bg-white p-3 text-xs shadow-sm hover:border-emerald ${overdue ? "border-red-300" : "border-pine/15"}`}
                    >
                      <div className="font-semibold text-pine">
                        {SERVICE_BY_CODE[l.service].name}
                      </div>
                      <div className="text-ink/60">
                        {l.case.caseNumber} · {l.case.matterName}
                      </div>
                      <div className="mt-1 flex justify-between text-[11px]">
                        <span className="text-ink/50">
                          {col.title === "MD review"
                            ? l.reviewer?.name
                            : col.title === "Final audit"
                              ? l.auditor?.name
                              : (l.producer?.name ?? "Unassigned")}
                        </span>
                        <span className={overdue ? "font-semibold text-red-600" : "text-ink/50"}>
                          EDD {usDate(l.case.dueAt)}
                        </span>
                      </div>
                    </Link>
                  );
                })}
                {items.length === 0 && (
                  <p className="py-4 text-center text-xs text-ink/40">Empty</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="rounded-2xl border-[1.5px] border-pine/30 bg-white p-6">
        <h3 className="mb-3 text-lg font-semibold text-pine">Team load</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-mint text-left text-[11px] font-bold uppercase tracking-wide text-ink/50">
              <th className="py-2">Name</th>
              <th className="py-2">Role</th>
              <th className="py-2">Open services</th>
              <th className="py-2">Est. hours (high)</th>
            </tr>
          </thead>
          <tbody>
            {staff.map((s) => (
              <tr key={s.id} className="border-b border-mint/60">
                <td className="py-2 font-semibold text-ink">{s.name}</td>
                <td className="py-2 text-ink/70">{ROLE_LABEL[s.role]}</td>
                <td className="py-2">{s.load.lines}</td>
                <td className="py-2">{Math.round(s.load.hours * 10) / 10}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
