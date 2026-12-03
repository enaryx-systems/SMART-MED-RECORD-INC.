"use client";

import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, IconButton } from "@/components/portal/button";
import { Dropdown } from "@/components/ui/dropdown";
import { Input } from "@/components/portal/form-field";
import { SERVICE_BY_CODE } from "@/lib/data/service-catalog";
import { formatCents } from "@/lib/types/deliverable";
import type { Case, ServiceCode } from "@/lib/types/portal";
import { DatePicker } from "@/components/ui/date-picker";
import { DataTable } from "@/components/portal/data-table";

interface Item {
  service: ServiceCode;
  amount: string;
}

const LABEL = "portal-field-label";

const nameOf = (s: ServiceCode) => SERVICE_BY_CODE[s]?.name ?? s;

/**
 * Builds the case's invoice from the services the client ordered: pick a
 * service (it leaves the dropdown once picked), price it, repeat. A case is
 * billed on one invoice line, so the services go into its description and the
 * prices add up to its amount.
 */
export function CaseInvoiceForm({
  data,
  pending,
  onIssue,
}: {
  data: Case;
  pending: boolean;
  onIssue: (input: { description: string; amountCents: number; dueAt: string }) => void;
}) {
  const ordered = useMemo(() => {
    const seen = new Set<ServiceCode>();
    return (data.lines ?? []).filter((l) => !seen.has(l.service) && seen.add(l.service));
  }, [data.lines]);
  const priceOf = (s: ServiceCode) => ordered.find((l) => l.service === s)?.priceCents ?? null;

  const [items, setItems] = useState<Item[]>([]);
  const [pick, setPick] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const left = ordered.filter((l) => !items.some((i) => i.service === l.service));
  const totalCents = items.reduce((t, i) => t + Math.round((Number(i.amount) || 0) * 100), 0);

  const add = (service: string) => {
    if (!service) return;
    const s = service as ServiceCode;
    const p = priceOf(s);
    setItems((prev) => [...prev, { service: s, amount: p ? (p / 100).toFixed(2) : "" }]);
    setPick("");
    setError("");
  };
  const addAll = () => {
    setItems((prev) => [
      ...prev,
      ...left.map((l) => ({
        service: l.service,
        amount: l.priceCents ? (l.priceCents / 100).toFixed(2) : "",
      })),
    ]);
    setError("");
  };

  const submit = () => {
    if (items.length === 0) return setError("Add at least one service.");
    if (items.some((i) => !(Number(i.amount) > 0)))
      return setError("Enter a price for every service.");
    if (!dueAt) return setError("Choose a due date.");
    setError("");
    const lines = items
      .map((i) => `${nameOf(i.service)} — $${Number(i.amount).toFixed(2)}`)
      .join("; ");
    onIssue({
      description: note.trim() ? `${lines}. ${note.trim()}` : lines,
      amountCents: totalCents,
      dueAt,
    });
  };

  return (
    <form
      className="mb-5 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {/* pick a service */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className={LABEL}>Add a service the client ordered</label>
          <Dropdown
            value={pick}
            onChange={add}
            options={left.map((l) => ({
              value: l.service,
              label: l.priceCents
                ? `${nameOf(l.service)} · est. ${formatCents(l.priceCents)}`
                : nameOf(l.service),
            }))}
            placeholder={
              ordered.length === 0
                ? "No services ordered on this case"
                : left.length === 0
                  ? "All ordered services added"
                  : "Choose a service"
            }
          />
        </div>
        <Button
          type="button"
          variant="secondary"
          size="md"
          disabled={left.length === 0}
          onClick={addAll}
          className="h-10 shrink-0"
        >
          <Plus size={15} /> Add all ({left.length})
        </Button>
      </div>

      {/* priced lines */}
      {items.length > 0 && (
        <DataTable
          embedded
          exportable={false}
          columns={[
            {
              key: "service",
              header: "Service",
              value: (it) => nameOf(it.service),
              render: (it) => <span className="font-medium text-pine">{nameOf(it.service)}</span>,
            },
            {
              key: "amount",
              header: "Price (USD)",
              align: "right",
              value: (it) => Number(it.amount) || 0,
              className: "w-44",
              render: (it) => (
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  aria-label={`Price for ${nameOf(it.service)}`}
                  value={it.amount}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((x) =>
                        x.service === it.service ? { ...x, amount: e.target.value } : x,
                      ),
                    )
                  }
                  className="text-right tabular-nums"
                />
              ),
            },
          ]}
          rows={items}
          rowKey={(it) => it.service}
          renderActions={(it) => (
            <IconButton
              label={`Remove ${nameOf(it.service)}`}
              tone="danger"
              onClick={() => setItems((prev) => prev.filter((x) => x.service !== it.service))}
            >
              <Trash2 size={15} />
            </IconButton>
          )}
          footerRow={
            <tr className="font-bold text-pine">
              <td className="portal-td">Total</td>
              <td className="portal-td text-right tabular-nums">{formatCents(totalCents)}</td>
              <td />
            </tr>
          }
        />
      )}

      {/* note, due date, issue — one height, one row */}
      <div className="grid gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end">
        <div>
          <label className={LABEL}>Note (optional)</label>
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Added to the invoice description"
          />
        </div>
        <div>
          <label className={LABEL}>Due date</label>
          <DatePicker value={dueAt} onChange={setDueAt} aria-label="Due date" />
        </div>
        <Button type="submit" disabled={pending}>
          {pending
            ? "Issuing…"
            : `Issue invoice${totalCents ? ` · ${formatCents(totalCents)}` : ""}`}
        </Button>
      </div>

      {error && <p className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
