"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { Download, Flag } from "lucide-react";
import { fetchCases } from "@/lib/api/client";
import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import { CASE_STATUSES, STATUS_LABEL, type Case, type CaseStatus } from "@/lib/types/portal";
import { usDate } from "@/lib/types/deliverable";
import { PageHeader } from "@/components/portal/page-header";
import { StatusPill } from "@/components/portal/status-pill";
import { Button } from "@/components/portal/button";

// Case tracker (Build Spec §7.4.1): replaces the shared Google Sheet with the
// same columns, live from the portal.

const hours = (lo: string | null, hi: string | null) =>
  lo == null && hi == null
    ? ""
    : lo === hi || hi == null
      ? `${Number(lo)}`
      : `${Number(lo ?? 0)}-${Number(hi)}`;

function eddClass(c: Case) {
  if (
    !c.dueAt ||
    ["DELIVERED", "FOLLOW_UP", "PAYMENT_PENDING", "CLOSED", "CANCELED"].includes(c.status)
  )
    return "";
  const ms = new Date(c.dueAt).getTime() - Date.now();
  if (ms < 0) return "bg-red-50 font-semibold text-red-700";
  if (ms < 86_400_000) return "bg-gold/15 font-semibold text-gold";
  return "";
}

function row(c: Case) {
  const lines = c.lines ?? [];
  const people = [
    ...new Set(
      lines.flatMap((l) => [l.producer?.name, l.reviewer?.name, l.auditor?.name]).filter(Boolean),
    ),
  ];
  return {
    "Law Firm Name": c.organization?.name ?? "",
    "Received On": c.submittedAt ? usDate(c.submittedAt) : "",
    "Case Name": c.matterName,
    Pages: c.mmrPageCount || "",
    Services: lines.map((l) => SERVICE_BY_CODE[l.service].trackerCode).join(" + "),
    "Production Hrs": hours(c.prodHours, null),
    "Estimation Hrs": hours(c.estHoursLow, c.estHoursHigh),
    EDD: c.dueAt ? usDate(c.dueAt) : "",
    "Delivered Date": c.deliveredAt ? usDate(c.deliveredAt) : "",
    Status: STATUS_LABEL[c.status] + (c.isDuplicate ? " (Duplicate)" : ""),
    Assigned: people.join(", "),
    Reference: c.caseNumber,
  };
}

export default function TrackerPage() {
  const [status, setStatus] = useState<CaseStatus | "">("");
  const [search, setSearch] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [dupOnly, setDupOnly] = useState(false);
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ["cases", "tracker", status, search, page],
    queryFn: () =>
      fetchCases({
        status: status || undefined,
        search: search || undefined,
        page,
        pageSize: 100,
        sortBy: "createdAt",
        sortDir: "desc",
      }),
  });
  const cases = (data?.data ?? [])
    .filter((c) => c.status !== "DRAFT")
    .filter((c) => !overdueOnly || eddClass(c).includes("red"))
    .filter((c) => !dupOnly || c.isDuplicate);

  function exportXlsx() {
    const ws = XLSX.utils.json_to_sheet(cases.map(row));
    ws["!cols"] = [26, 12, 32, 8, 28, 10, 10, 12, 12, 18, 28, 12].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Case Tracker");
    XLSX.writeFile(wb, `Case Tracker ${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Case tracker"
        description="Every case with the tracker's columns — live, no spreadsheet to keep in sync."
        actions={
          <Button size="md" variant="secondary" onClick={exportXlsx}>
            <Download size={14} /> Export visible rows (XLSX)
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-pine/20 bg-white px-4 py-3 text-sm">
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search case name, number, patient, claim…"
          className="min-w-[16rem] flex-1 rounded-lg border border-pine/25 px-3 py-1.5 outline-none focus:border-emerald"
        />
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as CaseStatus | "");
            setPage(1);
          }}
          className="rounded-lg border border-pine/25 px-2 py-1.5"
        >
          <option value="">All statuses</option>
          {CASE_STATUSES.filter((s) => s !== "DRAFT").map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(e) => setOverdueOnly(e.target.checked)}
            className="accent-emerald"
          />
          Overdue only
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={dupOnly}
            onChange={(e) => setDupOnly(e.target.checked)}
            className="accent-emerald"
          />
          Duplicates only
        </label>
      </div>

      <div className="overflow-x-auto rounded-2xl border-[1.5px] border-pine/30 bg-white">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-[#BDD6EE] text-left font-bold uppercase tracking-wide text-ink">
            <tr>
              {[
                "Law Firm",
                "Received On",
                "Case Name",
                "Pages",
                "Services",
                "Prod. Hrs",
                "Est. Hrs",
                "EDD",
                "Delivered",
                "Status",
                "Assigned",
                "Reference",
              ].map((h) => (
                <th key={h} className="whitespace-nowrap px-3 py-2">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={12} className="px-3 py-6 text-center text-ink/50">
                  Loading…
                </td>
              </tr>
            )}
            {cases.map((c) => {
              const r = row(c);
              return (
                <tr key={c.id} className="border-b border-mint/60 align-top hover:bg-mint/20">
                  <td className="px-3 py-2">{r["Law Firm Name"]}</td>
                  <td className="whitespace-nowrap px-3 py-2">{r["Received On"]}</td>
                  <td className="px-3 py-2">
                    <Link
                      href={`/portal/admin/cases/${c.id}`}
                      className="font-semibold text-pine hover:underline"
                    >
                      {c.matterName}
                    </Link>
                  </td>
                  <td className="px-3 py-2">{r.Pages}</td>
                  <td className="px-3 py-2">{r.Services}</td>
                  <td className="px-3 py-2">{r["Production Hrs"]}</td>
                  <td className="px-3 py-2">{r["Estimation Hrs"]}</td>
                  <td className={`whitespace-nowrap px-3 py-2 ${eddClass(c)}`}>{r.EDD}</td>
                  <td className="whitespace-nowrap px-3 py-2">{r["Delivered Date"]}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <span className="inline-flex items-center gap-1">
                      <StatusPill status={c.status} />
                      {c.isDuplicate && (
                        <Flag size={13} className="text-red-600" aria-label="Duplicate" />
                      )}
                    </span>
                  </td>
                  <td className="px-3 py-2">{r.Assigned}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-ink/60">{c.caseNumber}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {data && data.total > 100 && (
        <div className="flex justify-end gap-2 text-sm">
          <Button variant="secondary" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span className="px-2 py-1">
            Page {page} of {Math.ceil(data.total / 100)}
          </span>
          <Button
            variant="secondary"
            disabled={page * 100 >= data.total}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
