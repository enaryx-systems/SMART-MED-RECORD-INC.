"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Calculator } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { fetchSettings, saveEstimate } from "@/lib/api/workflow";
import type { PortalSettings } from "@/lib/types/deliverable";
import { fetchCaseIndex } from "@/lib/api/indexing";
import type { Case } from "@/lib/types/portal";
import { formatCents, usDate } from "@/lib/types/deliverable";
import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import { Button } from "@/components/portal/button";
import { DataTable } from "@/components/portal/data-table";

const card = "portal-card portal-card-pad";

const NUM = "portal-input";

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
  // Internal pricing (no client approval step): editable until delivery.
  const editable = [
    "RECORDS_RECEIVED",
    "AWAITING_APPROVAL",
    "APPROVED_ASSIGNED",
    "IN_PROCESSING",
    "UNDER_REVIEW",
    "FINAL_AUDIT",
  ].includes(data.status);
  const num = (k: keyof typeof form, label: string, hint?: string) => (
    <label className="block">
      <span className="portal-field-label">{label}</span>
      <input
        type="number"
        min={0}
        value={form[k] as number}
        disabled={!editable}
        onChange={(e) => setForm((f) => ({ ...f, [k]: Number(e.target.value) || 0 }))}
        className={NUM}
      />
      {hint && <span className="mt-0.5 block text-2xs text-ink/50">{hint}</span>}
    </label>
  );

  return (
    <div className={card}>
      <div className="mb-4 flex items-center gap-2">
        <Calculator size={18} />
        <h3 className="portal-section-title text-pine">Estimate calculator</h3>
        {editable && index && index.entries.length > 0 && (
          <Button
            variant="secondary"
            size="sm"
            className="ml-2"
            onClick={fillFromIndex}
            title="Focus, non-focus, handwritten and image-quality pages from the Indexing table"
          >
            Fill from index ({index.summary.totalPages} pages)
          </Button>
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
        <div className="flex items-end text-xs text-ink/50">
          {data.mmrPageCount
            ? `Merged records: ${data.mmrPageCount} pages`
            : "Generate the merged records to auto-fill pages."}
        </div>
      </div>
      <label className="mt-3 block">
        <span className="portal-field-label">Comments</span>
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
            <h4 className="portal-label text-emerald">Live estimate</h4>
            {savedMatches ? (
              <span className="rounded-full bg-emerald/15 px-2 py-0.5 text-xs font-semibold text-emerald">
                Saved
              </span>
            ) : (
              <span className="rounded-full bg-gold/15 px-2 py-0.5 text-xs font-semibold text-gold">
                Not saved yet — click Save estimate
              </span>
            )}
            {rushPct > 0 && <span className="text-xs text-ink/60">includes {rushPct}% rush</span>}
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
                <div className="text-xs font-bold uppercase tracking-wide text-emerald">{k}</div>
                <div className="mt-1 text-lg font-semibold text-pine">{v}</div>
              </div>
            ))}
          </div>
          {lineCount > 0 ? (
            <div className="mt-3">
              <DataTable
                embedded
                exportable={false}
                columns={[
                  {
                    key: "service",
                    header: "Service",
                    value: (l) => SERVICE_BY_CODE[l.service].name,
                    render: (l) => (
                      <span className="font-semibold text-ink">
                        {SERVICE_BY_CODE[l.service].name}
                      </span>
                    ),
                  },
                  {
                    key: "hours",
                    header: "Hours",
                    render: () =>
                      `${round2(preview.hoursLow / lineCount)}–${round2(preview.hoursHigh / lineCount)} h`,
                  },
                  {
                    key: "price",
                    header: "Price",
                    align: "right",
                    render: () => formatCents(Math.round(preview.priceCents / lineCount)),
                  },
                ]}
                rows={data.lines ?? []}
                rowKey={(l) => l.id}
              />
            </div>
          ) : (
            <p className="mt-3 text-xs text-ink/50">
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
        </div>
      )}
    </div>
  );
}
