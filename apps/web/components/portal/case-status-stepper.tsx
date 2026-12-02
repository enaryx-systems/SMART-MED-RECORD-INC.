import { Ban, PauseCircle } from "lucide-react";
import { Stepper } from "@/components/portal/stepper";
import type { CaseStatus } from "@/lib/types/portal";

// The SOP case journey (Medical Records Review SOP §1), condensed to the
// steps a client and staff member both recognise.
const STEPS = [
  { label: "Submitted" },
  { label: "Records received" },
  { label: "Estimate & approval" },
  { label: "Assigned" },
  { label: "Processing" },
  { label: "MD review" },
  { label: "Final audit" },
  { label: "Delivered" },
  { label: "Paid & closed" },
];

/** Index of the step currently in progress (earlier steps show as done). */
export function journeyStep(status: CaseStatus): number {
  switch (status) {
    case "DRAFT":
      return 0;
    case "RECORDS_REQUESTED":
      return 1;
    case "RECORDS_RECEIVED":
    case "AWAITING_APPROVAL":
      return 2;
    case "APPROVED_ASSIGNED":
      return 3;
    case "IN_PROCESSING":
      return 4;
    case "UNDER_REVIEW":
      return 5;
    case "FINAL_AUDIT":
      return 6;
    case "DELIVERED":
    case "FOLLOW_UP":
    case "PAYMENT_PENDING":
      return 8;
    case "CLOSED":
      return STEPS.length;
    default:
      return 0;
  }
}

export function CaseStatusStepper({
  status,
  statusBeforeHold,
  onHoldReason,
}: {
  status: CaseStatus;
  statusBeforeHold?: CaseStatus | null;
  onHoldReason?: string | null;
}) {
  if (status === "CANCELED") {
    return (
      <div className="flex items-center gap-2 rounded-xl border-2 border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
        <Ban size={16} />
        This case was canceled.
      </div>
    );
  }

  const held = status === "ON_HOLD";
  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <div className="min-w-[640px]">
          <Stepper
            steps={STEPS}
            current={journeyStep(held ? (statusBeforeHold ?? "RECORDS_RECEIVED") : status)}
          />
        </div>
      </div>
      {held && (
        <p className="mt-4 flex items-center justify-center gap-2 rounded-lg bg-gold/10 px-4 py-2 text-center text-xs font-semibold text-gold">
          <PauseCircle size={14} />
          On hold — processing is paused{onHoldReason ? `: ${onHoldReason}` : "."}
        </p>
      )}
    </div>
  );
}
