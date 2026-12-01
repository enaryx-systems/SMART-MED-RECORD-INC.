import puppeteer from "puppeteer";
import { PDFDocument, rgb, StandardFonts, type PDFPage } from "pdf-lib";
import { mmrStamp } from "../../workflow/formatting";

// PDF exports. Deliverables print from HTML via Chromium; the merged records,
// exhibits and the hyperlinked PDF are assembled with pdf-lib.

export async function htmlToPdf(html: string): Promise<Buffer> {
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    const pdf = await page.pdf({
      format: "Letter",
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate:
        '<div style="font-size:8pt;width:100%;text-align:center;font-family:Times New Roman">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
      margin: { top: "0.7in", bottom: "0.8in", left: "0.7in", right: "0.7in" },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}

/**
 * Hyperlinked PDF: the deliverable HTML ends with one placeholder page per
 * MMR page (anchors #mmr-N that every PDF REF links to). We draw each MMR
 * page onto its placeholder, so Chromium's internal links keep pointing at
 * the right page — and Alt+Left in Acrobat jumps back.
 */
export async function linkedPdf(
  deliverablePdfWithPlaceholders: Buffer,
  mmr: Buffer,
  mmrPages: number,
) {
  const doc = await PDFDocument.load(deliverablePdfWithPlaceholders);
  const source = await PDFDocument.load(mmr, { ignoreEncryption: true });
  const total = doc.getPageCount();
  const firstPlaceholder = total - mmrPages;
  if (firstPlaceholder < 1) throw new Error("Linked PDF layout mismatch.");
  const embedded = await doc.embedPdf(source, source.getPageIndices());
  embedded.forEach((ep, i) => {
    const page = doc.getPage(firstPlaceholder + i);
    page.setSize(ep.width, ep.height);
    page.drawRectangle({ x: 0, y: 0, width: ep.width, height: ep.height, color: rgb(1, 1, 1) });
    page.drawPage(ep, { x: 0, y: 0, width: ep.width, height: ep.height });
  });
  return Buffer.from(await doc.save());
}

export interface MmrSource {
  fileName: string;
  mimeType: string;
  bytes: Buffer;
}

/**
 * Merged Medical Records (Build Spec §8.2): every upload in order of receipt,
 * each page stamped 001… in the lower-left corner (x 24pt, y 18pt, Helvetica
 * 9pt, white box). Files that can't be read are reported, not silently lost.
 */
export async function buildMmr(sources: MmrSource[]) {
  const out = await PDFDocument.create();
  const skipped: string[] = [];
  const bookmarks: { fileName: string; start: number; end: number }[] = [];

  for (const src of sources) {
    const start = out.getPageCount() + 1;
    try {
      if (src.mimeType === "application/pdf") {
        const pdf = await PDFDocument.load(src.bytes, { ignoreEncryption: true });
        const pages = await out.copyPages(pdf, pdf.getPageIndices());
        pages.forEach((p) => out.addPage(p));
      } else if (src.mimeType === "image/png" || src.mimeType === "image/jpeg") {
        const img =
          src.mimeType === "image/png"
            ? await out.embedPng(src.bytes)
            : await out.embedJpg(src.bytes);
        // Fit onto a Letter page.
        const scale = Math.min(612 / img.width, 792 / img.height, 1);
        const page = out.addPage([612, 792]);
        page.drawImage(img, {
          x: (612 - img.width * scale) / 2,
          y: (792 - img.height * scale) / 2,
          width: img.width * scale,
          height: img.height * scale,
        });
      } else {
        skipped.push(src.fileName);
        continue;
      }
      bookmarks.push({ fileName: src.fileName, start, end: out.getPageCount() });
    } catch {
      skipped.push(src.fileName);
    }
  }

  const total = out.getPageCount();
  const font = await out.embedFont(StandardFonts.Helvetica);
  out.getPages().forEach((page: PDFPage, i: number) => {
    const label = mmrStamp(i + 1, total);
    const w = font.widthOfTextAtSize(label, 9);
    page.drawRectangle({ x: 22, y: 15, width: w + 4, height: 12, color: rgb(1, 1, 1) });
    page.drawText(label, { x: 24, y: 18, size: 9, font, color: rgb(0, 0, 0) });
  });
  out.setTitle("Merged Medical Records");
  return { bytes: Buffer.from(await out.save()), pageCount: total, skipped, bookmarks };
}

/** Exhibits (Build Spec §8.4): "Exhibit N" divider, then its MMR pages. */
export async function buildExhibits(mmr: Buffer, exhibits: { label: string; pages: number[] }[]) {
  const source = await PDFDocument.load(mmr, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const bold = await out.embedFont(StandardFonts.TimesRomanBold);
  const regular = await out.embedFont(StandardFonts.TimesRoman);
  const max = source.getPageCount();
  for (const [i, ex] of exhibits.entries()) {
    const divider = out.addPage([612, 792]);
    const title = `Exhibit ${i + 1}`;
    divider.drawText(title, {
      x: (612 - bold.widthOfTextAtSize(title, 28)) / 2,
      y: 420,
      size: 28,
      font: bold,
    });
    const label = ex.label.slice(0, 90);
    divider.drawText(label, {
      x: Math.max(36, (612 - regular.widthOfTextAtSize(label, 14)) / 2),
      y: 380,
      size: 14,
      font: regular,
    });
    const idx = ex.pages.filter((p) => p >= 1 && p <= max).map((p) => p - 1);
    const pages = await out.copyPages(source, idx);
    pages.forEach((p) => out.addPage(p));
  }
  out.setTitle("Exhibits");
  return Buffer.from(await out.save());
}
