"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, updateCaseTracker } from "@/lib/api/client";
import type { Case } from "@/lib/types/portal";
import { Button } from "@/components/portal/button";
import { TextInput } from "@/components/portal/text-input";

// "" → null (clear), otherwise a number. Inputs are type=number so the
// browser already rejects non-numeric text.
function toHours(value: string) {
  return value.trim() === "" ? null : Number(value);
}

/**
 * Admin-only internal tracker fields: estimate hours as a low–high range,
 * actual production hours, and the duplicate flag (a flag, not a status).
 */
export function CaseTrackerCard({ data }: { data: Case }) {
  const queryClient = useQueryClient();
  const [low, setLow] = useState(data.estHoursLow ?? "");
  const [high, setHigh] = useState(data.estHoursHigh ?? "");
  const [prod, setProd] = useState(data.prodHours ?? "");
  const [error, setError] = useState("");

  useEffect(() => {
    setLow(data.estHoursLow ?? "");
    setHigh(data.estHoursHigh ?? "");
    setProd(data.prodHours ?? "");
  }, [data.estHoursLow, data.estHoursHigh, data.prodHours]);

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ["case", data.id] });
    queryClient.invalidateQueries({ queryKey: ["case-events", data.id] });
    queryClient.invalidateQueries({ queryKey: ["cases"] });
  }

  const onError = (err: unknown) =>
    setError(err instanceof ApiError ? err.message : "Could not save tracker details.");

  const hoursMutation = useMutation({
    mutationFn: () =>
      updateCaseTracker(data.id, {
        estHoursLow: toHours(low),
        estHoursHigh: toHours(high),
        prodHours: toHours(prod),
      }),
    onSuccess: () => {
      setError("");
      invalidate();
    },
    onError,
  });

  const duplicateMutation = useMutation({
    mutationFn: (isDuplicate: boolean) => updateCaseTracker(data.id, { isDuplicate }),
    onSuccess: () => {
      setError("");
      invalidate();
    },
    onError,
  });

  const lowN = toHours(low);
  const highN = toHours(high);
  const rangeInvalid = lowN != null && highN != null && lowN > highN;

  return (
    <div className="rounded-2xl border-[1.5px] border-pine/30 bg-white p-6 shadow-[0_16px_36px_rgba(0,69,58,0.16),0_4px_10px_rgba(0,69,58,0.08)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xs font-bold uppercase tracking-wide text-emerald">Case tracker</h3>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={data.isDuplicate}
            disabled={duplicateMutation.isPending}
            onChange={(e) => duplicateMutation.mutate(e.target.checked)}
            className="h-4 w-4 accent-emerald"
          />
          Flag as duplicate
        </label>
      </div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!rangeInvalid) hoursMutation.mutate();
        }}
      >
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-ink/60">Est. hours (low)</label>
          <TextInput
            type="number"
            min="0"
            step="0.25"
            value={low}
            onChange={(e) => setLow(e.target.value)}
            className="w-28"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-ink/60">
            Est. hours (high)
          </label>
          <TextInput
            type="number"
            min="0"
            step="0.25"
            value={high}
            onChange={(e) => setHigh(e.target.value)}
            className="w-28"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-ink/60">Production hours</label>
          <TextInput
            type="number"
            min="0"
            step="0.25"
            value={prod}
            onChange={(e) => setProd(e.target.value)}
            className="w-28"
          />
        </div>
        <Button type="submit" disabled={hoursMutation.isPending || rangeInvalid}>
          {hoursMutation.isPending ? "Saving…" : "Save hours"}
        </Button>
      </form>
      {rangeInvalid && (
        <p className="mt-2 text-xs text-red-600">Low estimate must not exceed the high estimate.</p>
      )}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
