"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  Calculator,
  ClipboardEdit,
  FilePenLine,
  FileUp,
  Layers,
  Mail,
  MessageSquare,
  PackageCheck,
  Receipt,
  RotateCcw,
  UserCog,
} from "lucide-react";
import { addCaseComment, fetchCaseEvents } from "@/lib/api/client";
import type { CaseEventType } from "@/lib/types/portal";
import { Button } from "@/components/portal/button";
import { Textarea } from "@/components/portal/form-field";

const ICONS: Record<CaseEventType, React.ComponentType<{ size?: number; className?: string }>> = {
  NOTE: MessageSquare,
  STATUS_CHANGE: ClipboardEdit,
  ASSIGNMENT: UserCog,
  DOCUMENT_UPLOADED: FileUp,
  INVOICE_ISSUED: Receipt,
  INVOICE_PAID: Receipt,
  INVOICE_UPDATED: FilePenLine,
  ESTIMATE_SENT: Calculator,
  APPROVAL: BadgeCheck,
  LINE_STATUS: Layers,
  RELEASE: PackageCheck,
  REVISION: RotateCcw,
  EMAIL_SENT: Mail,
};

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function CaseTimeline({ caseId }: { caseId: string }) {
  const queryClient = useQueryClient();
  const [comment, setComment] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["case-events", caseId],
    queryFn: () => fetchCaseEvents(caseId),
  });

  const mutation = useMutation({
    mutationFn: (body: string) => addCaseComment(caseId, body),
    onSuccess: () => {
      setComment("");
      queryClient.invalidateQueries({ queryKey: ["case-events", caseId] });
    },
  });

  return (
    <div className="portal-card portal-card-pad">
      <h3 className="portal-section-title mb-4 text-pine">Activity & comments</h3>

      <div className="space-y-4">
        {isLoading && <p className="text-sm text-ink/50">Loading timeline…</p>}
        {!isLoading && data?.length === 0 && (
          <p className="text-sm text-ink/50">No activity yet.</p>
        )}
        {data?.map((event) => {
          const Icon = ICONS[event.type];
          return (
            <div key={event.id} className="flex gap-3">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mint text-emerald">
                <Icon size={15} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-sm font-semibold text-ink">
                    {event.author?.name ?? "System"}
                  </span>
                  <span className="text-xs text-ink/45">{formatDateTime(event.createdAt)}</span>
                </div>
                {event.body && <p className="mt-0.5 text-sm text-ink/75">{event.body}</p>}
              </div>
            </div>
          );
        })}
      </div>

      <form
        className="mt-5 flex flex-col gap-2 border-t border-pine/10 pt-4 sm:flex-row sm:items-start"
        onSubmit={(e) => {
          e.preventDefault();
          if (comment.trim().length === 0) return;
          mutation.mutate(comment.trim());
        }}
      >
        <Textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Add a comment for this case…"
          aria-label="Comment"
          className="flex-1 resize-none"
        />
        <Button type="submit" disabled={mutation.isPending || comment.trim().length === 0}>
          {mutation.isPending ? "Posting…" : "Post"}
        </Button>
      </form>
    </div>
  );
}
