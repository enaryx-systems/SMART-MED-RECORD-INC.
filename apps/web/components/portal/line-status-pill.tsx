import { LINE_STATUS_COLOR, LINE_STATUS_LABEL, type LineStatus } from "@/lib/types/portal";
import { Tag } from "@/components/portal/tag";
import { withExportText } from "@/lib/utils/export-text";

function LineStatusPillImpl({ status }: { status: LineStatus }) {
  return <Tag color={LINE_STATUS_COLOR[status]}>{LINE_STATUS_LABEL[status]}</Tag>;
}

/** Downloads: LineStatusPill exports as plain text. */
export const LineStatusPill = withExportText(
  LineStatusPillImpl,
  (p) => LINE_STATUS_LABEL[p.status],
);
