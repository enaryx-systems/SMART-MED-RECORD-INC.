"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { addLead, convertLead, fetchLeads, updateLead } from "@/lib/api/workflow";
import type { Lead } from "@/lib/types/deliverable";
import { PageHeader } from "@/components/portal/page-header";
import { Button } from "@/components/portal/button";

// Leads / CRM (SOP step 1): website demo requests land here; coordinators
// log calls and campaigns, then convert a lead into a client organization.

const STATUSES: Lead["status"][] = ["NEW", "CONTACTED", "CONVERTED", "LOST"];
const SOURCES = ["Website", "Mail campaign", "Phone", "Referral"];
const INPUT =
  "rounded-lg border border-pine/25 px-2 py-1.5 text-sm outline-none focus:border-emerald";

export default function LeadsPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({
    name: "",
    firm: "",
    email: "",
    phone: "",
    source: "Phone",
    message: "",
  });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const { data } = useQuery({
    queryKey: ["leads", status, search],
    queryFn: () => fetchLeads({ status, search }),
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["leads"] });
  const onError = (err: unknown) =>
    setError(err instanceof ApiError ? err.message : "Something went wrong.");

  const add = useMutation({
    mutationFn: () => addLead(Object.fromEntries(Object.entries(form).filter(([, v]) => v))),
    onSuccess: () => {
      setForm({ name: "", firm: "", email: "", phone: "", source: "Phone", message: "" });
      setError("");
      invalidate();
    },
    onError,
  });
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Pick<Lead, "status" | "notes">> }) =>
      updateLead(id, patch),
    onSuccess: invalidate,
    onError,
  });
  const convert = useMutation({
    mutationFn: (id: string) => convertLead(id),
    onSuccess: (org) => {
      setNotice(`Organization "${org.name}" created. Invite its users from Organizations.`);
      invalidate();
    },
    onError,
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Leads"
        description="Demo requests and prospects. Avoid duplicates — search before adding."
      />
      {notice && <p className="rounded-lg bg-mint/50 px-4 py-2 text-sm text-pine">{notice}</p>}
      {error && <p className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}

      <div className="rounded-2xl border-[1.5px] border-pine/30 bg-white p-5">
        <h3 className="mb-3 text-sm font-bold text-pine">Add a lead</h3>
        <div className="grid gap-2 sm:grid-cols-6">
          <input
            className={INPUT}
            placeholder="Name*"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <input
            className={INPUT}
            placeholder="Firm*"
            value={form.firm}
            onChange={(e) => setForm({ ...form, firm: e.target.value })}
          />
          <input
            className={INPUT}
            placeholder="Email*"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <input
            className={INPUT}
            placeholder="Phone"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <select
            className={INPUT}
            value={form.source}
            onChange={(e) => setForm({ ...form, source: e.target.value })}
          >
            {SOURCES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <Button
            size="md"
            disabled={!form.name || !form.firm || !form.email || add.isPending}
            onClick={() => add.mutate()}
          >
            <Plus size={14} /> Add
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <input
          className={`${INPUT} min-w-[16rem]`}
          placeholder="Search name, firm, email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className={INPUT} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.toLowerCase()}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-2xl border-[1.5px] border-pine/30 bg-white">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-mint text-left text-[11px] font-bold uppercase tracking-wide text-ink/50">
              {[
                "Date",
                "Name",
                "Firm",
                "Contact",
                "Source",
                "Practice area",
                "Status",
                "Notes",
                "",
              ].map((h) => (
                <th key={h} className="px-3 py-2">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(data?.data ?? []).map((l) => (
              <tr key={l.id} className="border-b border-mint/60 align-top">
                <td className="whitespace-nowrap px-3 py-2 text-xs">
                  {new Date(l.createdAt).toLocaleDateString()}
                </td>
                <td className="px-3 py-2 font-semibold">{l.name}</td>
                <td className="px-3 py-2">{l.firm}</td>
                <td className="px-3 py-2 text-xs">
                  {l.email}
                  <div className="text-ink/50">{l.phone}</div>
                </td>
                <td className="px-3 py-2 text-xs">{l.source}</td>
                <td className="px-3 py-2 text-xs">
                  {l.practiceArea}
                  {l.caseVolume && <div className="text-ink/50">{l.caseVolume}/mo</div>}
                </td>
                <td className="px-3 py-2">
                  <select
                    className={`${INPUT} text-xs`}
                    value={l.status}
                    disabled={l.status === "CONVERTED"}
                    onChange={(e) =>
                      update.mutate({
                        id: l.id,
                        patch: { status: e.target.value as Lead["status"] },
                      })
                    }
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s.toLowerCase()}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2">
                  <textarea
                    defaultValue={l.notes ?? l.message ?? ""}
                    rows={2}
                    onBlur={(e) =>
                      e.target.value !== (l.notes ?? l.message ?? "") &&
                      update.mutate({ id: l.id, patch: { notes: e.target.value } })
                    }
                    className={`${INPUT} w-56 text-xs`}
                  />
                </td>
                <td className="px-3 py-2">
                  {l.status !== "CONVERTED" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        window.confirm(`Create a client organization for ${l.firm}?`) &&
                        convert.mutate(l.id)
                      }
                    >
                      Convert to firm
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {data && data.data.length === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-ink/50">
                  No leads.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
