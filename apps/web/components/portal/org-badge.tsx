import { Building2 } from "lucide-react";
import { ColorPill } from "@/components/portal/color-pill";
import { withExportText } from "@/lib/utils/export-text";

function OrgBadgeImpl({ id, name }: { id: string; name: string }) {
  return <ColorPill colorKey={id} label={name} icon={Building2} />;
}

/** Downloads: OrgBadge exports as plain text. */
export const OrgBadge = withExportText(OrgBadgeImpl, (p) => p.name);
