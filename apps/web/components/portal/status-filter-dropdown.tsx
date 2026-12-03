"use client";

import { CASE_STATUSES, STATUS_LABEL, type CaseStatus } from "@/lib/types/portal";
import { Dropdown } from "@/components/ui/dropdown";

const OPTIONS = [
  { value: "", label: "All Cases" },
  ...CASE_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] })),
];

/** Case-status filter — the shared Dropdown with the status list. */
export function StatusFilterDropdown({
  value,
  onChange,
}: {
  value: CaseStatus | "";
  onChange: (value: CaseStatus | "") => void;
}) {
  return (
    <Dropdown
      aria-label="Filter by status"
      className="min-w-[170px]"
      value={value}
      onChange={(v) => onChange(v as CaseStatus | "")}
      options={OPTIONS}
      placeholder="All Cases"
    />
  );
}
