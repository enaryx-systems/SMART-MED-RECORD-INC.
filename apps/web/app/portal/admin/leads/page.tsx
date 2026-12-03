"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Plus, UserCheck, UserX } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { addLead, convertLead, fetchLeads, updateLead } from "@/lib/api/workflow";
import type { Lead } from "@/lib/types/deliverable";
import { PageHeader } from "@/components/portal/page-header";
import { Button } from "@/components/portal/button";
import { DataTable, type DataTableColumn } from "@/components/portal/data-table";
import { Field, FormCard, FormSection, Input, Textarea } from "@/components/portal/form-field";
import { SearchFilterBar } from "@/components/portal/search-filter-bar";
import { Dropdown } from "@/components/ui/dropdown";
import { RowMenu } from "@/components/portal/row-menu";
import { ApproveLeadModal } from "@/components/portal/approve-lead-modal";

// Leads / CRM (SOP step 1): website demo requests and portal access requests
// ("Portal registration") land here; coordinators verify them, then approve
// into a client login, convert to a firm only, or reject.

const STATUSES: Lead["status"][] = ["NEW", "CONTACTED", "CONVERTED", "LOST", "REJECTED"];
const REGISTRATION = "Portal registration";
const CLOSED: Lead["status"][] = ["CONVERTED", "REJECTED"];
const SOURCES = ["Website", "Mail campaign", "Phone", "Referral"];
const STATUS_OPTIONS = STATUSES.map((s) => ({
  value: s,
  label: s.charAt(0) + s.slice(1).toLowerCase(),
}));

export default function LeadsPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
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
  const [approving, setApproving] = useState<Lead | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["leads", status, search, page],
    queryFn: () => fetchLeads({ status, search, page }),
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

  const columns: DataTableColumn<Lead>[] = [
    {
      key: "createdAt",
      header: "Date",
      value: (l) => l.createdAt,
      render: (l) => new Date(l.createdAt).toLocaleDateString(),
      className: "whitespace-nowrap",
    },
    {
      key: "name",
      header: "Name",
      value: (l) => l.name,
      render: (l) => <span className="font-semibold text-ink">{l.name}</span>,
    },
    { key: "firm", header: "Firm", value: (l) => l.firm, render: (l) => l.firm },
    {
      key: "contact",
      header: "Contact",
      value: (l) => l.email,
      render: (l) => (
        <>
          {l.email}
          <div className="text-xs text-ink/50">{l.phone}</div>
        </>
      ),
    },
    {
      key: "source",
      header: "Source",
      value: (l) => l.source,
      render: (l) =>
        l.source === REGISTRATION ? (
          <span className="whitespace-nowrap rounded-full bg-gold/15 px-2.5 py-1 text-xs font-semibold text-gold">
            Access request
          </span>
        ) : (
          l.source
        ),
    },
    {
      key: "practiceArea",
      header: "Practice area",
      value: (l) => l.practiceArea,
      render: (l) => (
        <>
          {l.practiceArea}
          {l.caseVolume && <div className="text-xs text-ink/50">{l.caseVolume}/mo</div>}
        </>
      ),
    },
    {
      key: "status",
      header: "Status",
      value: (l) => l.status,
      render: (l) => (
        <Dropdown
          size="sm"
          className="w-32"
          aria-label="Status"
          value={l.status}
          disabled={CLOSED.includes(l.status)}
          onChange={(v) => update.mutate({ id: l.id, patch: { status: v as Lead["status"] } })}
          options={STATUS_OPTIONS}
        />
      ),
    },
    {
      key: "notes",
      header: "Notes",
      value: (l) => l.notes ?? l.message ?? "",
      sortable: false,
      render: (l) => (
        <Textarea
          defaultValue={l.notes ?? l.message ?? ""}
          onBlur={(e) =>
            e.target.value !== (l.notes ?? l.message ?? "") &&
            update.mutate({ id: l.id, patch: { notes: e.target.value } })
          }
          className="w-56 !text-xs"
        />
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Leads"
        description="Demo requests, portal access requests and prospects. Verify a request, then approve it into a login or reject it."
      />
      {notice && <p className="rounded-lg bg-mint/50 px-4 py-2 text-sm text-pine">{notice}</p>}
      {error && <p className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}

      <FormCard
        title="Add a lead"
        actions={
          <Button
            disabled={!form.name || !form.firm || !form.email || add.isPending}
            onClick={() => add.mutate()}
          >
            <Plus size={14} /> Add lead
          </Button>
        }
      >
        <FormSection columns={4}>
          <Field label="Name" htmlFor="lead-name" required>
            <Input
              id="lead-name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </Field>
          <Field label="Firm" htmlFor="lead-firm" required>
            <Input
              id="lead-firm"
              value={form.firm}
              onChange={(e) => setForm({ ...form, firm: e.target.value })}
            />
          </Field>
          <Field label="Email" htmlFor="lead-email" required>
            <Input
              id="lead-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </Field>
          <Field label="Phone" htmlFor="lead-phone">
            <Input
              id="lead-phone"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </Field>
          <Field label="Source" htmlFor="lead-source">
            <Dropdown
              id="lead-source"
              value={form.source}
              onChange={(source) => setForm({ ...form, source })}
              options={SOURCES.map((s) => ({ value: s, label: s }))}
            />
          </Field>
        </FormSection>
      </FormCard>

      <DataTable
        title="All leads"
        columns={columns}
        rows={data?.data ?? []}
        rowKey={(l) => l.id}
        isLoading={isLoading}
        emptyLabel="No leads."
        page={data?.page ?? page}
        pageSize={data?.pageSize ?? 20}
        total={data?.total ?? 0}
        onPageChange={setPage}
        toolbar={
          <SearchFilterBar
            search={search}
            onSearchChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search name, firm, email…"
            className="w-full sm:w-72 sm:min-w-0"
            columns={[
              {
                key: "status",
                label: "Status",
                dotColor: "#00453A",
                value: status,
                onChange: (v) => {
                  setStatus(v);
                  setPage(1);
                },
                options: [{ value: "", label: "All statuses" }, ...STATUS_OPTIONS],
              },
            ]}
          />
        }
        renderActions={(l) =>
          !CLOSED.includes(l.status) && (
            <RowMenu
              label={`Actions for ${l.name}`}
              items={[
                {
                  label: "Approve & create login",
                  icon: UserCheck,
                  onClick: () => setApproving(l),
                },
                {
                  label: "Convert to firm only",
                  icon: Building2,
                  onClick: () =>
                    window.confirm(`Create a client organization for ${l.firm} (no login)?`) &&
                    convert.mutate(l.id),
                },
                {
                  label: "Reject",
                  icon: UserX,
                  danger: true,
                  onClick: () =>
                    window.confirm(`Reject ${l.name} (${l.firm})? No account will be created.`) &&
                    update.mutate({ id: l.id, patch: { status: "REJECTED" } }),
                },
              ]}
            />
          )
        }
      />

      {approving && (
        <ApproveLeadModal
          lead={approving}
          onClose={() => setApproving(null)}
          onDone={() => {
            setError("");
            invalidate();
            queryClient.invalidateQueries({ queryKey: ["organization-options"] });
          }}
        />
      )}
    </div>
  );
}
