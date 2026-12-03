"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/client";
import {
  fetchEmailLog,
  fetchEmailTemplates,
  resetEmailTemplate,
  updateEmailTemplate,
} from "@/lib/api/workflow";
import type { EmailTemplate } from "@/lib/types/deliverable";
import { PageHeader } from "@/components/portal/page-header";
import { Button, Chip } from "@/components/portal/button";
import { DataTable, type DataTableColumn } from "@/components/portal/data-table";
import { Field, Input, Textarea } from "@/components/portal/form-field";

const MERGE_FIELDS = [
  "Client Name",
  "Firm Name",
  "Case Reference",
  "Portal Link",
  "Estimate Summary",
  "Staff Name",
  "Services",
  "EDD",
  "Invoice Number",
  "Amount Due",
  "Delivery Date",
  "Deliverable Names",
  "Missing Records Count",
  "Reason",
];

function TemplateEditor({ t }: { t: EmailTemplate }) {
  const queryClient = useQueryClient();
  const [subject, setSubject] = useState(t.subject);
  const [body, setBody] = useState(t.body);
  const [msg, setMsg] = useState("");
  const done = (list: EmailTemplate[]) => {
    queryClient.setQueryData(["email-templates"], list);
    setMsg("Saved.");
  };
  const save = useMutation({
    mutationFn: () => updateEmailTemplate(t.key, { subject, body }),
    onSuccess: done,
    onError: (e) => setMsg(e instanceof ApiError ? e.message : "Failed"),
  });
  const reset = useMutation({
    mutationFn: () => resetEmailTemplate(t.key),
    onSuccess: (list) => {
      setSubject(t.defaultSubject);
      setBody(t.defaultBody);
      done(list);
    },
  });
  return (
    <details className="portal-card portal-card-pad">
      <summary className="portal-card-title cursor-pointer text-pine">
        {t.label}{" "}
        {t.customized && (
          <span className="ml-2 rounded bg-gold/15 px-1.5 py-0.5 text-2xs text-gold">
            customized
          </span>
        )}
      </summary>
      <div className="mt-4 space-y-3">
        <Field label="Subject">
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label="Body">
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={10}
            className="font-mono !text-xs"
          />
        </Field>
        <div className="flex flex-wrap gap-1">
          {MERGE_FIELDS.map((f) => (
            <Chip key={f} onClick={() => setBody((b) => `${b}[${f}]`)}>
              [{f}]
            </Chip>
          ))}
        </div>
        <div className="flex items-center justify-end gap-2">
          {msg && <span className="text-xs text-ink/60">{msg}</span>}
          {t.customized && (
            <Button variant="ghost" onClick={() => reset.mutate()}>
              Reset to default
            </Button>
          )}
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            Save template
          </Button>
        </div>
      </div>
    </details>
  );
}

type LogEntry = NonNullable<Awaited<ReturnType<typeof fetchEmailLog>>>["data"][number];

const logColumns: DataTableColumn<LogEntry>[] = [
  {
    key: "sent",
    header: "Sent",
    value: (e) => e.createdAt,
    render: (e) => new Date(e.createdAt).toLocaleString(),
    className: "whitespace-nowrap",
  },
  {
    key: "case",
    header: "Case",
    value: (e) => e.case?.caseNumber ?? "",
    render: (e) => e.case?.caseNumber ?? "—",
  },
  {
    key: "template",
    header: "Template",
    value: (e) => e.templateKey,
    filter: true,
    render: (e) => e.templateKey,
  },
  { key: "to", header: "To", value: (e) => e.to, render: (e) => e.to },
  { key: "subject", header: "Subject", value: (e) => e.subject, render: (e) => e.subject },
  {
    key: "status",
    header: "Status",
    value: (e) => e.status.toLowerCase(),
    filter: true,
    render: (e) => e.status.toLowerCase(),
  },
];

export default function EmailsPage() {
  const { data = [] } = useQuery({ queryKey: ["email-templates"], queryFn: fetchEmailTemplates });
  const [page, setPage] = useState(1);
  const { data: log, isLoading: logLoading } = useQuery({
    queryKey: ["email-log", page],
    queryFn: () => fetchEmailLog(page),
  });
  return (
    <div className="space-y-6">
      <PageHeader
        title="Email templates"
        description="SOP emails A–E and the rest. Emails carry the case reference and a portal link — never record files."
      />
      <div className="space-y-3">
        {data.map((t) => (
          <TemplateEditor key={`${t.key}-${t.customized}`} t={t} />
        ))}
      </div>
      <DataTable
        title="Email log"
        columns={logColumns}
        rows={log?.data ?? []}
        rowKey={(e) => e.id}
        isLoading={logLoading}
        emptyLabel="No emails sent yet."
        page={log?.page ?? page}
        pageSize={log?.pageSize ?? 50}
        total={log?.total ?? 0}
        onPageChange={setPage}
        searchPlaceholder="Search this page…"
      />
    </div>
  );
}
