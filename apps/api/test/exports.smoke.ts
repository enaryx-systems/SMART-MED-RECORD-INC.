// Smoke test: every service template renders in every format it offers.
// Synthetic data only. Run: node --require ts-node/register/transpile-only test/exports.smoke.ts
import { writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import { PDFDocument } from "pdf-lib";
import { buildTemplate } from "../src/modules/deliverables/templates";
import { contentSchema, type DeliverableContent } from "../src/modules/deliverables/content";
import { renderDocx } from "../src/modules/deliverables/exporters/docx";
import { renderXlsx } from "../src/modules/deliverables/exporters/xlsx";
import { renderHtml } from "../src/modules/deliverables/exporters/html";
import {
  buildExhibits,
  buildMmr,
  htmlToPdf,
  linkedPdf,
} from "../src/modules/deliverables/exporters/pdf";
import { SERVICE_FORMATS } from "../src/modules/cases/case-catalog";
import { runQa } from "../src/modules/deliverables/qa";
import { DEFAULT_RATES } from "../src/modules/workflow/estimate";

const out = process.argv[2] ?? join(process.cwd(), ".smoke-out");
mkdirSync(out, { recursive: true });

const ctx = {
  patientName: "Jordan Demo",
  caseName: "Demo v. Example Insurance",
  caseTypeLabel: "Motor Vehicle Accident",
  dateOfInjury: "2025-06-16",
  patientDob: "1980-02-03",
  patientSex: "M" as const,
  incidentDescription: "Synthetic incident description.",
  insuredName: "Example Insured",
  claimNumber: "CLM-0001",
  attorneyName: "A. Attorney",
  options: {
    chronologyFocus: "PRIOR_AND_POST" as const,
    accidentTimelineLayout: "PHASED" as const,
  },
};

function fill(c: DeliverableContent): DeliverableContent {
  return {
    ...c,
    sections: c.sections.map((s) => {
      if (s.kind === "paragraphs" || s.kind === "list")
        return {
          ...s,
          items: [
            {
              id: "p1",
              text: "On June 17, 2025, Mr. Demo presented to a synthetic clinic.",
              pageRefs: [1, 2],
            },
          ],
        };
      if (s.kind === "fields")
        return {
          ...s,
          fields: s.fields.map((f) => ({
            ...f,
            value: f.value || (f.key === "demand" ? "50000" : "Synthetic"),
          })),
        };
      if (s.kind === "table" && !s.fixedRows) {
        const row = (d: string, i: number) => ({
          id: `r${i}`,
          pageRefs: [i + 1],
          cells: Object.fromEntries(
            s.columns.map((col) => [
              col.key,
              col.type === "date"
                ? d
                : col.type === "money"
                  ? "1,234.50"
                  : col.type === "number"
                    ? "3"
                    : `Value ${i}`,
            ]),
          ),
          comment: i === 0 ? "Synthetic reviewer comment." : undefined,
        });
        return { ...s, rows: [...s.rows, row("06/17/2025", 0), row("07/01/2025", 1)] };
      }
      return s;
    }),
  };
}

async function main() {
  const mmr = await buildMmr([
    {
      fileName: "a.pdf",
      mimeType: "application/pdf",
      bytes: Buffer.from(
        await (async () => {
          const d = await PDFDocument.create();
          d.addPage();
          d.addPage();
          d.addPage();
          return d.save();
        })(),
      ),
    },
    { fileName: "notes.txt", mimeType: "text/plain", bytes: Buffer.from("x") },
  ]);
  console.log(`MMR: ${mmr.pageCount} pages, skipped ${mmr.skipped.join(",")}`);
  writeFileSync(join(out, "MMR.pdf"), mmr.bytes);

  let failures = 0;
  for (const [service, formats] of Object.entries(SERVICE_FORMATS)) {
    const content = fill(buildTemplate(service as never, ctx));
    const ok = contentSchema.safeParse(content);
    if (!ok.success) {
      console.log(`${service}: SCHEMA FAIL ${ok.error.issues[0]?.message}`);
      failures++;
      continue;
    }
    const qa = runQa(content, {
      patientName: "Jordan Demo",
      patientSex: "M",
      dateOfInjury: "2025-06-16",
      mmrPageCount: 3,
      approvedAt: new Date(),
      reviewerPassed: true,
      billingTotalCents: null,
      requiresPdfRefs: true,
    });
    const done: string[] = [];
    for (const f of formats) {
      try {
        let bytes: Buffer;
        if (service === "EXH")
          bytes = await buildExhibits(mmr.bytes, [{ label: "Synthetic Hospital", pages: [1, 2] }]);
        else if (service === "MMR") bytes = mmr.bytes;
        else if (f === "XLSX")
          bytes = await renderXlsx(content, {
            estimate:
              service === "IDX"
                ? {
                    inputs: {
                      focusPages: 2,
                      nonFocusPages: 1,
                      handwrittenPages: 0,
                      poorQualityPages: 0,
                      issuesToReview: 1,
                      analysisMinutes: 60,
                      hourlyRateCents: 5000,
                      rushPct: 0,
                    },
                    rates: DEFAULT_RATES,
                    caseType: "MVA",
                  }
                : null,
          });
        else if (f === "DOCX") bytes = await renderDocx(content);
        else if (f === "PDF_LINKED")
          bytes = await linkedPdf(
            await htmlToPdf(renderHtml(content, { linked: true, mmrPages: 3 })),
            mmr.bytes,
            3,
          );
        else bytes = await htmlToPdf(renderHtml(content));
        if (bytes.length < 500) throw new Error(`tiny output (${bytes.length} bytes)`);
        writeFileSync(
          join(out, `${service}.${f === "PDF_LINKED" ? "linked.pdf" : f.toLowerCase()}`),
          bytes,
        );
        done.push(f);
      } catch (err) {
        failures++;
        console.log(`${service} ${f}: FAIL ${(err as Error).message}`);
      }
    }
    console.log(
      `${service.padEnd(6)} ${done.join(" ")}  qa-blocking-fails=${
        qa
          .filter((c) => !c.passed && c.blocking)
          .map((c) => c.key)
          .join(",") || "none"
      }`,
    );
  }
  if (failures) {
    console.log(`${failures} failure(s)`);
    process.exit(1);
  }
}
void main();
