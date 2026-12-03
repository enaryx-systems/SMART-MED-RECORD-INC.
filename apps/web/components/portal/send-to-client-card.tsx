"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Paperclip,
  Receipt,
  Send,
  Upload,
} from "lucide-react";
import { ApiError, fetchDocuments, uploadDocument } from "@/lib/api/client";
import { sendToClient } from "@/lib/api/workflow";
import { Button, buttonClass } from "@/components/portal/button";
import { DataTable } from "@/components/portal/data-table";
import { Modal } from "@/components/portal/modal";
import { DownloadButtons } from "@/components/portal/download-buttons";
import { formatsFor } from "@/components/portal/services-panel";
import { lineHref } from "@/lib/auth/role-routes";
import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import { formatCents } from "@/lib/types/deliverable";
import type { Case, Invoice } from "@/lib/types/portal";
import { Tag } from "@/components/portal/tag";

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

/**
 * Everything the client will receive — the generated deliverables, extra
 * uploaded files and the invoice — and the one button that sends it all to
 * the client portal (with an email and an in-portal notification).
 */
export function SendToClientCard({ data, invoice }: { data: Case; invoice: Invoice | null }) {
  const qc = useQueryClient();
  const lines = data.lines ?? [];
  const sentAt = data.sentToClientAt ? new Date(data.sentToClientAt) : null;
  const { data: docs = [] } = useQuery({
    queryKey: ["documents", data.id],
    queryFn: () => fetchDocuments(data.id),
  });
  const files = docs.filter((d) => d.kind === "DELIVERABLE");
  const newFiles = files.filter((d) => !sentAt || new Date(d.createdAt) > sentAt);
  /** Where each service stands for the client: sent, saved but not sent, or empty. */
  const stateOf = (l: (typeof lines)[number]) => {
    const unsentDraft = !!l.draftSavedAt;
    const hasContent = l.service === "MMR" ? data.mmrPageCount > 0 : !!l.hasContent;
    if (sentAt && l.status === "RELEASED")
      return unsentDraft
        ? ({ key: "changed", label: "Edited · not sent", tone: "#B78A3D" } as const)
        : ({ key: "sent", label: "Sent", tone: "#00856F" } as const);
    return hasContent
      ? ({ key: "ready", label: "Ready to send", tone: "#2F7A69" } as const)
      : ({ key: "empty", label: "No content yet", tone: "#94A3A0" } as const);
  };
  const pending = lines.filter((l) => ["ready", "changed", "empty"].includes(stateOf(l).key));
  const empty = lines.filter((l) => stateOf(l).key === "empty");
  const closed = ["CLOSED", "CANCELED"].includes(data.status);

  const picker = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [uploadError, setUploadError] = useState("");
  const uploadAll = async (list: File[]) => {
    setUploadError("");
    setUploading(list.length);
    for (const f of list) {
      try {
        await uploadDocument(data.id, f);
      } catch (e) {
        setUploadError(e instanceof ApiError ? e.message : `Could not upload ${f.name}.`);
      }
      setUploading((n) => n - 1);
    }
    qc.invalidateQueries({ queryKey: ["documents", data.id] });
    qc.invalidateQueries({ queryKey: ["case-events", data.id] });
  };

  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const send = useMutation({
    mutationFn: () => sendToClient(data.id),
    onSuccess: () => {
      setConfirm(false);
      setDone(true);
      for (const key of [
        ["case", data.id],
        ["case-events", data.id],
        ["cases"],
        ["documents", data.id],
      ])
        qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Could not send to the client."),
  });

  const blockedReason = closed
    ? "This case is closed."
    : data.status === "ON_HOLD"
      ? "The case is on hold. Resume it first."
      : data.status === "DRAFT"
        ? "The case hasn't been submitted yet."
        : "";
  const nothingNew =
    !!sentAt &&
    newFiles.length === 0 &&
    !lines.some((l) => ["ready", "changed"].includes(stateOf(l).key));

  return (
    <div className="portal-card portal-card-pad">
      {/* heading + state */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="portal-section-title text-pine">Delivery to client</h3>
          <p className="mt-0.5 text-sm text-ink/60">
            The client sees nothing below until you send it. Sending publishes it to their portal,
            emails them and shows a notification.
          </p>
        </div>
        {sentAt ? (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald/10 px-3 py-1 text-xs font-semibold text-emerald">
            <CheckCircle2 size={14} /> Sent {when(sentAt.toISOString())}
          </span>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-gold/15 px-3 py-1 text-xs font-semibold text-gold">
            <Clock size={14} /> Not sent yet
          </span>
        )}
      </div>

      {/* generated deliverables */}
      <h4 className="portal-card-title mb-2 flex items-center gap-2 text-pine">
        <FileText size={15} /> Deliverables the client ordered
      </h4>
      <div className="mb-6">
        <DataTable
          embedded
          columns={[
            {
              key: "service",
              header: "Service",
              value: (l) => SERVICE_BY_CODE[l.service]?.name ?? l.service,
              render: (l) => (
                <span className="font-medium text-ink">
                  {SERVICE_BY_CODE[l.service]?.name ?? l.service}
                </span>
              ),
            },
            {
              key: "state",
              header: "Status",
              value: (l) => stateOf(l).label,
              filter: true,
              render: (l) => <Tag color={stateOf(l).tone}>{stateOf(l).label}</Tag>,
            },
            {
              key: "version",
              header: "Version",
              value: (l) => l.currentVersion || null,
              render: (l) => (l.currentVersion ? `v${l.currentVersion}` : "—"),
            },
            {
              key: "files",
              header: "Files",
              render: (l) => (
                <DownloadButtons lineId={l.id} formats={formatsFor(l.service)} compact />
              ),
            },
          ]}
          rows={lines}
          rowKey={(l) => l.id}
          emptyLabel="No services on this case."
          renderActions={(l) => (
            <Link href={lineHref(l.id)} className={buttonClass({ variant: "link", size: "sm" })}>
              Workspace <ArrowRight size={12} />
            </Link>
          )}
        />
      </div>

      {/* files + invoice */}
      <div className="mb-6 grid gap-6 border-t border-pine/10 pt-5 md:grid-cols-2 md:divide-x md:divide-pine/10">
        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <h4 className="portal-card-title flex items-center gap-2 text-pine">
              <Paperclip size={15} /> Additional files
            </h4>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (list.length) void uploadAll(list);
              }}
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={uploading > 0 || closed}
              onClick={() => picker.current?.click()}
            >
              <Upload size={13} /> {uploading > 0 ? `Uploading ${uploading}…` : "Upload file"}
            </Button>
          </div>
          {uploadError && <p className="mb-2 text-xs text-red-700">{uploadError}</p>}
          {files.length === 0 ? (
            <p className="text-xs text-ink/50">
              None yet — upload anything extra the client should receive.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {files.map((f) => {
                const isNew = !sentAt || new Date(f.createdAt) > sentAt;
                return (
                  <li key={f.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="truncate text-ink">{f.fileName}</span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-2xs font-semibold ${
                        isNew ? "bg-gold/15 text-gold" : "bg-emerald/10 text-emerald"
                      }`}
                    >
                      {isNew ? "Not sent" : "Sent"}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="md:pl-6">
          <h4 className="portal-card-title mb-2 flex items-center gap-2 text-pine">
            <Receipt size={15} /> Invoice
          </h4>
          {invoice ? (
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-ink">
                {invoice.number} · due {new Date(invoice.dueAt).toLocaleDateString()}
              </span>
              <span className="font-bold tabular-nums text-pine">
                {formatCents(invoice.amountCents)}
              </span>
            </div>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-gold">
              <AlertTriangle size={13} /> No invoice yet — the email will say one will follow.
            </p>
          )}
        </div>
      </div>

      {blockedReason && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-ink">
          <AlertTriangle size={17} className="mt-0.5 shrink-0 text-gold" />
          <div>
            <p className="font-semibold">Can&rsquo;t send yet — {blockedReason.toLowerCase()}</p>
          </div>
        </div>
      )}

      {/* action */}
      <div className="flex flex-col gap-3 border-t border-pine/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-ink/60">
          {blockedReason ||
            (nothingNew
              ? "Everything has been sent. Edit a deliverable or upload a file to send again."
              : sentAt
                ? `${pending.length - empty.length} updated deliverable${pending.length - empty.length === 1 ? "" : "s"} and ${newFiles.length} new file${newFiles.length === 1 ? "" : "s"} to send.`
                : empty.length > 0
                  ? `${empty.length} of ${lines.length} services have no content yet — they'll be sent empty.`
                  : "Ready to send.")}
          {done && (
            <span className="ml-2 font-semibold text-emerald">Sent — the client was emailed.</span>
          )}
        </p>
        <Button
          disabled={!!blockedReason || nothingNew}
          onClick={() => {
            setError("");
            setDone(false);
            setConfirm(true);
          }}
        >
          <Send size={15} /> {sentAt ? "Send updates to client" : "Send to client"}
        </Button>
      </div>

      <Modal
        open={confirm}
        onClose={() => !send.isPending && setConfirm(false)}
        title={`Send to ${data.organization?.name ?? "the client"}?`}
        footer={
          <>
            <Button variant="secondary" disabled={send.isPending} onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button disabled={send.isPending} onClick={() => send.mutate()}>
              <Send size={15} /> {send.isPending ? "Sending…" : "Send now"}
            </Button>
          </>
        }
      >
        <ul className="space-y-1 text-sm text-ink/75">
          <li>
            • {lines.length} deliverable{lines.length === 1 ? "" : "s"}
          </li>
          <li>
            • {newFiles.length} additional file{newFiles.length === 1 ? "" : "s"}
          </li>
          <li>• {invoice ? `Invoice ${invoice.number}` : "No invoice yet"}</li>
        </ul>
        <p className="mt-3 text-sm text-ink/70">
          They’ll appear in the client portal right away, and the client gets an email and a
          notification.
        </p>
        {empty.length > 0 && (
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-gold/10 p-3 text-sm text-ink">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-gold" />
            {empty.length} service{empty.length === 1 ? " has" : "s have"} no content yet:{" "}
            {empty.map((l) => SERVICE_BY_CODE[l.service]?.name ?? l.service).join(", ")}.
          </p>
        )}
        {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      </Modal>
    </div>
  );
}
