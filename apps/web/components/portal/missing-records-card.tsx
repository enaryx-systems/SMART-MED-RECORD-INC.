"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Send, Trash2 } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import {
  addMissingRecord,
  deleteMissingRecord,
  fetchMissingRecords,
  requestMissingRecords,
  updateMissingRecord,
} from "@/lib/api/workflow";
import { formatPdfRef, parsePdfRef, type MissingRecord } from "@/lib/types/deliverable";
import { Button, IconButton } from "@/components/portal/button";
import { Dropdown } from "@/components/ui/dropdown";
import { DataTable, type DataTableColumn } from "@/components/portal/data-table";
import { Input } from "@/components/portal/form-field";
import { Tag } from "@/components/portal/tag";

const STATUS_TONE: Record<MissingRecord["status"], string> = {
  OPEN: "#B78A3D",
  REQUESTED: "#2F6F9F",
  RECEIVED: "#00856F",
  DISMISSED: "#6B7568",
};

/**
 * The Delivery Mail's missing-records table, kept live on the case: staff
 * log items (Confirmatory/Probable), the firm sees them, uploads the records
 * and marks each one provided.
 */
export function MissingRecordsCard({
  caseId,
  mode,
}: {
  caseId: string;
  mode: "client" | "staff" | "admin";
}) {
  const queryClient = useQueryClient();
  const { data = [] } = useQuery({
    queryKey: ["missing", caseId],
    queryFn: () => fetchMissingRecords(caseId),
  });
  const [draft, setDraft] = useState({
    period: "",
    provider: "",
    needed: "",
    certainty: "PROBABLE" as MissingRecord["certainty"],
    statement: "",
    refs: "",
  });
  const [error, setError] = useState("");
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["missing", caseId] });
  const onError = (err: unknown) =>
    setError(err instanceof ApiError ? err.message : "Something went wrong.");

  const add = useMutation({
    mutationFn: () =>
      addMissingRecord(caseId, {
        period: draft.period,
        provider: draft.provider || undefined,
        needed: draft.needed,
        certainty: draft.certainty,
        statement: draft.statement || undefined,
        pageRefs: parsePdfRef(draft.refs),
      }),
    onSuccess: () => {
      setDraft({
        period: "",
        provider: "",
        needed: "",
        certainty: "PROBABLE",
        statement: "",
        refs: "",
      });
      setError("");
      invalidate();
    },
    onError,
  });
  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: MissingRecord["status"] }) =>
      updateMissingRecord(id, { status }),
    onSuccess: invalidate,
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteMissingRecord(id),
    onSuccess: invalidate,
    onError,
  });
  const request = useMutation({
    mutationFn: () => requestMissingRecords(caseId),
    onSuccess: invalidate,
    onError,
  });

  if (mode === "client" && data.length === 0) return null;
  const staff = mode !== "client";

  const columns: DataTableColumn<MissingRecord>[] = [
    { key: "period", header: "Date/Period", value: (m) => m.period, render: (m) => m.period },
    {
      key: "provider",
      header: "Provider/Facility",
      value: (m) => m.provider ?? "Unknown",
      filter: true,
      render: (m) => m.provider ?? "Unknown",
    },
    {
      key: "needed",
      header: "What records are needed",
      value: (m) => m.needed,
      render: (m) => m.needed,
    },
    {
      key: "certainty",
      header: "Confirmatory/Probable",
      value: (m) => (m.certainty === "CONFIRMATORY" ? "Confirmatory" : "Probable"),
      filter: true,
      render: (m) => (m.certainty === "CONFIRMATORY" ? "Confirmatory" : "Probable"),
    },
    {
      key: "statement",
      header: "Statement",
      value: (m) => m.statement ?? "",
      render: (m) => m.statement ?? "",
    },
    {
      key: "refs",
      header: "PDF Ref",
      value: (m) => formatPdfRef(m.pageRefs),
      render: (m) => <span className="text-[#000099]">{formatPdfRef(m.pageRefs) || "-"}</span>,
    },
    {
      key: "status",
      header: "Status",
      value: (m) => m.status.toLowerCase(),
      filter: true,
      render: (m) => (
        <Tag color={STATUS_TONE[m.status]}>
          {m.status.charAt(0) + m.status.slice(1).toLowerCase()}
        </Tag>
      ),
    },
  ];

  const cell = "px-2 py-2 align-top";
  const small = "!h-[30px] !px-2 !text-xs";
  const addRow = staff && (
    <tr>
      <td className={cell}>
        <Input
          className={small}
          aria-label="Date/Period"
          placeholder="06/16/2025"
          value={draft.period}
          onChange={(e) => setDraft({ ...draft, period: e.target.value })}
        />
      </td>
      <td className={cell}>
        <Input
          className={small}
          aria-label="Provider/Facility"
          placeholder="Unknown"
          value={draft.provider}
          onChange={(e) => setDraft({ ...draft, provider: e.target.value })}
        />
      </td>
      <td className={cell}>
        <Input
          className={small}
          aria-label="What records are needed"
          placeholder="Traffic Collision Report"
          value={draft.needed}
          onChange={(e) => setDraft({ ...draft, needed: e.target.value })}
        />
      </td>
      <td className={cell}>
        <Dropdown
          size="sm"
          aria-label="Certainty"
          value={draft.certainty}
          onChange={(v) => setDraft({ ...draft, certainty: v as MissingRecord["certainty"] })}
          options={[
            { value: "PROBABLE", label: "Probable" },
            { value: "CONFIRMATORY", label: "Confirmatory" },
          ]}
        />
      </td>
      <td className={cell}>
        <Input
          className={small}
          aria-label="Statement"
          value={draft.statement}
          onChange={(e) => setDraft({ ...draft, statement: e.target.value })}
        />
      </td>
      <td className={cell}>
        <Input
          className={small}
          aria-label="PDF Ref"
          placeholder="4-6"
          value={draft.refs}
          onChange={(e) => setDraft({ ...draft, refs: e.target.value })}
        />
      </td>
      <td colSpan={2} className={`${cell} text-right`}>
        <Button
          size="sm"
          disabled={!draft.period || draft.needed.length < 2 || add.isPending}
          onClick={() => add.mutate()}
        >
          <Plus size={12} /> Add
        </Button>
      </td>
    </tr>
  );

  // Phones: the same fields stacked, each with its heading.
  const label = "mb-1 block text-xs font-semibold text-ink/70";
  const addForm = staff && (
    <div className="space-y-3 p-4">
      <p className="text-sm font-semibold text-pine">Add a missing record</p>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className={label}>Date / period</span>
          <Input
            placeholder="06/16/2025"
            value={draft.period}
            onChange={(e) => setDraft({ ...draft, period: e.target.value })}
          />
        </label>
        <label className="block">
          <span className={label}>PDF ref</span>
          <Input
            placeholder="4-6"
            value={draft.refs}
            onChange={(e) => setDraft({ ...draft, refs: e.target.value })}
          />
        </label>
      </div>
      <label className="block">
        <span className={label}>Provider / facility</span>
        <Input
          placeholder="Unknown"
          value={draft.provider}
          onChange={(e) => setDraft({ ...draft, provider: e.target.value })}
        />
      </label>
      <label className="block">
        <span className={label}>What records are needed</span>
        <Input
          placeholder="Traffic Collision Report"
          value={draft.needed}
          onChange={(e) => setDraft({ ...draft, needed: e.target.value })}
        />
      </label>
      <div>
        <span className={label}>Certainty</span>
        <Dropdown
          aria-label="Certainty"
          value={draft.certainty}
          onChange={(v) => setDraft({ ...draft, certainty: v as MissingRecord["certainty"] })}
          options={[
            { value: "PROBABLE", label: "Probable" },
            { value: "CONFIRMATORY", label: "Confirmatory" },
          ]}
        />
      </div>
      <label className="block">
        <span className={label}>Statement</span>
        <Input
          value={draft.statement}
          onChange={(e) => setDraft({ ...draft, statement: e.target.value })}
        />
      </label>
      <Button
        className="w-full"
        disabled={!draft.period || draft.needed.length < 2 || add.isPending}
        onClick={() => add.mutate()}
      >
        <Plus size={14} /> {add.isPending ? "Adding…" : "Add missing record"}
      </Button>
    </div>
  );

  return (
    <div className="space-y-2">
      <DataTable
        title="Missing medical records"
        description={
          staff
            ? "Gaps found while processing. They appear in the Delivery Mail and on the client's case page."
            : "Please retrieve these records and upload them on this page; we'll revise the deliverables."
        }
        actions={
          mode === "admin" &&
          data.some((d) => d.status === "OPEN") && (
            <Button
              variant="secondary"
              onClick={() => request.mutate()}
              disabled={request.isPending}
            >
              <Send size={14} /> Request from client
            </Button>
          )
        }
        columns={columns}
        rows={data}
        rowKey={(m) => m.id}
        emptyLabel="No missing records."
        footerRow={addRow || undefined}
        mobileFooter={addForm || undefined}
        renderActions={(m) => (
          <span className="flex justify-end gap-2">
            {!staff && m.status !== "RECEIVED" && (
              <Button
                variant="link"
                size="sm"
                onClick={() => update.mutate({ id: m.id, status: "RECEIVED" })}
              >
                Mark provided
              </Button>
            )}
            {staff && (
              <span className="flex justify-end gap-2">
                <Dropdown
                  value={m.status}
                  size="sm"
                  className="w-32"
                  aria-label="Status"
                  onChange={(v) =>
                    update.mutate({ id: m.id, status: v as MissingRecord["status"] })
                  }
                  options={(["OPEN", "REQUESTED", "RECEIVED", "DISMISSED"] as const).map((s) => ({
                    value: s,
                    label: s.charAt(0) + s.slice(1).toLowerCase(),
                  }))}
                />
                <IconButton label="Delete" tone="danger" onClick={() => remove.mutate(m.id)}>
                  <Trash2 size={14} />
                </IconButton>
              </span>
            )}
          </span>
        )}
      />
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
