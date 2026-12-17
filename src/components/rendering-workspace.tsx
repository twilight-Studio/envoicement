"use client";

import { useEffect, useRef, useState } from "react";
import { strFromU8, unzipSync } from "fflate";
import { ArrowDownToLine, ArrowRight, Check, CheckCircle2, FileArchive, FileText, LoaderCircle, ScanText, X, XCircle } from "lucide-react";
import { api, saveDownload } from "@/lib/api";
import type { ConversionReport, Download } from "@/lib/invoice-api";
import type { Locale } from "@/lib/i18n";
import { ApiError, EmptyState, FileDropzone, Notice, PageHeading } from "@/components/ui";
import { useWorkspace } from "@/components/workspace-provider";
import { RuleIssues } from "./validation-workspace";
import styles from "./document-tools.module.css";

async function readReport(blob: Blob, locale: Locale): Promise<ConversionReport> {
  const isDe = locale === "de";
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const archive = unzipSync(bytes, { filter: entry => {
    if (entry.name !== "report.json") return false;
    if (entry.originalSize > 1024 * 1024) throw new Error(isDe ? "Der Stapelbericht ist für die Anzeige zu groß. Laden Sie die ZIP-Datei herunter." : "The batch report is too large to display. Download the ZIP to review it.");
    return true;
  } });
  if (!archive["report.json"]) throw new Error(isDe ? "Das Antwort-ZIP enthält keine report.json. Laden Sie das Archiv herunter, um den Inhalt zu prüfen." : "The response ZIP has no report.json. Download the archive to inspect its contents.");
  const report: unknown = JSON.parse(strFromU8(archive["report.json"]));
  if (!Array.isArray(report) || report.length > 20 || report.some(row => !row || typeof row !== "object" || typeof row.file !== "string" || ["output", "error", "validation"].filter(key => key in row).length !== 1 || ("output" in row && typeof row.output !== "string") || ("error" in row && (!row.error || typeof row.error.message !== "string")) || ("validation" in row && (!row.validation || !Array.isArray(row.validation.issues))))) throw new Error(isDe ? "Der Stapelbericht hat ein unerwartetes Format. Laden Sie die ZIP-Datei herunter." : "The batch report has an unexpected format. Download the ZIP to inspect it.");
  return report as ConversionReport;
}

export function RenderingWorkspace() {
  const { addActivity, locale } = useWorkspace();
  const isDe = locale === "de";
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [output, setOutput] = useState<Download | null>(null);
  const [report, setReport] = useState<ConversionReport | null>(null);
  const [reportError, setReportError] = useState<unknown>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (output?.mediaType !== "application/pdf") { setPreviewUrl(null); return; }
    const url = URL.createObjectURL(output.blob); setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [output]);

  function selectFiles(next: File[]) {
    controller.current?.abort(); setFiles(next); setBusy(false); setError(null); setOutput(null); setReport(null); setReportError(null);
  }

  async function render() {
    if (!files.length) return;
    if (files.length > 20 || files.some(file => file.size > 20 * 1024 * 1024) || files.reduce((total, file) => total + file.size, 0) > 40 * 1024 * 1024) { setError(new Error(isDe ? "Wählen Sie höchstens 20 Dateien mit je max. 20 MiB und einer Gesamtgröße von max. 40 MiB." : "Choose up to 20 files, each 20 MiB or smaller, with a combined size of no more than 40 MiB.")); return; }
    if (files.some(file => !/\.(xml|zip)$/i.test(file.name))) { setError(new Error(isDe ? "Wählen Sie XML-Rechnungsdateien oder ein ZIP mit XML-Rechnungen." : "Choose XML invoice files or a ZIP containing XML invoices.")); return; }
    controller.current?.abort(); const next = new AbortController(); controller.current = next;
    setBusy(true); setError(null); setOutput(null); setReport(null); setReportError(null);
    const batch = files.length > 1 || /\.zip$/i.test(files[0].name);
    try {
      const result = batch ? await api.toPdfBatch(files, next.signal, locale) : await api.toPdf(files[0], next.signal, locale);
      if (next.signal.aborted) return;
      setOutput(result);
      if (batch) {
        try {
          const summary = await readReport(result.blob, locale);
          if (next.signal.aborted) return;
          setReport(summary);
          addActivity({ type: "rendered", title: isDe ? "Stapel-PDF-Erstellung abgeschlossen" : "Batch PDF rendering completed", detail: isDe ? `${summary.filter(row => "output" in row).length} von ${summary.length} Rechnungen erstellt` : `${summary.filter(row => "output" in row).length} of ${summary.length} invoices rendered` });
        } catch (failure) { if (!next.signal.aborted) setReportError(failure); }
      } else addActivity({ type: "rendered", title: isDe ? "Lesbares PDF erstellt" : "Readable PDF created", detail: files[0].name });
    } catch (failure) { if (!next.signal.aborted) setError(failure); }
    finally { if (!next.signal.aborted) setBusy(false); }
  }

  const successes = report?.filter(row => "output" in row).length ?? 0;
  return <>
    <PageHeading eyebrow={isDe ? "04 / DARSTELLEN" : "04 / RENDER"} title={isDe ? "XML in lesbares PDF umwandeln" : "Turn XML into a readable PDF"} description={isDe ? "Laden Sie CII- oder UBL-XML hoch. Das erzeugte PDF bettet das Original-XML ein." : "Upload CII or UBL XML. The generated PDF includes the original XML."} />
    <div className={styles.uploadLayout}><section className={`card ${styles.uploadCard}`}><div className={styles.stepHeading}><span className={styles.stepNumber}>01</span><div><h2>{isDe ? "Rechnungs-XML hochladen" : "Upload invoice XML"}</h2><p className="muted">{isDe ? "Eine Rechnung oder ein ganzer Stapel" : "One invoice or a whole batch"}</p></div></div><FileDropzone files={files} onFiles={selectFiles} accept=".xml,.zip,application/xml,text/xml,application/zip" multiple label={isDe ? "XML-Dateien hier ablegen" : "Drop XML files here"} description={isDe ? "Dateien durchsuchen · XML oder ZIP, je bis 20 MiB" : "Browse files · XML or ZIP, up to 20 MiB each"} />
      <div className={styles.uploadActions}><span className="muted">{isDe ? "Stapelergebnisse enthalten einen Einzelbericht." : "Batch results include an individual report."}</span>{busy ? <button className="button button-secondary" onClick={() => { controller.current?.abort(); setBusy(false); }}><X size={16} />{isDe ? "Abbrechen" : "Cancel"}</button> : <button className="button button-primary" disabled={!files.length} onClick={render}><FileText size={17} />{isDe ? (files.length > 1 || (files[0] && /\.zip$/i.test(files[0].name)) ? "PDFs erstellen" : "PDF erstellen") : `Create ${files.length > 1 || (files[0] && /\.zip$/i.test(files[0].name)) ? "PDFs" : "PDF"}`}<ArrowRight size={16} /></button>}</div>
      {busy && <div role="status" className={styles.loading}><LoaderCircle size={18} className={styles.spin} /><div><strong>{isDe ? "Lesbare Dokumente werden erstellt" : "Creating readable documents"}</strong><span>{isDe ? "Jede Rechnung wird vor der PDF-Erzeugung geprüft." : "Each invoice is checked before its PDF is generated."}</span></div></div>}
    </section><aside className={`card ${styles.guideCard}`}><span className={styles.guideIcon}><ScanText size={24} /></span><h3>{isDe ? "Jedes Detail, klar lesbar." : "Every detail, easy to read."}</h3><p>{isDe ? "Verwandeln Sie strukturierte Rechnungsdaten in ein Dokument zum Öffnen, Teilen und Archivieren." : "Turn structured invoice data into a document you can open, share, and archive."}</p><ul><li><Check size={15} />{isDe ? "CII- und UBL-Rechnungs-XML" : "CII and UBL invoice XML"}</li><li><Check size={15} />{isDe ? "Original-XML im PDF eingebettet" : "Original XML included in the PDF"}</li><li><Check size={15} />{isDe ? "ZIP-Download für mehrere Rechnungen" : "ZIP download for multiple invoices"}</li></ul><div className={styles.guideNote}>{isDe ? "Manche Dateien können die Prüfung nicht bestehen. Der Stapelbericht zeigt das Ergebnis für jedes Dokument." : "Some inputs may fail validation. The batch report shows the outcome for every document."}</div></aside></div>
    <ApiError error={error} />
    {output && <section className={`card ${styles.resultCard}`}><div className={styles.sectionHeader}><div><p className="eyebrow">{output.mediaType === "application/zip" ? (isDe ? "Stapelergebnis" : "Batch output") : (isDe ? "Ihr Dokument" : "Your document")}</p><h2>{output.mediaType === "application/zip" ? (isDe ? "Ergebnisarchiv ist bereit" : "Result archive is ready") : (isDe ? "Ihr PDF ist bereit" : "Your PDF is ready")}</h2><p className="muted">{output.filename}</p></div><button className="button button-primary" onClick={() => saveDownload(output)}><ArrowDownToLine size={17} />{isDe ? `${output.mediaType === "application/zip" ? "ZIP" : "PDF"} herunterladen` : `Download ${output.mediaType === "application/zip" ? "ZIP" : "PDF"}`}</button></div>
      {previewUrl && <iframe className={styles.pdfPreview} src={previewUrl} title={isDe ? "Vorschau des erzeugten Rechnungs-PDFs" : "Generated invoice PDF preview"} />}
      {report && <><div className={styles.counts}><span className={styles.valid}>{isDe ? `${successes} erstellt` : `${successes} generated`}</span><span className={styles.invalid}>{isDe ? `${report.length - successes} fehlgeschlagen` : `${report.length - successes} unsuccessful`}</span><span className="muted">{isDe ? `${report.length} gesamt` : `${report.length} total`}</span></div>{successes === 0 && <Notice tone="warning">{isDe ? "Es wurden keine PDFs erstellt. Die ZIP-Datei enthält den Bericht mit den Gründen für jedes Dokument." : "No PDFs were generated. The ZIP contains the report explaining why each document could not be rendered."}</Notice>}<div className={styles.batchResults}>{report.map((row, index) => <div className={styles.renderRow} key={index}><div className={styles.renderRowTitle}><span className={styles.rowNumber}>{String(index + 1).padStart(2, "0")}</span>{"output" in row ? <CheckCircle2 size={18} className={styles.successIcon} /> : <XCircle size={18} className={styles.errorIcon} />}<strong>{row.file}</strong><span className={`${styles.status} ${"output" in row ? styles.valid : styles.invalid}`}>{"output" in row ? (isDe ? "Erstellt" : "Generated") : "validation" in row ? (isDe ? "Prüfung fehlgeschlagen" : "Validation failed") : (isDe ? "Nicht darstellbar" : "Could not render")}</span></div>{"output" in row ? <p className={styles.outputName}><FileText size={14} />{row.output}</p> : "error" in row ? <div className={styles.batchBody}><ApiError error={new Error(`${row.error.code}: ${row.error.message}`)} /></div> : <div className={styles.batchBody}><RuleIssues issues={row.validation.issues} /></div>}</div>)}</div><p className={styles.caption}><FileArchive size={14} />{isDe ? "Das ZIP enthält die erzeugten PDFs und die report.json mit allen Ergebnissen." : "The ZIP includes generated PDFs and report.json with all document outcomes."}</p></>}
      <ApiError error={reportError} />
    </section>}
    {!output && !busy && !error && <EmptyState title={isDe ? "Lesbare Rechnungen beginnen hier" : "Readable invoices start here"} description={isDe ? "CII- oder UBL-XML hochladen, um ein PDF zu erzeugen. Mehrere Rechnungen werden als ZIP zurückgegeben." : "Upload CII or UBL XML to generate a PDF. Multiple invoices are returned together in a ZIP."}><FileText size={32} /></EmptyState>}
  </>;
}
