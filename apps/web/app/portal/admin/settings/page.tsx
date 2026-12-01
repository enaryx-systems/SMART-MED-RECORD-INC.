"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/client";
import { fetchSettings, runSweep, updateSettings } from "@/lib/api/workflow";
import type { PortalSettings } from "@/lib/types/deliverable";
import { PageHeader } from "@/components/portal/page-header";
import { Button } from "@/components/portal/button";

// Rates & SLA (Build Spec §7.8): the numbers behind estimates, EDDs and the
// follow-up schedule.

const INPUT =
  "w-full rounded-lg border-2 border-pine/20 px-3 py-2 text-sm outline-none focus:border-emerald";

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["settings"], queryFn: fetchSettings });
  const [form, setForm] = useState<PortalSettings | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  const save = useMutation({
    mutationFn: () => updateSettings(form!),
    onSuccess: (next) => {
      setMessage("Saved.");
      queryClient.setQueryData(["settings"], next);
    },
    onError: (err) => setMessage(err instanceof ApiError ? err.message : "Could not save."),
  });
  const sweep = useMutation({
    mutationFn: runSweep,
    onSuccess: (r) =>
      setMessage(
        `Follow-up run: ${r.followUps} case(s) moved to follow-up, ${r.overdue} to payment pending.`,
      ),
  });

  if (!form) return <p className="text-sm text-ink/50">Loading…</p>;
  const num = (label: string, value: number, set: (n: number) => void, hint?: string) => (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-ink/70">{label}</span>
      <input
        type="number"
        min={0}
        value={value}
        onChange={(e) => set(Number(e.target.value) || 0)}
        className={INPUT}
      />
      {hint && <span className="mt-0.5 block text-[10px] text-ink/50">{hint}</span>}
    </label>
  );
  const rates = form.rates;
  const setRate = (k: keyof PortalSettings["rates"]) => (n: number) =>
    setForm({ ...form, rates: { ...rates, [k]: n } });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rates & SLA"
        description="Estimate rates, turnaround and follow-up timing."
        actions={
          <Button size="md" onClick={() => save.mutate()} disabled={save.isPending}>
            Save settings
          </Button>
        }
      />
      {message && <p className="rounded-lg bg-mint/50 px-4 py-2 text-sm text-pine">{message}</p>}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border-[1.5px] border-pine/30 bg-white p-6">
          <h3 className="mb-4 text-lg font-semibold text-pine">Estimate calculator</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {num("Focus pages / hour", rates.focusPagesPerHour, setRate("focusPagesPerHour"))}
            {num(
              "Non-focus pages / hour",
              rates.nonFocusPagesPerHour,
              setRate("nonFocusPagesPerHour"),
            )}
            {num(
              "Handwritten uplift %",
              rates.handwrittenUpliftPct,
              setRate("handwrittenUpliftPct"),
            )}
            {num(
              "Poor-quality uplift %",
              rates.poorQualityUpliftPct,
              setRate("poorQualityUpliftPct"),
            )}
            {num(
              "Estimate band ± %",
              rates.bandPct,
              setRate("bandPct"),
              "Shown as a low–high range",
            )}
            {num("Default hourly rate ($)", form.hourlyRateCents / 100, (n) =>
              setForm({ ...form, hourlyRateCents: Math.round(n * 100) }),
            )}
            {num("Rush surcharge %", form.rushPct, (n) => setForm({ ...form, rushPct: n }))}
          </div>
        </div>
        <div className="rounded-2xl border-[1.5px] border-pine/30 bg-white p-6">
          <h3 className="mb-4 text-lg font-semibold text-pine">Turnaround & follow-up</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {num("SLA (business days)", form.slaBusinessDays, (n) =>
              setForm({ ...form, slaBusinessDays: n }),
            )}
            {num("Rush SLA (business days)", form.rushSlaBusinessDays, (n) =>
              setForm({ ...form, rushSlaBusinessDays: n }),
            )}
            {num(
              "Follow-up after (days)",
              form.followUpDays,
              (n) => setForm({ ...form, followUpDays: n }),
              "SOP step 13 — email E",
            )}
            {num("Treatment gap threshold (days)", form.gapThresholdDays, (n) =>
              setForm({ ...form, gapThresholdDays: n }),
            )}
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={form.lockDeliverablesUntilPaid}
              onChange={(e) => setForm({ ...form, lockDeliverablesUntilPaid: e.target.checked })}
              className="h-4 w-4 accent-emerald"
            />
            Clients can download final files only after the invoice is paid
          </label>
          <div className="mt-6 border-t border-mint pt-4">
            <p className="mb-2 text-xs text-ink/60">
              The follow-up job runs hourly. Run it now to process delivered cases immediately.
            </p>
            <Button
              variant="secondary"
              size="md"
              onClick={() => sweep.mutate()}
              disabled={sweep.isPending}
            >
              Run follow-up now
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
