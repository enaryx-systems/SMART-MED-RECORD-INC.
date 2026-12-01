"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { fetchCase } from "@/lib/api/client";
import { mmrHref } from "@/lib/auth/role-routes";
import { PageHeader } from "@/components/portal/page-header";
import { CaseOverview } from "@/components/portal/case-overview";
import { CaseSummaryCard } from "@/components/portal/case-summary-card";
import { CaseProgressCard } from "@/components/portal/case-progress-card";
import { ServicesPanel } from "@/components/portal/services-panel";
import { MissingRecordsCard } from "@/components/portal/missing-records-card";
import { DocumentList } from "@/components/portal/document-list";
import { CaseTimeline } from "@/components/portal/case-timeline";

/** Case page for producers, reviewers and auditors (their assigned cases). */
export function StaffCaseView() {
  const params = useParams<{ id: string }>();
  const caseId = params.id;
  const { data, isLoading, isError } = useQuery({
    queryKey: ["case", caseId],
    queryFn: () => fetchCase(caseId),
  });

  if (isLoading) return <p className="text-sm text-ink/50">Loading case…</p>;
  if (isError || !data) {
    return (
      <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
        Could not load this case.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${data.caseNumber} — ${data.matterName}`}
        description="Open a service's workspace to produce, review or audit it."
        actions={
          data.mmrPageCount > 0 ? (
            <Link
              href={mmrHref(caseId)}
              className="rounded-lg border-2 border-pine/25 bg-white px-4 py-2 text-sm font-semibold text-pine hover:bg-mint/60"
            >
              Merged records ({data.mmrPageCount} pages)
            </Link>
          ) : undefined
        }
      />
      <CaseProgressCard
        status={data.status}
        statusBeforeHold={data.statusBeforeHold}
        onHoldReason={data.onHoldReason}
      />
      <ServicesPanel data={data} mode="staff" />
      <MissingRecordsCard caseId={caseId} mode="staff" />
      <CaseOverview data={data} showOrganization />
      <CaseSummaryCard caseId={caseId} canGenerate />
      <DocumentList caseId={caseId} canUpload={false} canManageExtraction />
      <CaseTimeline caseId={caseId} />
    </div>
  );
}
