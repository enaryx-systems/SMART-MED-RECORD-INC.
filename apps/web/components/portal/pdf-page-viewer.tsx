"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, Loader2, Maximize, Minus, Plus } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";

/**
 * PDF viewer for phones and tablets, where the browser's built-in viewer in
 * an iframe cuts pages off, can't zoom out and often won't render at all.
 * Draws ONE page at a time with PDF.js (cheap on 100s-of-pages records),
 * fitted to the width, with big prev/next buttons, swipe, zoom and a text
 * layer so text-based pages can be selected and copied. Scanned pages are
 * images — there is no text in them to select.
 */
export function PdfPageViewer({
  url,
  page,
  onPageChange,
}: {
  url: string;
  page: number;
  onPageChange: (page: number) => void;
}) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(1); // 1 = fit width
  const [width, setWidth] = useState(0);
  const [rendering, setRendering] = useState(true);
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [pageSize, setPageSize] = useState<{ w: number; h: number; scale: number } | null>(null);

  const total = doc?.numPages ?? 0;
  const go = useCallback(
    (p: number) => {
      if (!total) return;
      onPageChange(Math.min(total, Math.max(1, p)));
    },
    [total, onPageChange],
  );

  // Load the document once per URL.
  useEffect(() => {
    let cancelled = false;
    let task: { destroy: () => Promise<void> } | null = null;
    setDoc(null);
    setError("");
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url,
        ).toString();
        const loading = pdfjs.getDocument({ url });
        task = loading;
        const loaded = await loading.promise;
        if (!cancelled) setDoc(loaded);
      } catch {
        if (!cancelled) setError("Could not open this PDF.");
      }
    })();
    return () => {
      cancelled = true;
      void task?.destroy();
    };
  }, [url]);

  // Track the available width so "fit" follows rotation / resizing.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Render the current page (canvas + selectable text layer).
  useEffect(() => {
    if (!doc || !width) return;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    setRendering(true);
    (async () => {
      const pdfjs = await import("pdfjs-dist");
      const p = await doc.getPage(Math.min(page, doc.numPages));
      if (cancelled) return;
      const base = p.getViewport({ scale: 1 });
      const scale = ((width - 16) / base.width) * zoom;
      const viewport = p.getViewport({ scale });
      const canvas = canvasRef.current;
      const text = textRef.current;
      if (!canvas || !text) return;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;
      setPageSize({ w: viewport.width, h: viewport.height, scale });
      const render = p.render({
        canvas,
        viewport,
        transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
      });
      task = render;
      try {
        await render.promise;
      } catch {
        return; // cancelled by a newer render
      }
      if (cancelled) return;
      text.replaceChildren();
      await new pdfjs.TextLayer({
        textContentSource: p.streamTextContent(),
        container: text,
        viewport,
      })
        .render()
        .catch(() => undefined);
      if (!cancelled) setRendering(false);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, page, width, zoom]);

  // Swipe left/right to turn pages (only when not zoomed in, so panning works).
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touch.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touch.current;
    touch.current = null;
    if (!start || zoom > 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(t.clientY - start.y) * 1.5)
      go(dx < 0 ? page + 1 : page - 1);
  };

  const zoomBy = (f: number) => setZoom((z) => Math.min(4, Math.max(0.5, +(z * f).toFixed(2))));
  const btn =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/15 disabled:opacity-30";

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#525659]">
      <div
        ref={boxRef}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        className="relative min-h-0 flex-1 overflow-auto"
      >
        {error && <p className="m-4 rounded-lg bg-white px-3 py-2 text-sm text-red-700">{error}</p>}
        {!error && (!doc || rendering) && (
          <div className="pointer-events-none absolute inset-x-0 top-6 z-10 flex justify-center">
            <span className="flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-xs text-white">
              <Loader2 size={14} className="animate-spin" /> Loading page…
            </span>
          </div>
        )}
        <div
          className="relative mx-auto my-2 bg-white shadow-lg"
          style={pageSize ? { width: pageSize.w, height: pageSize.h } : { width: 0, height: 0 }}
        >
          <canvas ref={canvasRef} className="block" />
          <div
            ref={textRef}
            className="pdf-text-layer"
            style={
              {
                "--scale-factor": pageSize?.scale ?? 1,
                "--total-scale-factor": pageSize?.scale ?? 1,
              } as CSSProperties
            }
          />
        </div>
      </div>

      {/* thumb-friendly toolbar */}
      <div className="flex shrink-0 items-center justify-between gap-1 border-t border-white/10 bg-[#3b3e40] px-2 py-1.5">
        <button
          type="button"
          className={btn}
          onClick={() => go(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page"
        >
          <ChevronLeft size={22} />
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={btn}
            onClick={() => zoomBy(1 / 1.25)}
            aria-label="Zoom out"
          >
            <Minus size={18} />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="flex h-9 items-center gap-1 rounded-full px-3 text-xs font-semibold tabular-nums text-white hover:bg-white/15"
            aria-label="Fit to width"
            title="Fit to width"
          >
            {zoom === 1 ? <Maximize size={14} /> : `${Math.round(zoom * 100)}%`}
          </button>
          <button type="button" className={btn} onClick={() => zoomBy(1.25)} aria-label="Zoom in">
            <Plus size={18} />
          </button>
        </div>
        <span className="min-w-[4.5rem] text-center text-xs font-semibold tabular-nums text-white">
          {page} / {total || "…"}
        </span>
        <button
          type="button"
          className={btn}
          onClick={() => go(page + 1)}
          disabled={!total || page >= total}
          aria-label="Next page"
        >
          <ChevronRight size={22} />
        </button>
      </div>
    </div>
  );
}

/** True on phones / tablets (below the `lg` breakpoint). */
export function useIsCompact() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const update = () => setCompact(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return compact;
}
