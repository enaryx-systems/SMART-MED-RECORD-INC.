import puppeteer from "puppeteer";
import {
  degrees,
  PDFDocument,
  PDFHexString,
  PDFName,
  rgb,
  StandardFonts,
  type PDFPage,
  type PDFRef,
} from "pdf-lib";
import { mmrStamp } from "../../workflow/formatting";

// PDF exports. Deliverables print from HTML via Chromium; the merged records,
// exhibits and the hyperlinked PDF are assembled with pdf-lib.

export async function htmlToPdf(
  html: string,
  opts: { headerTemplate?: string | null } = {},
): Promise<Buffer> {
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
      headerTemplate: opts.headerTemplate || "<span></span>",
      footerTemplate:
        '<div style="font-size:8pt;width:100%;text-align:center;font-family:Times New Roman">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
      margin: {
        top: opts.headerTemplate ? "1.15in" : "0.7in",
        bottom: "0.8in",
        left: "0.7in",
        right: "0.7in",
      },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}

/** A thin black frame around every page (the Narrative Summary's page border). */
export async function framePages(pdf: Buffer): Promise<Buffer> {
  const doc = await PDFDocument.load(pdf);
  const inset = 0.4 * 72;
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    page.drawRectangle({
      x: inset,
      y: inset,
      width: width - 2 * inset,
      height: height - 2 * inset,
      borderColor: rgb(0, 0, 0),
      borderWidth: 0.75,
    });
  }
  return Buffer.from(await doc.save());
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

/** MMR page stamp, as in the firm's reference MMR: Times Bold 16pt, dark red, lower right. */
export const MMR_STAMP = { size: 16, right: 29, bottom: 21, color: rgb(0.5, 0, 0) };

/**
 * Where to draw a stamp so it sits `right`/`bottom` points from the visual
 * lower-right corner and reads upright, whatever the page's /Rotate.
 */
export function stampPlacement(
  box: { x: number; y: number; width: number; height: number },
  rotation: number,
  textWidth: number,
  right = MMR_STAMP.right,
  bottom = MMR_STAMP.bottom,
) {
  const { x, y, width: w, height: h } = box;
  switch (((rotation % 360) + 360) % 360) {
    case 90:
      return { x: x + w - bottom, y: y + h - right - textWidth, rotate: 90 };
    case 180:
      return { x: x + right + textWidth, y: y + h - bottom, rotate: 180 };
    case 270:
      return { x: x + bottom, y: y + right + textWidth, rotate: 270 };
    default:
      return { x: x + w - right - textWidth, y: y + bottom, rotate: 0 };
  }
}

/** One bookmark per merged document (title = file name without extension). */
function addOutline(doc: PDFDocument, items: { title: string; pageIndex: number }[]) {
  if (!items.length) return;
  const ctx = doc.context;
  const root = ctx.nextRef();
  const refs: PDFRef[] = items.map(() => ctx.nextRef());
  items.forEach((it, i) => {
    ctx.assign(
      refs[i],
      ctx.obj({
        Title: PDFHexString.fromText(it.title),
        Parent: root,
        Dest: [doc.getPage(it.pageIndex).ref, "Fit"],
        ...(i > 0 ? { Prev: refs[i - 1] } : {}),
        ...(i < items.length - 1 ? { Next: refs[i + 1] } : {}),
      }),
    );
  });
  ctx.assign(
    root,
    ctx.obj({ Type: "Outlines", First: refs[0], Last: refs[refs.length - 1], Count: refs.length }),
  );
  doc.catalog.set(PDFName.of("Outlines"), root);
  doc.catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));
}

const bookmarkTitle = (fileName: string) => fileName.replace(/\.[a-z0-9]{2,5}$/i, "").trim();

/**
 * Merged Medical Records (Build Spec §8.2): every upload in order of receipt,
 * each page stamped 001… in the lower-right corner (Times Bold 16pt, dark
 * red — the firm's reference MMR), with one bookmark per source document.
 * Files that can't be read are reported, not silently lost.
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
  const font = await out.embedFont(StandardFonts.TimesRomanBold);
  out.getPages().forEach((page: PDFPage, i: number) => {
    const label = mmrStamp(i + 1, total);
    const at = stampPlacement(
      page.getCropBox(),
      page.getRotation().angle,
      font.widthOfTextAtSize(label, MMR_STAMP.size),
    );
    page.drawText(label, {
      x: at.x,
      y: at.y,
      size: MMR_STAMP.size,
      font,
      color: MMR_STAMP.color,
      rotate: degrees(at.rotate),
    });
  });
  addOutline(
    out,
    bookmarks.map((b) => ({ title: bookmarkTitle(b.fileName), pageIndex: b.start - 1 })),
  );
  out.setTitle("Merged Medical Records");
  return { bytes: Buffer.from(await out.save()), pageCount: total, skipped, bookmarks };
}

/** Exhibits (Build Spec §8.4): an "Exhibit N" divider (title only, as in the reference), then its MMR pages. */
export async function buildExhibits(mmr: Buffer, exhibits: { label: string; pages: number[] }[]) {
  const source = await PDFDocument.load(mmr, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const bold = await out.embedFont(StandardFonts.TimesRomanBold);
  const max = source.getPageCount();
  for (const [i, ex] of exhibits.entries()) {
    const divider = out.addPage([612, 792]);
    const title = `Exhibit ${i + 1}`;
    divider.drawText(title, {
      x: (612 - bold.widthOfTextAtSize(title, 28)) / 2,
      y: 560,
      size: 28,
      font: bold,
    });
    const idx = ex.pages.filter((p) => p >= 1 && p <= max).map((p) => p - 1);
    const pages = await out.copyPages(source, idx);
    pages.forEach((p) => out.addPage(p));
  }
  out.setTitle("Exhibits");
  return Buffer.from(await out.save());
}
