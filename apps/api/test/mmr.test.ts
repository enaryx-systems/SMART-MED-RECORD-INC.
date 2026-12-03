import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { degrees, PDFDict, PDFDocument, PDFHexString, PDFName, StandardFonts } from "pdf-lib";
import { buildMmr, stampPlacement } from "../src/modules/deliverables/exporters/pdf";

// Synthetic one-file-per-call PDFs; no real records.
async function pdf(pages: number, rotate = 0) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([612, 792]);
    p.drawText(`Synthetic page ${i + 1}`, { x: 50, y: 700, size: 12, font });
    if (rotate) p.setRotation(degrees(rotate));
  }
  return Buffer.from(await doc.save());
}

describe("merged medical records", () => {
  it("places the stamp at the visual lower right for every rotation", () => {
    const box = { x: 0, y: 0, width: 612, height: 792 };
    assert.deepEqual(stampPlacement(box, 0, 30), { x: 612 - 29 - 30, y: 21, rotate: 0 });
    assert.deepEqual(stampPlacement(box, 90, 30), { x: 612 - 21, y: 792 - 29 - 30, rotate: 90 });
    assert.deepEqual(stampPlacement(box, 180, 30), { x: 29 + 30, y: 792 - 21, rotate: 180 });
    assert.deepEqual(stampPlacement(box, 270, 30), { x: 21, y: 29 + 30, rotate: 270 });
    // Crop boxes that don't start at 0,0 are honoured.
    assert.deepEqual(stampPlacement({ ...box, x: 10, y: 20 }, 0, 30), {
      x: 10 + 612 - 29 - 30,
      y: 20 + 21,
      rotate: 0,
    });
  });

  it("merges in order, numbers every page and bookmarks each document", async () => {
    const mmr = await buildMmr([
      { fileName: "ER Record.pdf", mimeType: "application/pdf", bytes: await pdf(2) },
      { fileName: "notes.docx", mimeType: "application/msword", bytes: Buffer.from("x") },
      { fileName: "MRI Report.pdf", mimeType: "application/pdf", bytes: await pdf(3, 90) },
    ]);
    assert.equal(mmr.pageCount, 5);
    assert.deepEqual(mmr.skipped, ["notes.docx"]);
    assert.deepEqual(mmr.bookmarks, [
      { fileName: "ER Record.pdf", start: 1, end: 2 },
      { fileName: "MRI Report.pdf", start: 3, end: 5 },
    ]);
    const out = await PDFDocument.load(mmr.bytes);
    const outlines = out.catalog.lookup(PDFName.of("Outlines"), PDFDict);
    assert.equal(outlines.get(PDFName.of("Count"))?.toString(), "2");
    const first = outlines.lookup(PDFName.of("First"), PDFDict);
    assert.equal(first.lookup(PDFName.of("Title"), PDFHexString).decodeText(), "ER Record");
  });
});
