import { STATUS_COLOR, STATUS_LABEL, type CaseStatus } from "@/lib/types/portal";
import { Tag } from "@/components/portal/tag";
import { withExportText } from "@/lib/utils/export-text";

function StatusPillImpl({ status }: { status: CaseStatus }) {
  return <Tag color={STATUS_COLOR[status]}>{STATUS_LABEL[status]}</Tag>;
}

/** Downloads: StatusPill exports as plain text. */
export const StatusPill = withExportText(StatusPillImpl, (p) => STATUS_LABEL[p.status]);
