import {
  Ban,
  CheckCircle2,
  Clock,
  FileEdit,
  Loader,
  PauseCircle,
  type LucideIcon,
} from "lucide-react";
import type { CaseStats, CaseStatus } from "@/lib/types/portal";

/**
 * The client's view of case statuses: internal SOP stages are folded into a
 * few groups a law firm cares about. The sidebar links, the summary cards on
 * "All cases" and the table filter all read from this one list, so they can
 * never disagree. URL: /portal/cases?view=<key>.
 */
export interface CaseGroup {
  key: string;
  label: string;
  statuses: CaseStatus[];
  color: string;
  icon: LucideIcon;
}

export const CLIENT_CASE_GROUPS: CaseGroup[] = [
  { key: "draft", label: "Drafts", statuses: ["DRAFT"], color: "#94A3A0", icon: FileEdit },
  {
    key: "requested",
    label: "Records requested",
    statuses: ["RECORDS_REQUESTED"],
    color: "#7FA99B",
    icon: Clock,
  },
  {
    key: "progress",
    label: "In progress",
    statuses: [
      "RECORDS_RECEIVED",
      "AWAITING_APPROVAL",
      "APPROVED_ASSIGNED",
      "IN_PROCESSING",
      "UNDER_REVIEW",
      "FINAL_AUDIT",
    ],
    color: "#2F6F9F",
    icon: Loader,
  },
  {
    key: "delivered",
    label: "Delivered",
    statuses: ["DELIVERED", "FOLLOW_UP", "PAYMENT_PENDING", "CLOSED"],
    color: "#00856F",
    icon: CheckCircle2,
  },
  { key: "hold", label: "On hold", statuses: ["ON_HOLD"], color: "#B78A3D", icon: PauseCircle },
  { key: "canceled", label: "Canceled", statuses: ["CANCELED"], color: "#6B7568", icon: Ban },
];

export const caseGroupHref = (key?: string) =>
  key ? `/portal/cases?view=${key}` : "/portal/cases";

export function findCaseGroup(key: string | null | undefined) {
  return CLIENT_CASE_GROUPS.find((g) => g.key === key);
}

export function groupCount(group: CaseGroup, stats?: CaseStats) {
  return group.statuses.reduce((sum, s) => sum + (stats?.counts[s] ?? 0), 0);
}
