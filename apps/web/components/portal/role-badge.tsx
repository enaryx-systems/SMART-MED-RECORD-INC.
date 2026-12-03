import { Banknote, ClipboardCheck, ClipboardList, PenLine, ShieldCheck, User } from "lucide-react";
import { ROLE_LABEL, type Role } from "@/lib/types/portal";
import { withExportText } from "@/lib/utils/export-text";

// Every role gets its own designated color, distinct from the case-status
// palette (STATUS_COLOR in lib/types/portal.ts) so a role pill is never
// mistaken for a status pill in the same table.
const ROLE_STYLE: Record<
  Role,
  { bg: string; text: string; icon: React.ComponentType<{ size?: number }> }
> = {
  CLIENT: { bg: "bg-emerald/20", text: "text-emerald", icon: User },
  ADMIN: { bg: "bg-pine/20", text: "text-pine", icon: ShieldCheck },
  PRODUCER: { bg: "bg-[#2F6F9F]/15", text: "text-[#2F6F9F]", icon: PenLine },
  REVIEWER: { bg: "bg-gold/15", text: "text-gold", icon: ClipboardList },
  AUDITOR: { bg: "bg-[#8A3D5C]/15", text: "text-[#8A3D5C]", icon: ClipboardCheck },
  BILLING: { bg: "bg-[#7C5295]/20", text: "text-[#7C5295]", icon: Banknote },
};

function RoleBadgeImpl({ role }: { role: Role }) {
  const { bg, text, icon: Icon } = ROLE_STYLE[role];
  return (
    <span
      className={`inline-flex min-w-24 items-center justify-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${bg} ${text}`}
    >
      <Icon size={12} />
      {ROLE_LABEL[role]}
    </span>
  );
}

/** Downloads: RoleBadge exports as plain text. */
export const RoleBadge = withExportText(RoleBadgeImpl, (p) => ROLE_LABEL[p.role]);
