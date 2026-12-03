import { CaseStatusStepper } from "@/components/portal/case-status-stepper";
import type { CaseStatus } from "@/lib/types/portal";

export function CaseProgressCard({
  status,
  statusBeforeHold,
  onHoldReason,
}: {
  status: CaseStatus;
  statusBeforeHold?: CaseStatus | null;
  onHoldReason?: string | null;
}) {
  return (
    <div className="portal-card portal-card-pad">
      <h3 className="portal-label mb-5 text-emerald">Case journey</h3>
      <CaseStatusStepper
        status={status}
        statusBeforeHold={statusBeforeHold}
        onHoldReason={onHoldReason}
      />
    </div>
  );
}
