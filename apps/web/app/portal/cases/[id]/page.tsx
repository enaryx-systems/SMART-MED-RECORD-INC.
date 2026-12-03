"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { fetchCase } from "@/lib/api/client";
import { PageHeader } from "@/components/portal/page-header";
import { ServicesPanel } from "@/components/portal/services-panel";
import { IndexingCard } from "@/components/portal/indexing-card";
import { MmrButton } from "@/components/portal/mmr-split";

/**
 * Client case page — deliberately minimal: the services ordered (each "View"
 * opens that service's own page to read, comment, request a revision or
 * download) and the Indexing, which every case carries whether or not it was
 * ordered. Invoices live on the Billing page.
 */
export default function ClientCaseDetailPage() {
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
        title={data.matterName || "Case detail"}
        description={`${data.caseNumber} — open a service to read it, comment, request a revision or download.`}
        actions={
          data.mmrPageCount > 0 ? (
            <MmrButton caseId={caseId} pageCount={data.mmrPageCount} label={data.caseNumber} />
          ) : undefined
        }
      />
      <ServicesPanel data={data} mode="client" />
      {/* Indexing is part of every case — shown to the client even when not ordered. */}
      <IndexingCard caseId={caseId} editable={false} />
    </div>
  );
}
