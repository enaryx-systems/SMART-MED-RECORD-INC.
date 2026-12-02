"use client";

import { Plus, Trash2 } from "lucide-react";

// The chronology's MEDICAL EVENTS cell as a form. Stored as text the exports
// already understand ("Visit title:" then "Label:" lines then the verbatim
// text); edited here as a visit title plus one box per labelled block.

const LABELS = [
  "Chief Complaint",
  "History of Present Illness",
  "Physical Examination",
  "Assessment",
  "Plan",
  "Vitals",
  "Review of Systems",
  "Medications",
  "Procedure",
  "Disposition",
  "Indication",
  "Findings",
  "Impression",
  "Technique",
  "Subjective",
  "Objective",
  "Goals",
  "Pre-operative Diagnosis",
  "Post-operative Diagnosis",
  "Anesthesia",
  "Results",
  "Diagnosis",
  "Illegible Notes",
];
const LABEL_SET = new Set(LABELS);

interface Block {
  label: string;
  text: string;
}
interface Entry {
  title: string; // without the trailing colon
  blocks: Block[];
}

export function parseEvents(cell: string): Entry[] {
  const entries: Entry[] = [];
  let cur: Entry | null = null;
  let block: Block | null = null;
  let blankBefore = true;
  for (const raw of cell.split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      if (block) block.text += "\n";
      blankBefore = true;
      continue;
    }
    const m = /^([A-Za-z][A-Za-z /()-]{1,60}):(.*)$/.exec(line);
    if (m && LABEL_SET.has(m[1].trim())) {
      if (!cur) {
        cur = { title: "", blocks: [] };
        entries.push(cur);
      }
      block = { label: m[1].trim(), text: m[2].trim() };
      cur.blocks.push(block);
    } else if ((blankBefore || !cur) && line.endsWith(":") && line.length <= 120) {
      cur = { title: line.slice(0, -1), blocks: [] };
      entries.push(cur);
      block = null;
    } else if (block) {
      block.text += (block.text && !block.text.endsWith("\n") ? "\n" : "") + line;
    } else {
      if (!cur) {
        cur = { title: "", blocks: [] };
        entries.push(cur);
      }
      block = { label: "", text: line };
      cur.blocks.push(block);
    }
    blankBefore = false;
  }
  for (const e of entries) for (const b of e.blocks) b.text = b.text.replace(/\n+$/, "");
  return entries;
}

export function serializeEvents(entries: Entry[]): string {
  return entries
    .map((e) =>
      [
        ...(e.title.trim() ? [`${e.title.trim()}:`] : []),
        ...e.blocks.map((b) => (b.label ? `${b.label}:\n${b.text}` : b.text)),
      ].join("\n"),
    )
    .join("\n\n");
}

const BOX =
  "w-full rounded-md border border-pine/20 bg-white px-2 py-1.5 text-sm text-ink outline-none focus:border-emerald focus:ring-2 focus:ring-emerald/10 disabled:border-transparent disabled:bg-transparent";

export function EventsEditor({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const entries = parseEvents(value);
  const commit = (next: Entry[]) => onChange(serializeEvents(next));
  const patchBlock = (ei: number, bi: number, text: string) =>
    commit(
      entries.map((e, i) =>
        i !== ei ? e : { ...e, blocks: e.blocks.map((b, j) => (j === bi ? { ...b, text } : b)) },
      ),
    );

  if (entries.length === 0 && disabled) return null;

  return (
    <div className="space-y-3">
      {entries.map((e, ei) => (
        <div key={ei} className="rounded-lg border border-pine/10 bg-white/70 p-2">
          <input
            value={e.title}
            disabled={disabled}
            onChange={(ev) =>
              commit(entries.map((x, i) => (i === ei ? { ...x, title: ev.target.value } : x)))
            }
            placeholder="Visit title, e.g. Emergency Room Visit"
            className={`${BOX} font-bold underline decoration-pine/40`}
          />
          <div className="mt-2 space-y-2">
            {e.blocks.map((b, bi) => (
              <div key={bi}>
                <div className="mb-0.5 flex items-center gap-1">
                  {b.label ? (
                    <span className="text-xs font-bold text-pine">{b.label}:</span>
                  ) : (
                    <span className="text-[11px] italic text-ink/40">Text</span>
                  )}
                  {!disabled && (
                    <button
                      type="button"
                      title="Remove this block"
                      onClick={() =>
                        commit(
                          entries.map((x, i) =>
                            i === ei ? { ...x, blocks: x.blocks.filter((_, j) => j !== bi) } : x,
                          ),
                        )
                      }
                      className="ml-auto rounded p-0.5 text-ink/30 hover:text-red-600"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
                <textarea
                  rows={Math.max(
                    1,
                    Math.min(14, b.text.split("\n").length + Math.floor(b.text.length / 100)),
                  )}
                  value={b.text}
                  disabled={disabled}
                  onChange={(ev) => patchBlock(ei, bi, ev.target.value)}
                  placeholder={
                    disabled ? "" : "Copy the text exactly as written in the record (verbatim)"
                  }
                  className={`${BOX} resize-y leading-snug`}
                />
              </div>
            ))}
          </div>
          {!disabled && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <select
                value=""
                onChange={(ev) => {
                  if (!ev.target.value) return;
                  commit(
                    entries.map((x, i) =>
                      i === ei
                        ? { ...x, blocks: [...x.blocks, { label: ev.target.value, text: "" }] }
                        : x,
                    ),
                  );
                }}
                className="rounded-md border border-pine/20 bg-white px-2 py-1 text-[11px] text-pine"
              >
                <option value="">+ Add block…</option>
                {LABELS.filter((l) => !e.blocks.some((b) => b.label === l)).map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
              {entries.length > 1 && (
                <button
                  type="button"
                  onClick={() => commit(entries.filter((_, i) => i !== ei))}
                  className="text-[11px] text-ink/40 hover:text-red-600"
                >
                  Remove this entry
                </button>
              )}
            </div>
          )}
        </div>
      ))}
      {!disabled && (
        <button
          type="button"
          onClick={() =>
            commit([...entries, { title: "", blocks: [{ label: "Chief Complaint", text: "" }] }])
          }
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald hover:underline"
        >
          <Plus size={12} /> Add another entry to this visit
        </button>
      )}
    </div>
  );
}
