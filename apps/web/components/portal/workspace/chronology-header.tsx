// The Medical Chronology/Summary template's fixed top, styled like the firm's
// Word template: patient name top left, DOB / DOI top right, the title, the
// confidentiality line, and the usage-guideline box (navy underlined labels,
// "*Comments" / "Illegible Notes" in red bold italic).

import type { ReactNode } from "react";

const RED_MARKS = ["*Comments", "Illegible Notes"];

function withRedMarks(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let k = 0;
  while (rest) {
    const hits = RED_MARKS.map((m) => ({ m, i: rest.indexOf(m) })).filter((h) => h.i >= 0);
    if (!hits.length) {
      out.push(rest);
      break;
    }
    const { m, i } = hits.sort((a, b) => a.i - b.i)[0];
    if (i > 0) out.push(rest.slice(0, i));
    out.push(
      <span key={k++} className="font-bold italic text-[#FF0000]">
        {m}
      </span>,
    );
    rest = rest.slice(i + m.length);
  }
  return out;
}

/** Bold/underline the case type, date and patient name inside the focus line. */
function emphasizeFocus(line: string, marks: { text: string; underline?: boolean }[]): ReactNode[] {
  const active = marks.filter((m) => m.text.trim());
  const out: ReactNode[] = [];
  let rest = line;
  let k = 0;
  while (rest) {
    const hits = active.map((m) => ({ m, i: rest.indexOf(m.text) })).filter((h) => h.i >= 0);
    if (!hits.length) {
      out.push(rest);
      break;
    }
    const { m, i } = hits.sort((a, b) => a.i - b.i || b.m.text.length - a.m.text.length)[0];
    if (i > 0) out.push(rest.slice(0, i));
    out.push(
      <b key={k++} className={m.underline ? "underline" : ""}>
        {m.text}
      </b>,
    );
    rest = rest.slice(i + m.text.length);
  }
  return out;
}

export function ChronologyPageHead({
  patient,
  dob,
  doi,
}: {
  patient: string;
  dob?: string | null; // MM/DD/YYYY
  doi?: string | null;
}) {
  return (
    <div className="font-[Times_New_Roman,Times,serif]">
      <div className="flex justify-between text-sm font-bold italic text-[#7F7F7F]">
        <span>{patient}</span>
        <span className="text-right">
          {dob && <span className="block">DOB: {dob}</span>}
          {doi && <span className="block">DOI: {doi}</span>}
        </span>
      </div>
      <h4 className="mt-4 text-center text-base font-bold text-black">
        Medical Chronology/Summary
      </h4>
      <p className="mt-1 text-center text-sm italic text-black">
        Confidential and privileged information
      </p>
    </div>
  );
}

export function GuidelineBox({
  title,
  text,
  generalLines = [],
  emphasis = [],
}: {
  title?: string;
  text: string;
  generalLines?: string[];
  emphasis?: { text: string; underline?: boolean }[];
}) {
  return (
    <div className="border border-black bg-white px-4 py-3 font-[Times_New_Roman,Times,serif] text-xs-plus leading-snug text-black">
      {title && <p className="mb-3 text-center font-bold underline">{title}</p>}
      {text
        .split("\n")
        .filter((l) => l.trim())
        .map((line, i) => {
          const m = /^(\*[^:]+:)(.*)$/.exec(line);
          return (
            <p key={i} className="mb-2.5 text-justify">
              {m ? (
                <>
                  <span className="font-bold text-[#1F3864] underline">{m[1]}</span>
                  {withRedMarks(m[2])}
                </>
              ) : (
                withRedMarks(line)
              )}
            </p>
          );
        })}
      {generalLines.length > 0 && (
        <>
          <p className="mb-1.5 font-bold">General Instructions:</p>
          <ul className="list-disc space-y-1 pl-6">
            {generalLines.map((l, i) => (
              <li key={i} className="text-justify italic">
                {emphasizeFocus(l, emphasis)}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** General Instructions lines + what to emphasise, from the chronology content. */
export function guidelineProps(
  sections: { id: string; kind: string; fields?: { key: string; value: string }[] }[],
  patient: string,
) {
  const general = sections.find((x) => x.id === "general");
  const fields = new Map((general?.fields ?? []).map((f) => [f.key, f.value]));
  const generalLines = [
    fields.get("focusLine") ?? "",
    ...(fields.get("extra") ?? "").split("\n"),
  ].filter((l) => l.trim());
  const focus = generalLines[0] ?? "";
  const m = /focuses on (?:an? )?(.+?) on (\d{2}\/\d{2}\/\d{4})/.exec(focus);
  const emphasis = [
    { text: patient, underline: true },
    ...(m ? [{ text: m[1] }, { text: m[2] }] : []),
  ];
  return { generalLines, emphasis };
}

/** Narrative Summary top (reference layout): name and DOB in bold, underlined title. */
export function NarrativePageHead({ patient, dob }: { patient: string; dob?: string | null }) {
  return (
    <div className="font-[Times_New_Roman,Times,serif] text-black">
      <div className="flex gap-16 text-sm font-bold">
        <span className="min-w-40">{patient}</span>
        {dob && <span>DOB: {dob}</span>}
      </div>
      <h4 className="mt-5 text-center text-base font-bold underline">Narrative Summary</h4>
    </div>
  );
}
