"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, LoaderCircle, X } from "lucide-react";
import type { PDFDocumentProxy, PDFDocumentLoadingTask, RenderTask } from "pdfjs-dist";
import type { FieldBox, VisibleColumn } from "@/lib/invoice-api";
import { translateFieldError } from "@/lib/i18n";
import { readLogoFile } from "@/lib/logo";
import { translatePdfCanvasToEnglish } from "@/lib/pdf-translate";
import { useLocale } from "@/components/workspace-provider";
import { getFieldLabel, InvoiceFieldInput } from "./invoice-form";
import styles from "./editor.module.css";
import inlineStyles from "./pdf-inline.module.css";

function PdfPage({ pdf, pageNumber, fields, onFieldClick, onFieldChange, fieldValue, fieldError, interactiveDisabled, selectedField, translateLabels, onAddLine, canAddLine, visibleColumns, onToggleColumn }: {
  pdf: PDFDocumentProxy; pageNumber: number; fields: FieldBox[];
  onFieldClick?: (field: string) => void; onFieldChange?: (field: string, value: string) => void;
  fieldValue?: (field: string) => string; fieldError?: (field: string) => string | undefined;
  interactiveDisabled?: boolean; selectedField?: string | null; translateLabels?: boolean;
  onAddLine?: () => void; canAddLine?: boolean; visibleColumns?: VisibleColumn[]; onToggleColumn?: (col: VisibleColumn) => void;
}) {
  const locale = useLocale();
  const isDe = locale === "de";
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [logoDragging, setLogoDragging] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [width, setWidth] = useState(640);
  const [size, setSize] = useState({ width: 595.28, height: 841.89 });
  const [renderedPdf, setRenderedPdf] = useState<PDFDocumentProxy>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(entries => setWidth(Math.max(320, Math.round(entries[0].contentRect.width))));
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

  async function handleLogoFile(file: File) {
    if (!onFieldChange) return;
    setLogoError(null);
    try {
      const encoded = await readLogoFile(file, locale);
      onFieldChange("/logo_base64", encoded);
    } catch (cause) {
      setLogoError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  return <div className={styles.pageWrap}>
    <div ref={containerRef} className={styles.pdfPage} style={{ aspectRatio: `${size.width} / ${size.height}` }} aria-label={isDe ? `Rechnungsseite ${pageNumber}` : `Invoice page ${pageNumber}`}>
      <canvas ref={canvasRef} className={styles.pdfCanvas} aria-label={isDe ? `PDF-Seite ${pageNumber}` : `PDF page ${pageNumber}`} role="img" />
      {!renderedPdf && !error && <div className={styles.pageLoading}><LoaderCircle size={22} className="spinner" /><span>{isDe ? `Seite ${pageNumber} wird gerendert` : `Rendering page ${pageNumber}`}</span></div>}
      {error && <div className={styles.pageLoading} role="alert">{error}</div>}
      {renderedPdf && onFieldClick && fields.map((field, index) => {
        const position = { left: `${100 * field.x / size.width}%`, top: `${100 * field.y / size.height}%`, width: `${100 * field.width / size.width}%`, height: `${100 * field.height / size.height}%` };
        if (field.field === "/logo_base64") {
          const hasLogo = Boolean(fieldValue?.("/logo_base64"));
          const logoLabel = getFieldLabel("/logo_base64", locale);
          return <div key={`${field.field}-${index}`} className={`${inlineStyles.logoBox} ${logoDragging ? inlineStyles.logoDragging : ""}`} style={position} onDragOver={event => { event.preventDefault(); if (!interactiveDisabled) setLogoDragging(true); }} onDragLeave={() => setLogoDragging(false)} onDrop={event => {
            event.preventDefault();
            setLogoDragging(false);
            const dropped = event.dataTransfer.files?.[0];
            if (dropped && !interactiveDisabled) void handleLogoFile(dropped);
          }}>
            <input ref={logoInputRef} type="file" className="sr-only" accept="image/png,image/jpeg" disabled={interactiveDisabled} onChange={event => {
              const selected = event.target.files?.[0];
              event.target.value = "";
              if (selected) void handleLogoFile(selected);
            }} />
            <button type="button" data-pdf-field={field.field} className={styles.pdfField} style={{ inset: 0, width: "100%", height: "100%" }} disabled={interactiveDisabled} aria-label={logoLabel} title={hasLogo ? (isDe ? "Logo ersetzen (PNG/JPEG, max. 2 MB)" : "Replace logo (PNG/JPEG, max 2 MB)") : (isDe ? "Logo hochladen (PNG/JPEG, max. 2 MB)" : "Upload logo (PNG/JPEG, max 2 MB)")} onClick={() => logoInputRef.current?.click()} />
            {hasLogo && onFieldChange && <button type="button" className={inlineStyles.logoRemove} disabled={interactiveDisabled} aria-label={isDe ? "Logo entfernen" : "Remove logo"} title={isDe ? "Logo entfernen" : "Remove logo"} onClick={() => { setLogoError(null); onFieldChange("/logo_base64", ""); }}><X size={12} /></button>}
            {logoError && <span className={inlineStyles.errorText} role="alert">{logoError}</span>}
          </div>;
        }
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
      {renderedPdf && onFieldClick && (onAddLine || onToggleColumn) && (() => {
        const lineFields = fields.filter(f => /^\/lines\/\d+\//.test(f.field));
        if (!lineFields.length) return null;
        const bottom = Math.max(...lineFields.map(f => f.y + f.height));
        return (
          <div className={inlineStyles.tableControls} style={{ left: `${100 * 44 / size.width}%`, top: `${100 * (bottom + 7) / size.height}%` }}>
            {onAddLine && (
              <button type="button" className={inlineStyles.tableLink} disabled={interactiveDisabled || canAddLine === false} onClick={onAddLine}>
                {isDe ? "Zeile zufügen" : "Add line"}
              </button>
            )}
            {onToggleColumn && visibleColumns && (
              <div className={inlineStyles.tableColumnsWrap}>
                <button type="button" className={inlineStyles.tableLink} disabled={interactiveDisabled} aria-expanded={columnsOpen} onClick={() => setColumnsOpen(v => !v)}>
                  {isDe ? "Spalten konfigurieren" : "Configure columns"}
                </button>
                {columnsOpen && (
                  <div className={inlineStyles.tableColumnsPopover} role="group" aria-label={isDe ? "Tabellenspalten" : "Table columns"}>
                    {([
                      ["discount", isDe ? "Rabatt" : "Discount"],
                      ["tax", isDe ? "Steuer" : "Tax"],
                      ["unit", isDe ? "Einheit" : "Unit"],
                    ] as [VisibleColumn, string][]).map(([col, label]) => (
                      <label key={col}>
                        <input type="checkbox" checked={visibleColumns.includes(col)} onChange={() => onToggleColumn(col)} />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}
    </div>
    <span className={styles.pageCaption}>{isDe ? `Seite ${pageNumber} von ${pdf.numPages}` : `Page ${pageNumber} of ${pdf.numPages}`}</span>
  </div>;
}

export function PdfPreview({ base64, file, fields = [], onFieldClick, onFieldChange, fieldValue, fieldError, interactiveDisabled, selectedField, preserveDuringUpdate = false, nativeLanguagePdf = false, onAddLine, canAddLine, visibleColumns, onToggleColumn }: {
  base64?: string; file?: File; fields?: FieldBox[];
  onFieldClick?: (field: string) => void; onFieldChange?: (field: string, value: string) => void;
  fieldValue?: (field: string) => string; fieldError?: (field: string) => string | undefined;
  interactiveDisabled?: boolean; selectedField?: string | null; preserveDuringUpdate?: boolean; nativeLanguagePdf?: boolean;
  onAddLine?: () => void; canAddLine?: boolean; visibleColumns?: VisibleColumn[]; onToggleColumn?: (col: VisibleColumn) => void;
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
    if (!source) { setDisplayed(undefined); setError(undefined); setLoading(false); return; }
    setError(undefined);
    if (!preserveDuringUpdate) setDisplayed(undefined);
    setLoading(true);
    void (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const data = typeof source === "string"
        ? Uint8Array.from(atob(source), character => character.charCodeAt(0))
        : new Uint8Array(await source.arrayBuffer());
      loadingTask = pdfjs.getDocument({ data });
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
  const translateLabels = !nativeLanguagePdf && !isDe && Boolean(base64);
  return <div className={styles.pdfPages}>{error && <p className={styles.previewWarning} role="alert">{error}</p>}{Array.from({ length: displayed.pdf.numPages }, (_, index) => <PdfPage key={index + 1} pdf={displayed.pdf} pageNumber={index + 1} fields={visibleFields.filter(field => field.page === index + 1)} onFieldClick={onFieldClick} onFieldChange={onFieldChange} fieldValue={fieldValue} fieldError={fieldError} interactiveDisabled={interactiveDisabled} selectedField={selectedField} translateLabels={translateLabels} onAddLine={onAddLine} canAddLine={canAddLine} visibleColumns={visibleColumns} onToggleColumn={onToggleColumn} />)}</div>;
}
