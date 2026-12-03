"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { fetchCase } from "@/lib/api/client";
import { fetchCaseIndex } from "@/lib/api/indexing";
import { MmrButton } from "@/components/portal/mmr-split";
import { PageHeader } from "@/components/portal/page-header";
import { CaseOverview } from "@/components/portal/case-overview";
import { CaseProgressCard } from "@/components/portal/case-progress-card";
import { ServicesPanel } from "@/components/portal/services-panel";
import { MissingRecordsCard } from "@/components/portal/missing-records-card";
import { DocumentList } from "@/components/portal/document-list";
import { CaseTimeline } from "@/components/portal/case-timeline";
import { CaseSteps, type CaseStep } from "@/components/portal/case-steps";
import { deliverableSteps, recordSteps } from "@/components/portal/case-step-defs";

/**
 * Case page for producers, reviewers and auditors (their assigned cases), as
 * the same step-by-step checklist as the coordinator's workspace.
 */
export function StaffCaseView() {
  const params = useParams<{ id: string }>();
  const caseId = params.id;
  const { data, isLoading, isError } = useQuery({
    queryKey: ["case", caseId],
    queryFn: () => fetchCase(caseId),
  });
  const { data: index } = useQuery({
    queryKey: ["case-index", caseId],
    queryFn: () => fetchCaseIndex(caseId),
    enabled: !!data && data.mmrPageCount > 0,
  });

  if (isLoading) return <p className="text-sm text-ink/50">Loading case…</p>;
  if (isError || !data) {
    return (
      <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
        Could not load this case.
      </p>
    );
  }

  const steps: CaseStep[] = [
    {
      id: "overview",
      group: "Case",
      title: "Case overview",
      hint: "Where the case stands and which services you're assigned to.",
      state: "info",
      render: () => (
        <>
          <CaseProgressCard
            status={data.status}
            statusBeforeHold={data.statusBeforeHold}
            onHoldReason={data.onHoldReason}
          />
          <ServicesPanel data={data} mode="staff" />
          <MissingRecordsCard caseId={caseId} mode="staff" />
          <CaseOverview data={data} showOrganization />
        </>
      ),
    },
    ...recordSteps(data, index, !["CANCELED", "CLOSED"].includes(data.status)),
    ...deliverableSteps(data),
    {
      id: "activity",
      group: "Wrap-up",
      title: "Documents & activity",
      hint: "Uploaded documents, the AI case summary and the case timeline.",
      state: "info",
      render: () => (
        <>
          <DocumentList caseId={caseId} canUpload={false} />
          <CaseTimeline caseId={caseId} />
        </>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${data.caseNumber} — ${data.matterName}`}
        description="Work through each service the client ordered — the checklist ticks off as they're completed."
        actions={
          data.mmrPageCount > 0 ? (
            <MmrButton caseId={caseId} pageCount={data.mmrPageCount} label={data.caseNumber} />
          ) : undefined
        }
      />
      <CaseSteps steps={steps} storageKey={`staff:${caseId}`} />
    </div>
  );
}
