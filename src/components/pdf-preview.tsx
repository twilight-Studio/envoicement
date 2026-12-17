"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, LoaderCircle } from "lucide-react";
import type { PDFDocumentProxy, PDFDocumentLoadingTask, RenderTask } from "pdfjs-dist";
import type { FieldBox } from "@/lib/invoice-api";
import { translateFieldError } from "@/lib/i18n";
import { translatePdfCanvasToEnglish } from "@/lib/pdf-translate";
import { useLocale } from "@/components/workspace-provider";
import { getFieldLabel, InvoiceFieldInput } from "./invoice-form";
import styles from "./editor.module.css";
import inlineStyles from "./pdf-inline.module.css";

function PdfPage({ pdf, pageNumber, fields, onFieldClick, onFieldChange, fieldValue, fieldError, interactiveDisabled, selectedField, translateLabels }: {
  pdf: PDFDocumentProxy; pageNumber: number; fields: FieldBox[];
  onFieldClick?: (field: string) => void; onFieldChange?: (field: string, value: string) => void;
  fieldValue?: (field: string) => string; fieldError?: (field: string) => string | undefined;
  interactiveDisabled?: boolean; selectedField?: string | null; translateLabels?: boolean;
}) {
  const locale = useLocale();
  const isDe = locale === "de";
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [size, setSize] = useState({ width: 595.28, height: 841.89 });
  const [renderedPdf, setRenderedPdf] = useState<PDFDocumentProxy>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(entries => { const next = entries[0]?.contentRect.width; if (next) setWidth(Math.round(next)); });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let disposed = false;
    let renderTask: RenderTask | undefined;
    setError(undefined);
    void (async () => {
      const page = await pdf.getPage(pageNumber);
      if (disposed || !canvasRef.current) return;
      const base = page.getViewport({ scale: 1 });
      const nextCanvas = document.createElement("canvas");
      const context = nextCanvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error(isDe ? "Ihr Browser konnte dieses PDF nicht darstellen." : "Your browser could not render this PDF.");
      const scale = width / base.width * Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale });
      nextCanvas.width = Math.ceil(viewport.width);
      nextCanvas.height = Math.ceil(viewport.height);
      renderTask = page.render({ canvas: nextCanvas, canvasContext: context, viewport });
      await renderTask.promise;
      if (translateLabels) {
        await translatePdfCanvasToEnglish(page, nextCanvas, scale);
      }
      if (disposed || !canvasRef.current) return;
      const canvas = canvasRef.current;
      canvas.width = nextCanvas.width;
      canvas.height = nextCanvas.height;
      canvas.getContext("2d")?.drawImage(nextCanvas, 0, 0);
      setSize({ width: base.width, height: base.height });
      setRenderedPdf(pdf);
    })().catch((cause: unknown) => { if (!disposed && !(cause instanceof Error && cause.name === "RenderingCancelledException")) setError(cause instanceof Error ? cause.message : (isDe ? "Diese Seite konnte nicht dargestellt werden." : "Unable to render this page.")); });
    return () => { disposed = true; renderTask?.cancel(); };
  }, [pdf, pageNumber, width, isDe, translateLabels]);
  return <div className={styles.pageWrap}>
    <div ref={containerRef} className={styles.pdfPage} style={{ aspectRatio: `${size.width} / ${size.height}` }} aria-label={isDe ? `Rechnungsseite ${pageNumber}` : `Invoice page ${pageNumber}`}>
      <canvas ref={canvasRef} className={styles.pdfCanvas} aria-label={isDe ? `PDF-Seite ${pageNumber}` : `PDF page ${pageNumber}`} role="img" />
      {!renderedPdf && !error && <div className={styles.pageLoading}><LoaderCircle size={22} className="spinner" /><span>{isDe ? `Seite ${pageNumber} wird gerendert` : `Rendering page ${pageNumber}`}</span></div>}
      {error && <div className={styles.pageLoading} role="alert">{error}</div>}
      {renderedPdf && onFieldClick && fields.map((field, index) => {
        const position = { left: `${100 * field.x / size.width}%`, top: `${100 * field.y / size.height}%`, width: `${100 * field.width / size.width}%`, height: `${100 * field.height / size.height}%` };
        const active = selectedField === field.field && onFieldChange && fieldValue && !interactiveDisabled;
        const rawError = fieldError?.(field.field);
        const errorMessage = rawError ? translateFieldError(rawError, locale) : undefined;
        const fieldLabel = getFieldLabel(field.field, locale);
        return active ? <div key={`${field.field}-${index}`} className={`${inlineStyles.inlineField} ${errorMessage ? inlineStyles.inlineError : ""}`} style={position} data-pdf-field={field.field}>
          <span className={inlineStyles.inlineLabel}>{fieldLabel}</span>
          <InvoiceFieldInput path={field.field} value={fieldValue(field.field)} error={errorMessage} onChange={value => onFieldChange(field.field, value)} autoFocus />
          {errorMessage && <span className={inlineStyles.errorText} role="alert">{errorMessage}</span>}
        </div> : <button key={`${field.field}-${index}`} type="button" data-pdf-field={field.field} className={`${styles.pdfField} ${errorMessage ? inlineStyles.invalidHit : ""}`} disabled={interactiveDisabled} aria-label={isDe ? `${fieldLabel} bearbeiten` : `Edit ${fieldLabel}`} title={errorMessage ? `${fieldLabel}: ${errorMessage}` : fieldLabel} onClick={() => onFieldClick(field.field)} style={position} />;
      })}
    </div>
    <span className={styles.pageCaption}>{isDe ? `Seite ${pageNumber} von ${pdf.numPages}` : `Page ${pageNumber} of ${pdf.numPages}`}</span>
  </div>;
}

export function PdfPreview({ base64, file, fields = [], onFieldClick, onFieldChange, fieldValue, fieldError, interactiveDisabled, selectedField, preserveDuringUpdate = false }: {
  base64?: string; file?: File; fields?: FieldBox[];
  onFieldClick?: (field: string) => void; onFieldChange?: (field: string, value: string) => void;
  fieldValue?: (field: string) => string; fieldError?: (field: string) => string | undefined;
  interactiveDisabled?: boolean; selectedField?: string | null; preserveDuringUpdate?: boolean;
}) {
  const locale = useLocale();
  const isDe = locale === "de";
  const [displayed, setDisplayed] = useState<{ pdf: PDFDocumentProxy; source: string | File; fields: FieldBox[] }>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const source = file ?? base64;
  useEffect(() => {
    let disposed = false;
    let loadingTask: PDFDocumentLoadingTask | undefined;
    if (!preserveDuringUpdate) setDisplayed(undefined);
    setError(undefined);
    setLoading(!!(base64 || file));
    if (!base64 && !file) { setDisplayed(undefined); return; }
    void (async () => {
      const pdfjs = await import("pdfjs-dist");
      if (disposed) return;
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const bytes = file ? new Uint8Array(await file.arrayBuffer()) : Uint8Array.from(atob(base64!), char => char.charCodeAt(0));
      if (disposed) return;
      loadingTask = pdfjs.getDocument({ data: bytes });
      const document = await loadingTask.promise;
      if (disposed) { void loadingTask.destroy(); return; }
      setDisplayed({ pdf: document, source: file ?? base64!, fields });
      setLoading(false);
    })().catch((cause: unknown) => { if (!disposed) { setError(cause instanceof Error ? cause.message : (isDe ? "Dieses PDF konnte nicht geöffnet werden." : "This PDF could not be opened.")); setLoading(false); } });
    return () => { disposed = true; void loadingTask?.destroy(); };
  // The PDF bytes and field rectangles arrive in the same response.
  // Keep the old rectangles with the old document until the replacement loads.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base64, file, preserveDuringUpdate, isDe]);
  if (!displayed && error) return <div className={styles.emptyPreview} role="alert"><FileText size={32} /><h3>{isDe ? "PDF-Vorschau nicht verfügbar" : "PDF preview unavailable"}</h3><p>{error}</p></div>;
  if (!displayed && loading) return <div className={styles.emptyPreview} role="status"><LoaderCircle size={30} className="spinner" /><p>{isDe ? "Dokument wird vorbereitet…" : "Preparing your document…"}</p></div>;
  if (!displayed) return <div className={styles.emptyPreview}><span className={styles.previewIcon}><FileText size={34} strokeWidth={1.4} /></span><h3>{isDe ? "Ihre Rechnung nimmt Gestalt an" : "Your invoice, coming together"}</h3><p>{isDe ? <>Ihre Live-A4-Vorschau erscheint hier.<br />Beginnen Sie mit Ihren Angaben oder laden Sie ein Beispiel.</> : <>Your live A4 preview will appear here.<br />Start with your details or load a sample.</>}</p><span className={styles.previewFootnote}>{isDe ? "Änderungen bleiben in dieser Sitzung" : "Changes stay in this session"}</span></div>;
  const current = displayed.source === source;
  const visibleFields = current ? fields : displayed.fields;
  const translateLabels = !isDe && Boolean(base64);
  return <div className={styles.pdfPages}>{error && <p className={styles.previewWarning} role="alert">{error}</p>}{Array.from({ length: displayed.pdf.numPages }, (_, index) => <PdfPage key={index + 1} pdf={displayed.pdf} pageNumber={index + 1} fields={visibleFields.filter(field => field.page === index + 1)} onFieldClick={onFieldClick} onFieldChange={onFieldChange} fieldValue={fieldValue} fieldError={fieldError} interactiveDisabled={interactiveDisabled} selectedField={selectedField} translateLabels={translateLabels} />)}</div>;
}

export default PdfPreview;
