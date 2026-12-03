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

describe("narrative summary from index", () => {
  const entries = [
    entry({
      date: new Date("2025-07-01T00:00:00Z"),
      occurrence: "MRI",
      occurrenceDetail: "MRI Cervical Spine",
      provider: "Synthetic Imaging",
    }),
    entry({ date: new Date("2025-06-17T00:00:00Z"), provider: "Synthetic ER" }),
    entry({ date: new Date("2025-06-16T00:00:00Z"), occurrence: "Police Report", provider: "PD" }),
    entry({
      date: new Date("2025-01-10T00:00:00Z"),
      occurrence: "Office Visit/Follow-up Visit",
      provider: "Synthetic Clinic",
    }),
    entry({
      date: new Date("2025-08-02T00:00:00Z"),
      occurrence: "Office Visit/Follow-up Visit",
      provider: "Synthetic Clinic",
    }),
    entry({
      date: new Date("2025-08-05T00:00:00Z"),
      occurrence: "Physical Therapy Records",
      occurrenceDetail: "Initial Evaluation",
      provider: "Synthetic PT",
    }),
  ];
  const nctx = {
    ...pctx,
    patient: { name: "Jordan Demo", sex: "M" as const, dob: "1960-09-12" },
    todayIso: "2025-12-01",
  };
  const paras = (c: DeliverableContent, id: string) => {
    const s = c.sections.find((x) => x.id === id);
    return s?.kind === "paragraphs" ? s.items : [];
  };

  it("writes the history paragraph and one dated paragraph per visit", () => {
    const { content, added } = prefillFromIndex(buildTemplate("NS", ctx), entries, nctx);
    assert.equal(added, 7);
    assert.equal(
      paras(content, "history")[0].text.split(".")[0],
      "Jordan Demo is a 64-year-old male with a history of ___",
    );
    const prior = paras(content, "prior");
    assert.equal(prior.length, 1);
    assert.match(prior[0].text, /^On January 10, 2025, Mr\. Demo presented to Synthetic Clinic/);
    const post = paras(content, "post").map((p) => p.text);
    assert.match(post[0], /^On June 16, 2025, at ___, Mr\. Demo, .* motor vehicle accident/);
    assert.match(post[1], /presented to the Emergency Department of Synthetic ER/);
    assert.match(
      post[2],
      /had an MRI of his cervical spine, which was obtained by Synthetic Imaging/,
    );
    assert.match(post[3], /^On August 2, 2025, Mr\. Demo followed up with Synthetic Clinic/);
    assert.match(post[4], /had an initial physical therapy evaluation with Synthetic PT/);
    assert.deepEqual(paras(content, "post")[2].pageRefs, [entries[0].pageRefs[0]]);
  });

  it("keeps edited paragraphs and slots new visits in by date", () => {
    const first = prefillFromIndex(buildTemplate("NS", ctx), entries.slice(0, 2), nctx).content;
    const edited = structuredClone(first);
    paras(edited, "post")[0].text = "On June 17, 2025, Mr. Demo presented … (typed by producer)";
    const again = prefillFromIndex(edited, entries, nctx);
    assert.equal(again.added, 4);
    const post = paras(again.content, "post").map((p) => p.text);
    assert.match(post[0], /^On June 16, 2025/);
    assert.equal(post[1], "On June 17, 2025, Mr. Demo presented … (typed by producer)");
  });

  it("upgrades a draft made before the history section existed", () => {
    const old = buildTemplate("NS", ctx);
    old.sections = old.sections.filter((s) => s.id !== "history");
    (old.sections[0] as { title: string }).title = "Prior Medical Records";
    const { content } = prefillFromIndex(old, entries, nctx);
    assert.deepEqual(
      content.sections.map((s) => [s.id, "title" in s ? s.title : ""]),
      [
        ["history", "Prior Medical Records"],
        ["prior", ""],
        ["post", "Medical records post motor vehicle accident on June 16, 2025"],
      ],
    );
  });
});

describe("demand letter from index", () => {
  const entries = [
    entry({ date: new Date("2025-01-10T00:00:00Z"), provider: "Prior Clinic" }), // before DOI
    entry({ date: new Date("2025-06-16T00:00:00Z"), occurrence: "Police Report", provider: "PD" }),
    entry({ date: new Date("2025-06-17T00:00:00Z"), provider: "Synthetic ER" }),
    entry({
      date: new Date("2025-07-01T00:00:00Z"),
      occurrence: "Office Visit/Follow-up Visit",
      provider: "Synthetic Clinic",
    }),
    entry({
      date: new Date("2025-08-01T00:00:00Z"),
      occurrence: "Office Visit/Follow-up Visit",
      provider: "Synthetic Clinic",
    }),
    entry({ occurrence: "Medical Bills", provider: "Synthetic ER" }),
  ];
  const dctx = { ...pctx, patient: { name: "Jordan Demo", sex: "F" as const, dob: null } };
  const sec = (c: DeliverableContent, id: string) => c.sections.find((s) => s.id === id)!;

  it("drafts facts, treatment with exhibit numbers, exhibits and bill rows", () => {
    const { content, skippedPrior } = prefillFromIndex(buildTemplate("DL", ctx), entries, dctx);
    assert.equal(skippedPrior, 1);
    const facts = sec(content, "facts") as Extract<
      DeliverableContent["sections"][number],
      { kind: "paragraphs" }
    >;
    assert.match(
      facts.items[0].text,
      /^On June 16, 2025, Ms\. Demo was involved in a motor vehicle accident in which ___\./,
    );
    assert.deepEqual(facts.items[0].pageRefs, entries[1].pageRefs);
    const treatment = (sec(content, "treatment") as typeof facts).items.map((p) => p.text);
    assert.equal(treatment.length, 3);
    assert.match(treatment[0], /Emergency Department of Synthetic ER \(Exhibit 1\)/);
    assert.match(treatment[1], /presented to Synthetic Clinic \(Exhibit 2\)/);
    assert.match(treatment[2], /followed up with Synthetic Clinic for/);
    assert.ok(!treatment[2].includes("Exhibit"));
    assert.deepEqual(
      (sec(content, "exhibits") as TableSection).rows.map((r) => r.cells.label),
      ["Synthetic ER", "Synthetic Clinic", "Medical Expenses"],
    );
    const bills = (sec(content, "expenses") as TableSection).rows;
    assert.deepEqual(
      bills.map((r) => [r.cells.provider, r.cells.amount]),
      [["Synthetic ER", ""]],
    );
  });

  it("new providers slot in before Medical Expenses; existing numbers stay", () => {
    const first = prefillFromIndex(buildTemplate("DL", ctx), entries.slice(0, 3), dctx).content;
    const again = prefillFromIndex(first, entries, dctx).content;
    assert.deepEqual(
      (sec(again, "exhibits") as TableSection).rows.map((r) => r.cells.label),
      ["Synthetic ER", "Synthetic Clinic", "Medical Expenses"],
    );
  });
});

describe("deposition summary header", () => {
  it("formats the date and picks Defendant / Defendants", async () => {
    const { depositionDate, depositionHead } =
      await import("../src/modules/deliverables/exporters/render-model");
    assert.equal(depositionDate("11/12/2021"), "NOVEMBER 12, 2021");
    assert.equal(depositionDate("2021-11-12"), "NOVEMBER 12, 2021");
    assert.equal(depositionDate("Nov 12"), "NOV 12");
    const c = buildTemplate("DS", ctx);
    const head = depositionHead(c);
    assert.equal(head.title, "DEPOSITION SUMMARY OF JORDAN DEMO");
    assert.equal(head.exhibits, "INDEX OF EXHIBITS – None Marked");
    const cap = c.sections[0];
    if (cap.kind === "fields") cap.fields.find((f) => f.key === "defendants")!.value = "A and B";
    assert.equal(depositionHead(c).caption[2][0], "Defendants");
  });
});

describe("IME, opinion, timeline and exhibits from index", () => {
  const entries = [
    entry({
      date: new Date("2025-01-10T00:00:00Z"),
      occurrence: "Physical Therapy Records",
      provider: "Prior PT",
    }),
    entry({
      date: new Date("2025-01-20T00:00:00Z"),
      occurrence: "Physical Therapy Records",
      provider: "Prior PT",
    }),
    entry({ date: new Date("2025-06-16T00:00:00Z"), occurrence: "Police Report", provider: "PD" }),
    entry({ date: new Date("2025-06-17T00:00:00Z"), provider: "Synthetic ER" }),
    entry({
      date: new Date("2025-07-01T00:00:00Z"),
      occurrence: "MRI",
      occurrenceDetail: "MRI Brain",
      provider: "Synthetic Imaging",
    }),
    entry({
      date: new Date("2025-08-01T00:00:00Z"),
      occurrence: "Office Visit/Follow-up Visit",
      provider: "Synthetic Clinic",
    }),
    entry({
      date: new Date("2025-09-01T00:00:00Z"),
      occurrence: "Office Visit/Follow-up Visit",
      provider: "Synthetic Clinic",
    }),
    entry({ occurrence: "Medical Bills", provider: "Synthetic ER" }),
  ];
  const x = { ...pctx, patient: { name: "Jordan Demo", sex: "M" as const, dob: "1990-01-01" } };
  const sec = (c: DeliverableContent, id: string) => c.sections.find((s) => s.id === id)!;
  const texts = (c: DeliverableContent, id: string) => {
    const s = sec(c, id);
    return s.kind === "paragraphs" || s.kind === "list" ? s.items.map((p) => p.text) : [];
  };

  it("IME: record lists by side of the injury, review vs studies", () => {
    const { content } = prefillFromIndex(buildTemplate("IME", ctx), entries, x);
    assert.deepEqual(texts(content, "preInjury"), [
      "Physical therapy records from Prior PT from January 10, 2025, until January 20, 2025",
    ]);
    assert.equal(texts(content, "postInjury").length, 3);
    assert.match(
      texts(content, "postInjury")[0],
      /^Emergency Department record from Synthetic ER dated June 17, 2025$/,
    );
    assert.match(
      texts(content, "history")[0],
      /^History: On June 16, 2025, Mr\. Demo reported that ___\./,
    );
    assert.equal(texts(content, "review").length, 3); // ER + two clinic visits
    assert.match(texts(content, "studies")[0], /had an MRI of his brain/);
    assert.ok(content.sections.some((s) => s.id === "background"));
  });

  it("Expert Opinion: intro line then one paragraph per visit", () => {
    const { content } = prefillFromIndex(buildTemplate("MO", ctx), entries, x);
    const t = texts(content, "summary");
    assert.equal(t[0], "Mr. Demo a 35-year-old man with previous diagnosis of ___.");
    assert.equal(t.length, 1 + 6); // police report left out
  });

  it("Accident Timeline: phased rows per visit, graphic rows per provider", () => {
    const phased = prefillFromIndex(buildTemplate("AT", ctx), entries, x).content;
    const rows = (sec(phased, "timeline") as TableSection).rows;
    assert.deepEqual(
      rows.map((r) => r.cells.encounter),
      [
        "Accident report",
        "Emergency Department visit",
        "MRI Brain",
        "Office visit",
        "Office visit",
      ],
    );
    const graphic = prefillFromIndex(
      buildTemplate("AT", { ...ctx, options: { accidentTimelineLayout: "GRAPHIC" } }),
      entries,
      x,
    ).content;
    const g = (sec(graphic, "timeline") as TableSection).rows;
    assert.equal(g.length, 4);
    assert.equal(g[3].cells.date, "08/01/2025–09/01/2025");
  });

  it("Exhibits: providers in first-visit order with their pages, then bills", () => {
    const { content } = prefillFromIndex(buildTemplate("EXH", ctx), entries, x);
    const rows = (sec(content, "exhibits") as TableSection).rows;
    assert.deepEqual(
      rows.map((r) => r.cells.label),
      ["Synthetic ER", "Synthetic Imaging", "Synthetic Clinic", "Medical Expenses"],
    );
    assert.deepEqual(rows[2].pageRefs, [...entries[5].pageRefs, ...entries[6].pageRefs]);
    assert.deepEqual(rows[3].pageRefs, entries[7].pageRefs);
  });
});
