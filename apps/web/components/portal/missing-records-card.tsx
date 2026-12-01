"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Send, Trash2 } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import {
  addMissingRecord,
  deleteMissingRecord,
  fetchMissingRecords,
  requestMissingRecords,
  updateMissingRecord,
} from "@/lib/api/workflow";
import { formatPdfRef, parsePdfRef, type MissingRecord } from "@/lib/types/deliverable";
import { Button } from "@/components/portal/button";

const card =
  "rounded-2xl border-[1.5px] border-pine/30 bg-white p-6 shadow-[0_16px_36px_rgba(0,69,58,0.16),0_4px_10px_rgba(0,69,58,0.08)]";
const INPUT =
  "w-full rounded-lg border border-pine/25 bg-white px-2 py-1.5 text-xs outline-none focus:border-emerald";

const STATUS_STYLE: Record<MissingRecord["status"], string> = {
  OPEN: "bg-gold/15 text-gold",
  REQUESTED: "bg-[#2F6F9F]/15 text-[#2F6F9F]",
  RECEIVED: "bg-emerald/15 text-emerald",
  DISMISSED: "bg-ink/10 text-ink/50",
};

/**
 * The Delivery Mail's missing-records table, kept live on the case: staff
 * log items (Confirmatory/Probable), the firm sees them, uploads the records
 * and marks each one provided.
 */
export function MissingRecordsCard({
  caseId,
  mode,
}: {
  caseId: string;
  mode: "client" | "staff" | "admin";
}) {
  const queryClient = useQueryClient();
  const { data = [] } = useQuery({
    queryKey: ["missing", caseId],
    queryFn: () => fetchMissingRecords(caseId),
  });
  const [draft, setDraft] = useState({
    period: "",
    provider: "",
    needed: "",
    certainty: "PROBABLE" as MissingRecord["certainty"],
    statement: "",
    refs: "",
  });
  const [error, setError] = useState("");
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["missing", caseId] });
  const onError = (err: unknown) =>
    setError(err instanceof ApiError ? err.message : "Something went wrong.");

  const add = useMutation({
    mutationFn: () =>
      addMissingRecord(caseId, {
        period: draft.period,
        provider: draft.provider || undefined,
        needed: draft.needed,
        certainty: draft.certainty,
        statement: draft.statement || undefined,
        pageRefs: parsePdfRef(draft.refs),
      }),
    onSuccess: () => {
      setDraft({
        period: "",
        provider: "",
        needed: "",
        certainty: "PROBABLE",
        statement: "",
        refs: "",
      });
      setError("");
      invalidate();
    },
    onError,
  });
  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: MissingRecord["status"] }) =>
      updateMissingRecord(id, { status }),
    onSuccess: invalidate,
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteMissingRecord(id),
    onSuccess: invalidate,
    onError,
  });
  const request = useMutation({
    mutationFn: () => requestMissingRecords(caseId),
    onSuccess: invalidate,
    onError,
  });

  if (mode === "client" && data.length === 0) return null;
  const staff = mode !== "client";

  return (
    <div className={card}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-pine">Missing medical records</h3>
          <p className="text-xs text-ink/60">
            {staff
              ? "Gaps found while processing. They appear in the Delivery Mail and on the client's case page."
              : "Please retrieve these records and upload them on this page; we'll revise the deliverables."}
          </p>
        </div>
        {mode === "admin" && data.some((d) => d.status === "OPEN") && (
          <Button
            size="md"
            variant="secondary"
            onClick={() => request.mutate()}
            disabled={request.isPending}
          >
            <Send size={14} /> Request from client
          </Button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-mint text-left font-bold uppercase tracking-wide text-ink/50">
              <th className="px-2 py-2">Date/Period</th>
              <th className="px-2 py-2">Provider/Facility</th>
              <th className="px-2 py-2">What records are needed</th>
              <th className="px-2 py-2">Confirmatory/Probable</th>
              <th className="px-2 py-2">Statement</th>
              <th className="px-2 py-2">PDF Ref</th>
              <th className="px-2 py-2">Status</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {data.map((m) => (
              <tr key={m.id} className="border-b border-mint/60 align-top">
                <td className="px-2 py-2">{m.period}</td>
                <td className="px-2 py-2">{m.provider ?? "Unknown"}</td>
                <td className="px-2 py-2">{m.needed}</td>
                <td className="px-2 py-2">
                  {m.certainty === "CONFIRMATORY" ? "Confirmatory" : "Probable"}
                </td>
                <td className="px-2 py-2">{m.statement ?? ""}</td>
                <td className="px-2 py-2 text-[#000099]">{formatPdfRef(m.pageRefs) || "-"}</td>
                <td className="px-2 py-2">
                  <span
                    className={`rounded-full px-2 py-0.5 font-semibold ${STATUS_STYLE[m.status]}`}
                  >
                    {m.status.toLowerCase()}
                  </span>
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right">
                  {!staff && m.status !== "RECEIVED" && (
                    <button
                      className="font-semibold text-emerald hover:underline"
                      onClick={() => update.mutate({ id: m.id, status: "RECEIVED" })}
                    >
                      Mark provided
                    </button>
                  )}
                  {staff && (
                    <span className="flex justify-end gap-2">
                      <select
                        value={m.status}
                        onChange={(e) =>
                          update.mutate({
                            id: m.id,
                            status: e.target.value as MissingRecord["status"],
                          })
                        }
                        className="rounded border border-pine/25 px-1 py-0.5"
                      >
                        {(["OPEN", "REQUESTED", "RECEIVED", "DISMISSED"] as const).map((s) => (
                          <option key={s} value={s}>
                            {s.toLowerCase()}
                          </option>
                        ))}
                      </select>
                      <button
                        title="Delete"
                        onClick={() => remove.mutate(m.id)}
                        className="text-ink/40 hover:text-red-600"
                      >
                        <Trash2 size={14} />
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {staff && (
              <tr className="align-top">
                <td className="px-1 py-2">
                  <input
                    className={INPUT}
                    placeholder="06/16/2025"
                    value={draft.period}
                    onChange={(e) => setDraft({ ...draft, period: e.target.value })}
                  />
                </td>
                <td className="px-1 py-2">
                  <input
                    className={INPUT}
                    placeholder="Unknown"
                    value={draft.provider}
                    onChange={(e) => setDraft({ ...draft, provider: e.target.value })}
                  />
                </td>
                <td className="px-1 py-2">
                  <input
                    className={INPUT}
                    placeholder="Traffic Collision Report"
                    value={draft.needed}
                    onChange={(e) => setDraft({ ...draft, needed: e.target.value })}
                  />
                </td>
                <td className="px-1 py-2">
                  <select
                    className={INPUT}
                    value={draft.certainty}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        certainty: e.target.value as MissingRecord["certainty"],
                      })
                    }
                  >
                    <option value="PROBABLE">Probable</option>
                    <option value="CONFIRMATORY">Confirmatory</option>
                  </select>
                </td>
                <td className="px-1 py-2">
                  <input
                    className={INPUT}
                    value={draft.statement}
                    onChange={(e) => setDraft({ ...draft, statement: e.target.value })}
                  />
                </td>
                <td className="px-1 py-2">
                  <input
                    className={INPUT}
                    placeholder="4-6"
                    value={draft.refs}
                    onChange={(e) => setDraft({ ...draft, refs: e.target.value })}
                  />
                </td>
                <td colSpan={2} className="px-1 py-2 text-right">
                  <Button
                    size="sm"
                    disabled={!draft.period || draft.needed.length < 2 || add.isPending}
                    onClick={() => add.mutate()}
                  >
                    <Plus size={12} /> Add
                  </Button>
                </td>
              </tr>
            )}
            {!staff && data.length === 0 && (
              <tr>
                <td colSpan={8} className="py-4 text-center text-ink/50">
                  No missing records.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
