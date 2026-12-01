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
import { Button } from "@/components/portal/button";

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
    <details className="rounded-2xl border-[1.5px] border-pine/30 bg-white p-5">
      <summary className="cursor-pointer text-sm font-semibold text-pine">
        {t.label}{" "}
        {t.customized && (
          <span className="ml-2 rounded bg-gold/15 px-1.5 py-0.5 text-[10px] text-gold">
            customized
          </span>
        )}
      </summary>
      <div className="mt-4 space-y-3">
        <input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="w-full rounded-lg border-2 border-pine/20 px-3 py-2 text-sm"
        />
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={10}
          className="w-full rounded-lg border-2 border-pine/20 px-3 py-2 font-mono text-xs"
        />
        <div className="flex flex-wrap gap-1">
          {MERGE_FIELDS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setBody((b) => `${b}[${f}]`)}
              className="rounded bg-mint px-1.5 py-0.5 text-[11px] text-pine hover:bg-emerald hover:text-white"
            >
              [{f}]
            </button>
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

export default function EmailsPage() {
  const { data = [] } = useQuery({ queryKey: ["email-templates"], queryFn: fetchEmailTemplates });
  const [page, setPage] = useState(1);
  const { data: log } = useQuery({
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
      <div className="rounded-2xl border-[1.5px] border-pine/30 bg-white p-6">
        <h3 className="mb-3 text-lg font-semibold text-pine">Email log</h3>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-mint text-left font-bold uppercase tracking-wide text-ink/50">
              <th className="py-2">Sent</th>
              <th className="py-2">Case</th>
              <th className="py-2">Template</th>
              <th className="py-2">To</th>
              <th className="py-2">Subject</th>
              <th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {(log?.data ?? []).map((e) => (
              <tr key={e.id} className="border-b border-mint/60">
                <td className="py-1.5">{new Date(e.createdAt).toLocaleString()}</td>
                <td className="py-1.5">{e.case?.caseNumber ?? "—"}</td>
                <td className="py-1.5">{e.templateKey}</td>
                <td className="py-1.5">{e.to}</td>
                <td className="py-1.5">{e.subject}</td>
                <td className="py-1.5">{e.status.toLowerCase()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {log && log.total > 50 && (
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="secondary" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button
              variant="secondary"
              disabled={page * 50 >= log.total}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
