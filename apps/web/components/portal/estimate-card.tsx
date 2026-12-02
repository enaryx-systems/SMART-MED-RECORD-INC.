"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Calculator, Send, XCircle } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import {
  approveEstimate,
  declineEstimate,
  fetchSettings,
  saveEstimate,
  sendEstimate,
} from "@/lib/api/workflow";
import type { PortalSettings } from "@/lib/types/deliverable";
import { fetchCaseIndex } from "@/lib/api/indexing";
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

const round2 = (n: number) => Math.round(n * 100) / 100;
const safeDiv = (a: number, b: number) => (b > 0 ? a / b : 0);

/** Mirrors apps/api/src/modules/workflow/estimate.ts so the preview matches the saved estimate. */
function previewEstimate(
  f: {
    focusPages: number;
    nonFocusPages: number;
    handwrittenPages: number;
    poorQualityPages: number;
    analysisMinutes: number;
  },
  hourlyRateCents: number,
  rushPct: number,
  rates: PortalSettings["rates"],
) {
  const totalPages = f.focusPages + f.nonFocusPages;
  const reading =
    safeDiv(f.focusPages, rates.focusPagesPerHour) +
    safeDiv(f.nonFocusPages, rates.nonFocusPagesPerHour);
  const uplift =
    reading * safeDiv(f.handwrittenPages, totalPages) * (rates.handwrittenUpliftPct / 100) +
    reading * safeDiv(f.poorQualityPages, totalPages) * (rates.poorQualityUpliftPct / 100);
  const total = reading + uplift + f.analysisMinutes / 60;
  const band = rates.bandPct / 100;
  const hoursHigh = round2(total * (1 + band));
  return {
    totalPages,
    hoursLow: round2(total * (1 - band)),
    hoursHigh,
    priceCents: Math.round(hoursHigh * hourlyRateCents * (1 + rushPct / 100)),
  };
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
  const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: fetchSettings });
  const { data: index } = useQuery({
    queryKey: ["case-index", data.id],
    queryFn: () => fetchCaseIndex(data.id),
  });
  const fillFromIndex = () => {
    if (!index) return;
    const s = index.summary;
    setError("");
    setForm((f) => ({
      ...f,
      focusPages: s.focusPages,
      nonFocusPages: s.nonFocusPages,
      handwrittenPages: s.handwrittenPages,
      poorQualityPages: s.poorQualityPages,
    }));
  };
  const defaultRate = settings ? settings.hourlyRateCents / 100 : null;
  const rushPct = data.deliverySpeed === "EXPEDITED" ? (settings?.rushPct ?? 0) : 0;
  const preview = useMemo(
    () =>
      settings
        ? previewEstimate(
            form,
            form.hourlyRate > 0 ? Math.round(form.hourlyRate * 100) : settings.hourlyRateCents,
            rushPct,
            settings.rates,
          )
        : null,
    [form, settings, rushPct],
  );
  const lineCount = (data.lines ?? []).length;
  const savedMatches =
    !!data.estimate &&
    !!preview &&
    data.estimate.result.hoursHigh === preview.hoursHigh &&
    data.estimatePriceCents === preview.priceCents;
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
        {editable && index && index.entries.length > 0 && (
          <button
            type="button"
            onClick={fillFromIndex}
            className="ml-2 rounded-lg border border-pine/25 px-2.5 py-1 text-xs font-semibold text-pine hover:bg-mint"
            title="Focus, non-focus, handwritten and image-quality pages from the Indexing table"
          >
            Fill from index ({index.summary.totalPages} pages)
          </button>
        )}
        {data.estimateSentAt && (
          <span className="ml-auto rounded-full bg-gold/15 px-2.5 py-1 text-[11px] font-semibold text-gold">
            Sent {new Date(data.estimateSentAt).toLocaleDateString()}
          </span>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        {num("focusPages", "Focus pages", `${settings?.rates.focusPagesPerHour ?? 40} pages/hour`)}
        {num(
          "nonFocusPages",
          "Non-focus pages",
          `${settings?.rates.nonFocusPagesPerHour ?? 60} pages/hour`,
        )}
        {num("handwrittenPages", "Handwritten pages")}
        {num("poorQualityPages", "Poor-quality pages")}
        {num("issuesToReview", "Issues to review")}
        {num("analysisMinutes", "Analysis time (min)")}
        {num(
          "hourlyRate",
          "Hourly rate ($)",
          defaultRate != null
            ? `0 = default (${formatCents(defaultRate * 100)}/h)`
            : "0 = default rate",
        )}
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

      {preview && (
        <div className="mt-5 border-t border-mint pt-5">
          <div className="mb-3 flex items-center gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-emerald">
              Live estimate
            </h4>
            {savedMatches ? (
              <span className="rounded-full bg-emerald/15 px-2 py-0.5 text-[11px] font-semibold text-emerald">
                Saved
              </span>
            ) : (
              <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[11px] font-semibold text-gold">
                Not saved yet — click Save estimate
              </span>
            )}
            {rushPct > 0 && (
              <span className="text-[11px] text-ink/60">includes {rushPct}% rush</span>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              ["Total pages", String(preview.totalPages)],
              ["Estimated hours", `${preview.hoursLow} – ${preview.hoursHigh}`],
              ["Price", formatCents(preview.priceCents)],
              [
                "Expected delivery",
                data.dueAt && savedMatches ? usDate(data.dueAt) : "Set on save",
              ],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-mint/40 px-4 py-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-emerald">
                  {k}
                </div>
                <div className="mt-1 text-lg font-semibold text-pine">{v}</div>
              </div>
            ))}
          </div>
          {lineCount > 0 ? (
            <table className="mt-3 w-full text-xs">
              <tbody>
                {(data.lines ?? []).map((l) => (
                  <tr key={l.id} className="border-b border-mint/60 last:border-0">
                    <td className="py-1.5 font-semibold text-ink">
                      {SERVICE_BY_CODE[l.service].name}
                    </td>
                    <td className="py-1.5 text-ink/70">
                      {round2(preview.hoursLow / lineCount)}–{round2(preview.hoursHigh / lineCount)}{" "}
                      h
                    </td>
                    <td className="py-1.5 text-right text-ink/70">
                      {formatCents(Math.round(preview.priceCents / lineCount))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="mt-3 text-[11px] text-ink/50">
              This case has no catalog services, so it&rsquo;s priced as a whole.
            </p>
          )}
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
