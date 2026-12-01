import { LINE_STATUS_COLOR, LINE_STATUS_LABEL, type LineStatus } from "@/lib/types/portal";

export function LineStatusPill({ status }: { status: LineStatus }) {
  return (
    <span
      className="inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold text-white"
      style={{ backgroundColor: LINE_STATUS_COLOR[status] }}
    >
      {LINE_STATUS_LABEL[status]}
    </span>
  );
}
