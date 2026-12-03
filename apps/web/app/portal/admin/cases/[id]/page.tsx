"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  assignCase,
  createInvoice,
  deleteInvoice,
  fetchCase,
  fetchInvoices,
  fetchReviewers,
  markInvoicePaid,
} from "@/lib/api/client";
import { PageHeader } from "@/components/portal/page-header";
import { CaseOverview } from "@/components/portal/case-overview";
import { CaseProgressCard } from "@/components/portal/case-progress-card";
import { CaseTrackerCard } from "@/components/portal/case-tracker-card";
import { DocumentList } from "@/components/portal/document-list";
import { CaseTimeline } from "@/components/portal/case-timeline";
import { InvoiceTable } from "@/components/portal/invoice-table";
import { InvoiceDetailModal } from "@/components/portal/invoice-detail-modal";
import { ConfirmModal } from "@/components/portal/confirm-modal";
import { Dropdown } from "@/components/ui/dropdown";
import { CaseInvoiceForm } from "@/components/portal/case-invoice-form";
import { SendToClientCard } from "@/components/portal/send-to-client-card";
import type { Invoice } from "@/lib/types/portal";
import { ServicesPanel } from "@/components/portal/services-panel";
import { EstimateBuilder } from "@/components/portal/estimate-card";
import { CaseActionsCard } from "@/components/portal/case-actions-card";
import { MissingRecordsCard } from "@/components/portal/missing-records-card";
import { CaseEmailLog } from "@/components/portal/case-email-log";
import { MmrButton } from "@/components/portal/mmr-split";
import { CaseSteps, type CaseStep } from "@/components/portal/case-steps";
import {
  AddServiceControl,
  deliverableSteps,
  recordSteps,
} from "@/components/portal/case-step-defs";
import { fetchCaseIndex } from "@/lib/api/indexing";

export default function AdminCaseDetailPage() {
  const params = useParams<{ id: string }>();
  const caseId = params.id;
  const queryClient = useQueryClient();
  const [invoicePage, setInvoicePage] = useState(1);
  const [markingId, setMarkingId] = useState<string | undefined>();
  const [viewing, setViewing] = useState<Invoice | null>(null);
  const [viewingEdit, setViewingEdit] = useState(false);
  const [deleting, setDeleting] = useState<Invoice | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["case", caseId],
    queryFn: () => fetchCase(caseId),
  });
  const { data: reviewers } = useQuery({ queryKey: ["reviewers"], queryFn: fetchReviewers });
  const { data: index } = useQuery({
    queryKey: ["case-index", caseId],
    queryFn: () => fetchCaseIndex(caseId),
    enabled: !!data && data.mmrPageCount > 0,
  });
  const { data: invoices } = useQuery({
    queryKey: ["invoices", "case", caseId, invoicePage],
    queryFn: () => fetchInvoices({ caseId, page: invoicePage, pageSize: 15 }),
  });

  function invalidateCase() {
    queryClient.invalidateQueries({ queryKey: ["case", caseId] });
    queryClient.invalidateQueries({ queryKey: ["case-events", caseId] });
    queryClient.invalidateQueries({ queryKey: ["cases"] });
  }

  function invalidateInvoices() {
    queryClient.invalidateQueries({ queryKey: ["invoices", "case", caseId] });
    queryClient.invalidateQueries({ queryKey: ["case-events", caseId] });
  }

  const assignMutation = useMutation({
    mutationFn: (reviewerId: string) => assignCase(caseId, reviewerId || null),
    onSuccess: invalidateCase,
  });

  const invoiceMutation = useMutation({
    mutationFn: (input: { description: string; amountCents: number; dueAt: string }) =>
      createInvoice({
        organizationId: data!.organizationId,
        dueAt: input.dueAt,
        lineItems: [{ caseId, description: input.description, amountCents: input.amountCents }],
      }),
    onSuccess: invalidateInvoices,
  });

  const payMutation = useMutation({
    mutationFn: (id: string) => {
      setMarkingId(id);
      return markInvoicePaid(id);
    },
    onSuccess: () => {
      setMarkingId(undefined);
      invalidateInvoices();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteInvoice(id),
    onSuccess: () => {
      setDeleting(null);
      invalidateInvoices();
    },
  });

  if (isLoading) return <p className="text-sm text-ink/50">Loading case…</p>;
  if (isError || !data) {
    return (
      <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
        Could not load this case.
      </p>
    );
  }

  const card = "portal-card portal-card-pad";
  const hasPaid = (invoices?.data ?? []).some((i) => i.status === "PAID");
  const hasInvoice = (invoices?.total ?? 0) > 0;

  const steps: CaseStep[] = [
    {
      id: "overview",
      group: "Case",
      title: "Case overview",
      hint: "Status, next action, the estimate, and who works on each service.",
      state: ["DRAFT", "RECORDS_REQUESTED", "RECORDS_RECEIVED"].includes(data.status)
        ? "todo"
        : "done",
      stateLabel: ["DRAFT", "RECORDS_REQUESTED", "RECORDS_RECEIVED"].includes(data.status)
        ? "Not started"
        : "Processing started",
      render: () => (
        <>
          <CaseProgressCard
            status={data.status}
            statusBeforeHold={data.statusBeforeHold}
            onHoldReason={data.onHoldReason}
          />
          <CaseActionsCard data={data} />
          {[
            "RECORDS_RECEIVED",
            "AWAITING_APPROVAL",
            "APPROVED_ASSIGNED",
            "IN_PROCESSING",
            "UNDER_REVIEW",
            "FINAL_AUDIT",
          ].includes(data.status) && <EstimateBuilder data={data} />}
          <ServicesPanel data={data} mode="admin" />
          <MissingRecordsCard caseId={caseId} mode="admin" />
          <CaseOverview data={data} showOrganization showAssignee showTracker />
          <div className="grid gap-6 xl:grid-cols-2">
            <CaseTrackerCard data={data} />
            <div className={card}>
              <h3 className="portal-label mb-3 text-emerald">Case-level reviewer (legacy)</h3>
              <Dropdown
                value={data.assignedReviewerId ?? ""}
                onChange={(v) => assignMutation.mutate(v)}
                options={[
                  { value: "", label: "Unassigned" },
                  ...(reviewers ?? []).map((r) => ({ value: r.id, label: r.name })),
                ]}
              />
              <p className="mt-2 text-xs text-ink/50">
                Per-service assignment above is the primary flow; this keeps older cases visible to
                a reviewer.
              </p>
            </div>
          </div>
        </>
      ),
    },
    ...recordSteps(data, index, !["CANCELED", "CLOSED"].includes(data.status)),
    ...deliverableSteps(data),
    {
      id: "billing",
      group: "Wrap-up",
      title: "Invoice & send to client",
      hint: "Bill the case, add any extra files, then send everything to the client portal.",
      state: data.sentToClientAt ? "done" : hasInvoice ? "progress" : "todo",
      stateLabel: data.sentToClientAt
        ? hasPaid
          ? "Sent · Paid"
          : "Sent"
        : hasInvoice
          ? "Invoiced · not sent"
          : "Not invoiced",
      render: () => (
        <>
          <div className={card}>
            <h3 className="portal-section-title mb-4 text-pine">Invoice</h3>
            {hasInvoice ? (
              <p className="mb-5 text-xs text-ink/50">
                This case already has an invoice — a case can only be billed once. Manage the amount
                below, or issue additional cases on a consolidated invoice from the Billing page.
              </p>
            ) : (
              <CaseInvoiceForm
                data={data}
                pending={invoiceMutation.isPending}
                onIssue={(input) => invoiceMutation.mutate(input)}
              />
            )}
            <div className="overflow-x-auto">
              <InvoiceTable
                invoices={invoices?.data ?? []}
                canManage
                page={invoices?.page ?? invoicePage}
                pageSize={invoices?.pageSize ?? 15}
                total={invoices?.total ?? 0}
                onPageChange={setInvoicePage}
                onView={(invoice, startEditing) => {
                  setViewing(invoice);
                  setViewingEdit(!!startEditing);
                }}
                onMarkPaid={(id) => payMutation.mutate(id)}
                markingId={markingId}
                onDelete={(invoice) => setDeleting(invoice)}
              />
            </div>
          </div>
          <SendToClientCard data={data} invoice={invoices?.data[0] ?? null} />
        </>
      ),
    },
    {
      id: "activity",
      group: "Wrap-up",
      title: "Case summary & activity",
      hint: "AI case summary, all case documents, emails sent and the full case timeline.",
      state: "info",
      render: () => (
        <>
          <DocumentList caseId={caseId} canUpload uploadLabel="Upload reviewed deliverable" />
          <CaseEmailLog caseId={caseId} />
          <CaseTimeline caseId={caseId} />
        </>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Case workspace"
        description={`${data.caseNumber} — ${data.matterName}`}
        actions={
          data.mmrPageCount > 0 ? (
            <MmrButton caseId={caseId} pageCount={data.mmrPageCount} label={data.caseNumber} />
          ) : undefined
        }
      />
      <CaseSteps
        steps={steps}
        storageKey={`admin:${caseId}`}
        asideFooter={<AddServiceControl data={data} />}
      />

      <InvoiceDetailModal
        invoice={viewing}
        canEdit
        initialEditing={viewingEdit}
        onClose={() => setViewing(null)}
      />
      <ConfirmModal
        open={!!deleting}
        title="Delete invoice?"
        description={`This permanently removes invoice ${deleting?.number}. This cannot be undone.`}
        confirmLabel="Delete"
        danger
        pending={deleteMutation.isPending}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
