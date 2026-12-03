"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { addServiceToCase } from "@/lib/api/workflow";
import type { CaseIndex } from "@/lib/api/indexing";
import { SERVICE_BY_CODE, SERVICE_CATALOG } from "@/lib/data/service-catalog";
import { LINE_STATUS_LABEL, type Case, type LineStatus } from "@/lib/types/portal";
import { IndexingCard } from "@/components/portal/indexing-card";
import { MmrCard } from "@/components/portal/mmr-card";
import { ServiceCard } from "@/components/portal/chronology-card";
import type { CaseStep, StepState } from "@/components/portal/case-steps";
import { Dropdown } from "@/components/ui/dropdown";
import { Button } from "@/components/portal/button";

// The steps every case workspace shares: merged records, indexing, and one
// page per service the client ordered (in order of the order form).

/** Records-dependent steps stay locked until the records arrive. */
export const recordsOpen = (c: Case) => !["DRAFT", "RECORDS_REQUESTED"].includes(c.status);

/** Checklist state of a service from its SOP status. */
export function lineState(status: LineStatus): StepState {
  if (status === "RELEASED") return "done";
  if (status === "UNDER_REVIEW" || status === "FINAL_AUDIT") return "review";
  if (status === "NOT_STARTED") return "todo";
  return "progress"; // in production, returned, revision requested, needs update
}

export function recordSteps(
  data: Case,
  index: CaseIndex | undefined,
  indexEditable: boolean,
): CaseStep[] {
  const open = recordsOpen(data);
  const entries = index?.entries.length ?? 0;
  const unindexed = index?.summary.unindexedCount ?? 0;
  return [
    {
      id: "mmr",
      group: "Records",
      title: "Merged medical records",
      hint: "Every upload merged in order of receipt, pages stamped 001, 002 …",
      state: !open ? "locked" : data.mmrPageCount > 0 ? "done" : "todo",
      stateLabel: data.mmrPageCount > 0 ? `${data.mmrPageCount} pages` : undefined,
      render: () => <MmrCard data={data} />,
    },
    {
      id: "indexing",
      group: "Records",
      title: "Indexing",
      hint: "Date, provider and document type for every page — the deliverables are drafted from it.",
      state: !open
        ? "locked"
        : data.mmrPageCount > 0 && entries > 0 && unindexed === 0
          ? "done"
          : entries > 0
            ? "progress"
            : "todo",
      stateLabel:
        entries > 0 ? (unindexed > 0 ? `${unindexed} pages left` : `${entries} rows`) : undefined,
      render: () => <IndexingCard caseId={data.id} editable={indexEditable} />,
    },
  ];
}

/** One step per deliverable the client ordered (merged records and indexing have their own). */
export function deliverableSteps(data: Case): CaseStep[] {
  const open = recordsOpen(data);
  return (data.lines ?? [])
    .filter((l) => l.service !== "MMR" && l.service !== "IDX")
    .map((l): CaseStep => ({
      id: l.service,
      group: "Client ordered",
      title: SERVICE_BY_CODE[l.service]?.name ?? l.service,
      hint: SERVICE_BY_CODE[l.service]?.description,
      state: open ? lineState(l.status) : "locked",
      stateLabel: open ? LINE_STATUS_LABEL[l.status] : undefined,
      render: () => <ServiceCard data={data} service={l.service} />,
    }));
}

/** Coordinator: add a deliverable the client didn't order (it becomes a new step). */
export function AddServiceControl({ data }: { data: Case }) {
  const queryClient = useQueryClient();
  const [service, setService] = useState("");
  const [error, setError] = useState("");
  const ordered = new Set((data.lines ?? []).map((l) => l.service));
  const options = SERVICE_CATALOG.filter((s) => !ordered.has(s.code));
  const add = useMutation({
    mutationFn: () => addServiceToCase(data.id, service),
    onSuccess: () => {
      setService("");
      setError("");
      queryClient.invalidateQueries({ queryKey: ["case", data.id] });
      queryClient.invalidateQueries({ queryKey: ["case-events", data.id] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Could not add it."),
  });
  if (!recordsOpen(data) || ["CLOSED", "CANCELED"].includes(data.status) || !options.length)
    return null;
  return (
    <div>
      <p className="portal-field-label">Add a deliverable</p>
      <div className="flex gap-2">
        <Dropdown
          value={service}
          onChange={setService}
          aria-label="Deliverable to add"
          className="min-w-0 flex-1"
          options={options.map((s) => ({ value: s.code, label: s.name }))}
          placeholder="Choose…"
        />
        <Button disabled={!service || add.isPending} onClick={() => add.mutate()}>
          <Plus size={14} /> {add.isPending ? "Adding…" : "Add"}
        </Button>
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
