"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Calculator, Send, XCircle } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { approveEstimate, declineEstimate, saveEstimate, sendEstimate } from "@/lib/api/workflow";
import type { Case } from "@/lib/types/portal";
import { formatCents, usDate } from "@/lib/types/deliverable";
import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import { Button } from "@/components/portal/button";

const card =
  "rounded-2xl border-[1.5px] border-pine/30 bg-white p-6 shadow-[0_16px_36px_rgba(0,69,58,0.16),0_4px_10px_rgba(0,69,58,0.08)]";

const NUM =
  "w-full rounded-lg border-2 border-pine/20 bg-white px-3 py-2 text-sm outline-none focus:border-emerald";

function Summary({ data }: { data: Case }) {
  const r = data.estimate?.result;
  if (!r) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      {[
        ["Total pages", String(r.totalPages)],
        ["Estimated hours", `${r.hoursLow} – ${r.hoursHigh}`],
        ["Price", formatCents(data.estimatePriceCents)],
        ["Expected delivery", usDate(data.dueAt)],
      ].map(([k, v]) => (
        <div key={k} className="rounded-xl bg-mint/40 px-4 py-3">
          <div className="text-[11px] font-bold uppercase tracking-wide text-emerald">{k}</div>
          <div className="mt-1 text-lg font-semibold text-pine">{v}</div>
        </div>
      ))}
      <div className="sm:col-span-4">
        <table className="w-full text-xs">
          <tbody>
            {(data.lines ?? []).map((l) => (
              <tr key={l.id} className="border-b border-mint/60 last:border-0">
                <td className="py-1.5 font-semibold text-ink">{SERVICE_BY_CODE[l.service].name}</td>
                <td className="py-1.5 text-ink/70">
                  {l.estHoursLow != null
                    ? `${Number(l.estHoursLow)}–${Number(l.estHoursHigh)} h`
                    : ""}
                </td>
                <td className="py-1.5 text-right text-ink/70">{formatCents(l.priceCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[11px] text-ink/50">
          Focus pages {data.estimate!.inputs.focusPages} · non-focus{" "}
          {data.estimate!.inputs.nonFocusPages} · handwritten {r.handwrittenPct}% · poor image
          quality {r.poorQualityPct}%
        </p>
      </div>
    </div>
  );
}

/** Coordinator: Estimate Calculator → save → send for approval (email B). */
export function EstimateBuilder({ data }: { data: Case }) {
  const queryClient = useQueryClient();
  const i = data.estimate?.inputs;
  const [form, setForm] = useState({
    focusPages: i?.focusPages ?? Math.max(0, data.mmrPageCount),
    nonFocusPages: i?.nonFocusPages ?? 0,
    handwrittenPages: i?.handwrittenPages ?? 0,
    poorQualityPages: i?.poorQualityPages ?? 0,
    issuesToReview: i?.issuesToReview ?? 1,
    analysisMinutes: i?.analysisMinutes ?? 60,
    hourlyRate: i ? i.hourlyRateCents / 100 : 0,
    comments: i?.comments ?? "",
  });
  const [error, setError] = useState("");
  useEffect(() => {
    if (!i && data.mmrPageCount)
      setForm((f) => ({ ...f, focusPages: f.focusPages || data.mmrPageCount }));
  }, [data.mmrPageCount, i]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["case", data.id] });
    queryClient.invalidateQueries({ queryKey: ["case-events", data.id] });
  };
  const onError = (err: unknown) =>
    setError(err instanceof ApiError ? err.message : "Something went wrong.");
  const save = useMutation({
    mutationFn: () =>
      saveEstimate(data.id, {
        focusPages: form.focusPages,
        nonFocusPages: form.nonFocusPages,
        handwrittenPages: form.handwrittenPages,
        poorQualityPages: form.poorQualityPages,
        issuesToReview: form.issuesToReview,
        analysisMinutes: form.analysisMinutes,
        hourlyRateCents: form.hourlyRate > 0 ? Math.round(form.hourlyRate * 100) : undefined,
        comments: form.comments || undefined,
      }),
    onSuccess: () => {
      setError("");
      invalidate();
    },
    onError,
  });
  const send = useMutation({
    mutationFn: () => sendEstimate(data.id),
    onSuccess: invalidate,
    onError,
  });

  const editable = data.status === "RECORDS_RECEIVED" || data.status === "AWAITING_APPROVAL";
  const num = (k: keyof typeof form, label: string, hint?: string) => (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-ink/70">{label}</span>
      <input
        type="number"
        min={0}
        value={form[k] as number}
        disabled={!editable}
        onChange={(e) => setForm((f) => ({ ...f, [k]: Number(e.target.value) || 0 }))}
        className={NUM}
      />
      {hint && <span className="mt-0.5 block text-[10px] text-ink/50">{hint}</span>}
    </label>
  );

  return (
    <div className={card}>
      <div className="mb-4 flex items-center gap-2">
        <Calculator size={18} className="text-emerald" />
        <h3 className="text-lg font-semibold text-pine">Estimate calculator</h3>
        {data.estimateSentAt && (
          <span className="ml-auto rounded-full bg-gold/15 px-2.5 py-1 text-[11px] font-semibold text-gold">
            Sent {new Date(data.estimateSentAt).toLocaleDateString()}
          </span>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        {num("focusPages", "Focus pages", "40 pages/hour by default")}
        {num("nonFocusPages", "Non-focus pages", "60 pages/hour by default")}
        {num("handwrittenPages", "Handwritten pages")}
        {num("poorQualityPages", "Poor-quality pages")}
        {num("issuesToReview", "Issues to review")}
        {num("analysisMinutes", "Analysis time (min)")}
        {num("hourlyRate", "Hourly rate ($)", "Blank = price book default")}
        <div className="flex items-end text-[11px] text-ink/50">
          {data.mmrPageCount
            ? `Merged records: ${data.mmrPageCount} pages`
            : "Generate the merged records to auto-fill pages."}
        </div>
      </div>
      <label className="mt-3 block">
        <span className="mb-1 block text-xs font-semibold text-ink/70">Comments</span>
        <textarea
          rows={2}
          value={form.comments}
          disabled={!editable}
          onChange={(e) => setForm((f) => ({ ...f, comments: e.target.value }))}
          className={NUM}
        />
      </label>

      {data.estimate && (
        <div className="mt-5 border-t border-mint pt-5">
          <Summary data={data} />
        </div>
      )}

      {error && <p className="mt-3 text-xs text-red-600">{error}</p>}
      {editable && (
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            size="md"
            onClick={() => save.mutate()}
            disabled={save.isPending}
          >
            {save.isPending ? "Calculating…" : "Save estimate"}
          </Button>
          {data.status === "RECORDS_RECEIVED" && (
            <Button
              size="md"
              onClick={() => send.mutate()}
              disabled={!data.estimate || send.isPending}
            >
              <Send size={14} /> {send.isPending ? "Sending…" : "Send for client approval"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** Client (or coordinator on their behalf): approve or decline — SOP control point. */
export function EstimateApproval({ data, onBehalf = false }: { data: Case; onBehalf?: boolean }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["case", data.id] });
    queryClient.invalidateQueries({ queryKey: ["case-events", data.id] });
    queryClient.invalidateQueries({ queryKey: ["cases"] });
  };
  const onError = (err: unknown) =>
    setError(err instanceof ApiError ? err.message : "Something went wrong.");
  const approve = useMutation({
    mutationFn: () => approveEstimate(data.id),
    onSuccess: invalidate,
    onError,
  });
  const decline = useMutation({
    mutationFn: (reason: string) => declineEstimate(data.id, reason),
    onSuccess: invalidate,
    onError,
  });

  if (data.status !== "AWAITING_APPROVAL") {
    if (!data.approvedAt || !data.estimate) return null;
    return (
      <div className={`${card} flex items-center gap-3`}>
        <BadgeCheck className="text-emerald" />
        <p className="text-sm text-ink">
          Estimate approved on {new Date(data.approvedAt).toLocaleString()} —{" "}
          {formatCents(data.estimatePriceCents)} for {data.estimate.result.hoursLow}–
          {data.estimate.result.hoursHigh} hours.
        </p>
      </div>
    );
  }

  return (
    <div className={`${card} border-gold/60 ring-4 ring-gold/10`}>
      <h3 className="mb-1 text-lg font-semibold text-pine">
        {onBehalf ? "Awaiting the client's approval" : "Your approval is needed"}
      </h3>
      <p className="mb-5 text-sm text-ink/70">
        Review the pages, hours, price and expected delivery date. Work starts only after approval
        is recorded.
      </p>
      <Summary data={data} />
      {error && <p className="mt-3 text-xs text-red-600">{error}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        {!onBehalf && (
          <Button
            variant="secondary"
            size="md"
            disabled={decline.isPending}
            onClick={() => {
              const reason = window.prompt("Why are you declining this estimate?");
              if (reason && reason.trim().length >= 3) decline.mutate(reason.trim());
            }}
          >
            <XCircle size={14} /> Decline
          </Button>
        )}
        <Button
          size="md"
          disabled={approve.isPending}
          onClick={() => {
            if (
              !onBehalf ||
              window.confirm("Record approval on the client's behalf? This is logged.")
            )
              approve.mutate();
          }}
        >
          <BadgeCheck size={14} />{" "}
          {onBehalf ? "Approve on client's behalf" : "Approve & start work"}
        </Button>
      </div>
    </div>
  );
}
