"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BookOpen, FileStack, Pause, Play, PlayCircle, XCircle } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { cancelCase, generateMmr, holdCase, resumeCase, startProcessing } from "@/lib/api/workflow";
import { mmrHref } from "@/lib/auth/role-routes";
import type { Case } from "@/lib/types/portal";
import { Button } from "@/components/portal/button";

const card =
  "rounded-2xl border-[1.5px] border-pine/30 bg-white p-6 shadow-[0_16px_36px_rgba(0,69,58,0.16),0_4px_10px_rgba(0,69,58,0.08)]";

/** What the coordinator should do next at each SOP stage. */
export function nextStepFor(data: Case): string {
  const lines = data.lines ?? [];
  const unassigned = lines.filter((l) => !l.producerId || !l.reviewerId || !l.auditorId).length;
  switch (data.status) {
    case "RECORDS_REQUESTED":
      return "Waiting for the client to upload records.";
    case "RECORDS_RECEIVED":
      return data.mmrPageCount
        ? "Check intake, then prepare and send the estimate (step 6)."
        : "Generate the merged records (stamps every page), then prepare the estimate.";
    case "AWAITING_APPROVAL":
      return "Estimate sent. Waiting for the client's approval (control point).";
    case "APPROVED_ASSIGNED":
      return unassigned
        ? `Assign a producer, reviewer and final auditor to ${unassigned} service(s).`
        : "All services assigned. Processing starts when a producer acknowledges (or start it now).";
    case "IN_PROCESSING":
      return "Producers are working on the services.";
    case "UNDER_REVIEW":
      return "Services are with the MD reviewers.";
    case "FINAL_AUDIT":
      return "Final audit (QA checklist) before release.";
    case "DELIVERED":
      return "Delivered. The follow-up email and invoice go out after 7 days.";
    case "FOLLOW_UP":
    case "PAYMENT_PENDING":
      return "Waiting for payment. Marking the invoice paid closes the case.";
    case "ON_HOLD":
      return `On hold: ${data.onHoldReason ?? ""}`;
    default:
      return "";
  }
}

export function CaseActionsCard({ data }: { data: Case }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["case", data.id] });
    queryClient.invalidateQueries({ queryKey: ["case-events", data.id] });
    queryClient.invalidateQueries({ queryKey: ["cases"] });
  };
  const opts = {
    onSuccess: () => {
      setError("");
      invalidate();
    },
    onError: (err: unknown) =>
      setError(err instanceof ApiError ? err.message : "Something went wrong."),
  };
  const mmr = useMutation({
    mutationFn: () => generateMmr(data.id),
    ...opts,
    onSuccess: (r: { pageCount: number; skipped: string[] }) => {
      setError("");
      setNotice(
        `Merged records ready: ${r.pageCount} pages.${r.skipped.length ? ` Not merged (unsupported or unreadable): ${r.skipped.join(", ")}.` : ""}`,
      );
      invalidate();
    },
  });
  const hold = useMutation({ mutationFn: (reason: string) => holdCase(data.id, reason), ...opts });
  const resume = useMutation({ mutationFn: () => resumeCase(data.id), ...opts });
  const cancel = useMutation({
    mutationFn: (reason: string) => cancelCase(data.id, reason),
    ...opts,
  });
  const start = useMutation({ mutationFn: () => startProcessing(data.id), ...opts });

  const terminal = ["CLOSED", "CANCELED", "DRAFT"].includes(data.status);
  const holdable = [
    "RECORDS_REQUESTED",
    "RECORDS_RECEIVED",
    "AWAITING_APPROVAL",
    "APPROVED_ASSIGNED",
    "IN_PROCESSING",
    "UNDER_REVIEW",
    "FINAL_AUDIT",
  ].includes(data.status);

  return (
    <div className={card}>
      <h3 className="text-xs font-bold uppercase tracking-wide text-emerald">Next step</h3>
      <p className="mt-2 text-base font-semibold text-pine">
        {nextStepFor(data) || "No action needed."}
      </p>
      {notice && <p className="mt-2 rounded-lg bg-mint/50 px-3 py-2 text-xs text-pine">{notice}</p>}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      {!terminal && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="md"
            disabled={mmr.isPending}
            onClick={() => mmr.mutate()}
          >
            <FileStack size={14} />{" "}
            {mmr.isPending
              ? "Merging…"
              : data.mmrPageCount
                ? "Regenerate merged records"
                : "Generate merged records"}
          </Button>
          {data.mmrPageCount > 0 && (
            <Link href={mmrHref(data.id)}>
              <Button variant="secondary" size="md">
                <BookOpen size={14} /> View merged records ({data.mmrPageCount} pp.)
              </Button>
            </Link>
          )}
          {data.status === "APPROVED_ASSIGNED" && (
            <Button size="md" disabled={start.isPending} onClick={() => start.mutate()}>
              <PlayCircle size={14} /> Start processing
            </Button>
          )}
          {holdable && (
            <Button
              variant="secondary"
              size="md"
              onClick={() => {
                const reason = window.prompt(
                  "Reason for putting this case on hold (shared with the client):",
                );
                if (reason && reason.trim().length >= 3) hold.mutate(reason.trim());
              }}
            >
              <Pause size={14} /> Put on hold
            </Button>
          )}
          {data.status === "ON_HOLD" && (
            <Button size="md" onClick={() => resume.mutate()} disabled={resume.isPending}>
              <Play size={14} /> Resume
            </Button>
          )}
          {!["DELIVERED", "FOLLOW_UP", "PAYMENT_PENDING"].includes(data.status) && (
            <Button
              variant="ghost"
              size="md"
              onClick={() => {
                const reason = window.prompt("Reason for canceling this case:");
                if (reason && reason.trim().length >= 3) cancel.mutate(reason.trim());
              }}
            >
              <XCircle size={14} /> Cancel case
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
