import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { IndexEntry } from "@prisma/client";
import {
  blockLabels,
  prefillFromIndex,
  visitsFromIndex,
} from "../src/modules/deliverables/prefill";
import { buildTemplate, type TemplateContext } from "../src/modules/deliverables/templates";
import type { DeliverableContent, TableSection } from "../src/modules/deliverables/content";

let n = 0;
function entry(p: Partial<IndexEntry> & { date?: Date | null }): IndexEntry {
  n++;
  return {
    id: `e${n}`,
    caseId: "c1",
    date: p.date === undefined ? new Date("2025-06-17T00:00:00Z") : p.date,
    dateUnknown: p.date === null,
    provider: "Synthetic Hospital",
    occurrence: "ER Record",
    occurrenceDetail: null,
    pageRefs: [n],
    pageCount: 1,
    focus: true,
    handwritten: null,
    duplicateOf: null,
    generalComment: null,
    codedById: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...p,
  } as IndexEntry;
}

const ctx: TemplateContext = {
  patientName: "Jordan Demo",
  caseName: "Demo v. Example",
  caseTypeLabel: "Motor Vehicle Accident",
  dateOfInjury: "2025-06-16",
  patientDob: null,
  patientSex: "M",
  incidentDescription: null,
  insuredName: null,
  claimNumber: null,
  attorneyName: null,
  options: { chronologyFocus: "PRIOR_AND_POST" },
};
const pctx = {
  dateOfInjury: "2025-06-16",
  eventLabel: "Motor Vehicle Accident",
  chronologyFocus: "PRIOR_AND_POST" as const,
  coderName: () => "",
};
const detailed = (c: DeliverableContent) =>
  c.sections.find((s) => s.id === "detailed") as TableSection;

describe("fill from index", () => {
  const entries = [
    entry({
      date: new Date("2025-07-01T00:00:00Z"),
      occurrence: "MRI",
      occurrenceDetail: "MRI Cervical Spine",
      provider: "Synthetic Imaging",
    }),
    entry({ date: new Date("2025-06-17T00:00:00Z") }), // ER visit…
    entry({ date: new Date("2025-06-17T00:00:00Z"), occurrence: "Labs" }), // …same visit → merged
    entry({
      date: new Date("2025-01-10T00:00:00Z"),
      occurrence: "Office Visit/Follow-up Visit",
      provider: "Synthetic Clinic",
    }), // prior
    entry({ occurrence: "Medical Bills" }), // paperwork → skipped
    entry({ focus: false, occurrence: "Progress Notes" }), // NF → skipped
    entry({ duplicateOf: "2" }), // duplicate → skipped
    entry({ date: null, occurrence: "Progress Notes", provider: "Unknown" }), // 00/00/0000 → last
  ];

  it("groups clinical rows into visits, oldest first, unknown last", () => {
    const visits = visitsFromIndex(entries);
    assert.deepEqual(
      visits.map((v) => v.date),
      ["01/10/2025", "06/17/2025", "07/01/2025", "00/00/0000"],
    );
    const er = visits[1];
    assert.equal(er.entries.length, 2);
    assert.deepEqual(er.pageRefs, [2, 3]);
  });

  it("picks block labels by document kind", () => {
    assert.deepEqual(blockLabels("MRI"), ["Indication", "Findings", "Impression"]);
    assert.equal(blockLabels("Physical Therapy Records")[0], "Subjective");
    assert.equal(blockLabels("Operative Report")[0], "Pre-operative Diagnosis");
    assert.equal(blockLabels("ER Record")[0], "Chief Complaint");
  });

  it("fills the chronology's Detailed Summary under prior / post banners", () => {
    const base = buildTemplate("MC", ctx);
    const { content, added } = prefillFromIndex(base, entries, pctx);
    assert.equal(added, 4);
    const rows = detailed(content).rows;
    assert.match(rows[0].banner ?? "", /prior/i);
    assert.equal(rows[1].cells.date, "01/10/2025");
    assert.match(rows[2].banner ?? "", /post Motor Vehicle Accident/);
    assert.deepEqual(
      rows.slice(3).map((r) => r.cells.date),
      ["06/17/2025", "07/01/2025", "00/00/0000"],
    );
    assert.match(rows[3].cells.events, /^ER Record:\nChief Complaint:/);
    assert.match(rows[3].cells.events, /Labs:\nResults:/);
    assert.match(rows[4].cells.events, /^MRI Cervical Spine:\nIndication:/);
    assert.deepEqual(rows[3].pageRefs, [2, 3]);
  });

  it("never overwrites edited rows and is safe to run again", () => {
    const first = prefillFromIndex(buildTemplate("MC", ctx), entries, pctx).content;
    const edited = structuredClone(first);
    const row = detailed(edited).rows.find((r) => r.cells.date === "06/17/2025")!;
    row.cells.events = "Emergency Room Visit:\nChief Complaint:\nNeck pain.";
    const again = prefillFromIndex(edited, entries, pctx);
    assert.equal(again.added, 0);
    assert.equal(
      detailed(again.content).rows.find((r) => r.id === row.id)!.cells.events,
      row.cells.events,
    );
  });

  it("post-injury-only chronologies leave prior visits out", () => {
    const { content, skippedPrior } = prefillFromIndex(
      buildTemplate("MC", { ...ctx, options: { chronologyFocus: "POST_INJURY" } }),
      entries,
      { ...pctx, chronologyFocus: "POST_INJURY" },
    );
    assert.equal(skippedPrior, 1);
    assert.ok(!detailed(content).rows.some((r) => r.cells.date === "01/10/2025"));
  });

  it("fills tabular extracts by side of the injury", () => {
    const loi = prefillFromIndex(buildTemplate("LOI", ctx), entries, pctx);
    assert.equal(loi.added, 3);
    const pre = prefillFromIndex(buildTemplate("PRE", ctx), entries, pctx);
    assert.equal(pre.added, 1);
    const rad = prefillFromIndex(buildTemplate("RAD", ctx), entries, pctx);
    assert.equal(
      (rad.content.sections[0] as TableSection).rows[0].cells.findings,
      "MRI Cervical Spine: ",
    );
    const pl = prefillFromIndex(buildTemplate("PL", ctx), entries, pctx);
    const plRows = (pl.content.sections[0] as TableSection).rows;
    assert.equal(plRows[0].cells.provider, "Synthetic Clinic");
    assert.equal(plRows.find((r) => r.cells.provider === "Synthetic Hospital")!.cells.visits, "1");
  });
});
