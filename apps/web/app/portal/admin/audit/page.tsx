"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { fetchAuditLog } from "@/lib/api/workflow";
import { ROLE_LABEL } from "@/lib/types/portal";
import { PageHeader } from "@/components/portal/page-header";
import { Button } from "@/components/portal/button";

// Audit log (Build Spec §14): who viewed, edited, downloaded, approved or
// released what, and when. Payload-free by design.

const FILTERS = [
  "",
  "case.",
  "estimate.",
  "line.",
  "deliverable.",
  "mmr.",
  "missing.",
  "lead.",
  "settings.",
];

export default function AuditPage() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const { data } = useQuery({
    queryKey: ["audit", page, action],
    queryFn: () => fetchAuditLog(page, action || undefined),
  });

  return (
    <div className="space-y-5">
      <PageHeader title="Audit log" description="Every security-relevant action on patient data." />
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => {
              setAction(f);
              setPage(1);
            }}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${action === f ? "bg-pine text-white" : "bg-white text-pine hover:bg-mint"}`}
          >
            {f ? f.replace(".", "") : "all"}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto rounded-2xl border-[1.5px] border-pine/30 bg-white">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-mint text-left font-bold uppercase tracking-wide text-ink/50">
              {["Time", "Actor", "Role", "Action", "Target", "Case", "IP"].map((h) => (
                <th key={h} className="px-3 py-2">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(data?.data ?? []).map((a) => (
              <tr key={a.id} className="border-b border-mint/60">
                <td className="whitespace-nowrap px-3 py-1.5">
                  {new Date(a.createdAt).toLocaleString()}
                </td>
                <td className="px-3 py-1.5">{a.actor?.name ?? "system"}</td>
                <td className="px-3 py-1.5">{a.actor ? ROLE_LABEL[a.actor.role] : ""}</td>
                <td className="px-3 py-1.5 font-mono">{a.action}</td>
                <td className="px-3 py-1.5">{a.target ?? ""}</td>
                <td className="px-3 py-1.5">
                  {a.caseId && (
                    <Link
                      href={`/portal/admin/cases/${a.caseId}`}
                      className="text-emerald hover:underline"
                    >
                      open
                    </Link>
                  )}
                </td>
                <td className="px-3 py-1.5 text-ink/50">{a.ip ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <span className="text-ink/60">{data.total} entries</span>
          <Button variant="secondary" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <Button
            variant="secondary"
            disabled={page * 50 >= data.total}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
