import { getColorForKey } from "@/lib/utils/entity-color";
import { Tag } from "@/components/portal/tag";
import { withExportText } from "@/lib/utils/export-text";

function ColorPillImpl({
  colorKey,
  label,
  icon: Icon,
}: {
  colorKey: string;
  label: string;
  icon: React.ComponentType<{ size?: number }>;
}) {
  return (
    <Tag color={getColorForKey(colorKey)} icon={<Icon size={12} />}>
      {label}
    </Tag>
  );
}

/** Downloads: ColorPill exports as plain text. */
export const ColorPill = withExportText(ColorPillImpl, (p) => p.label);
