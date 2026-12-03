import { FormCard } from "@/components/portal/form-field";
import { Dropzone } from "@/components/portal/dropzone";

export function StepUploadRecords({
  files,
  onAdd,
  onRemove,
}: {
  files: File[];
  onAdd: (files: File[]) => void;
  onRemove: (index: number) => void;
}) {
  return (
    <FormCard
      title="Upload records"
      description="Upload supporting records for this case. You can also add these later."
    >
      <Dropzone files={files} onAdd={onAdd} onRemove={onRemove} />
    </FormCard>
  );
}
