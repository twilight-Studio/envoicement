"use client";

import { useEffect, useRef, useState } from "react";
import { strFromU8, unzipSync } from "fflate";
import { ArrowDownToLine, ArrowRight, Check, CheckCircle2, FileArchive, FileText, LoaderCircle, ScanText, X, XCircle } from "lucide-react";
import { api, saveDownload } from "@/lib/api";
import type { ConversionReport, Download } from "@/lib/invoice-api";
import { ApiError, EmptyState, FileDropzone, Notice, PageHeading } from "@/components/ui";
import { useWorkspace } from "@/components/workspace-provider";
import { RuleIssues } from "./validation-workspace";
import styles from "./document-tools.module.css";

async function readReport(blob: Blob): Promise<ConversionReport> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const archive = unzipSync(bytes, { filter: entry => {
    if (entry.name !== "report.json") return false;
    if (entry.originalSize > 1024 * 1024) throw new Error("The batch report is too large to display. Download the ZIP to review it.");
    return true;
  } });
  if (!archive["report.json"]) throw new Error("The response ZIP has no report.json. Download the archive to inspect its contents.");
  const report: unknown = JSON.parse(strFromU8(archive["report.json"]));
  if (!Array.isArray(report) || report.length > 20 || report.some(row => !row || typeof row !== "object" || typeof row.file !== "string" || ["output", "error", "validation"].filter(key => key in row).length !== 1 || ("output" in row && typeof row.output !== "string") || ("error" in row && (!row.error || typeof row.error.message !== "string")) || ("validation" in row && (!row.validation || !Array.isArray(row.validation.issues))))) throw new Error("The batch report has an unexpected format. Download the ZIP to inspect it.");
  return report as ConversionReport;
}

export function RenderingWorkspace() {
  const { addActivity } = useWorkspace();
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
    if (files.length > 20 || files.some(file => file.size > 20 * 1024 * 1024) || files.reduce((total, file) => total + file.size, 0) > 40 * 1024 * 1024) { setError(new Error("Choose up to 20 files, each 20 MiB or smaller, with a combined size of no more than 40 MiB.")); return; }
    if (files.some(file => !/\.(xml|zip)$/i.test(file.name))) { setError(new Error("Choose XML invoice files or a ZIP containing XML invoices.")); return; }
    controller.current?.abort(); const next = new AbortController(); controller.current = next;
    setBusy(true); setError(null); setOutput(null); setReport(null); setReportError(null);
    const batch = files.length > 1 || /\.zip$/i.test(files[0].name);
    try {
      const result = batch ? await api.toPdfBatch(files, next.signal) : await api.toPdf(files[0], next.signal);
      if (next.signal.aborted) return;
      setOutput(result);
      if (batch) {
        try {
          const summary = await readReport(result.blob);
          if (next.signal.aborted) return;
          setReport(summary);
          addActivity({ type: "rendered", title: "Batch PDF rendering completed", detail: `${summary.filter(row => "output" in row).length} of ${summary.length} invoices rendered` });
        } catch (failure) { if (!next.signal.aborted) setReportError(failure); }
      } else addActivity({ type: "rendered", title: "Readable PDF created", detail: files[0].name });
    } catch (failure) { if (!next.signal.aborted) setError(failure); }
    finally { if (!next.signal.aborted) setBusy(false); }
  }

  const successes = report?.filter(row => "output" in row).length ?? 0;
  return <>
    <PageHeading eyebrow="04 / RENDER" title="Turn XML into a readable PDF" description="Upload CII or UBL XML. The generated PDF includes the original XML." />
    <div className={styles.uploadLayout}><section className={`card ${styles.uploadCard}`}><div className={styles.stepHeading}><span className={styles.stepNumber}>01</span><div><h2>Upload invoice XML</h2><p className="muted">One invoice or a whole batch</p></div></div><FileDropzone files={files} onFiles={selectFiles} accept=".xml,.zip,application/xml,text/xml,application/zip" multiple label="Drop XML files here" description="Browse files · XML or ZIP, up to 20 MiB each" />
      <div className={styles.uploadActions}><span className="muted">Batch results include an individual report.</span>{busy ? <button className="button button-secondary" onClick={() => { controller.current?.abort(); setBusy(false); }}><X size={16} />Cancel</button> : <button className="button button-primary" disabled={!files.length} onClick={render}><FileText size={17} />Create {files.length > 1 || (files[0] && /\.zip$/i.test(files[0].name)) ? "PDFs" : "PDF"}<ArrowRight size={16} /></button>}</div>
      {busy && <div role="status" className={styles.loading}><LoaderCircle size={18} className={styles.spin} /><div><strong>Creating readable documents</strong><span>Each invoice is checked before its PDF is generated.</span></div></div>}
    </section><aside className={`card ${styles.guideCard}`}><span className={styles.guideIcon}><ScanText size={24} /></span><h3>Every detail, easy to read.</h3><p>Turn structured invoice data into a document you can open, share, and archive.</p><ul><li><Check size={15} />CII and UBL invoice XML</li><li><Check size={15} />Original XML included in the PDF</li><li><Check size={15} />ZIP download for multiple invoices</li></ul><div className={styles.guideNote}>Some inputs may fail validation. The batch report shows the outcome for every document.</div></aside></div>
    <ApiError error={error} />
    {output && <section className={`card ${styles.resultCard}`}><div className={styles.sectionHeader}><div><p className="eyebrow">{output.mediaType === "application/zip" ? "Batch output" : "Your document"}</p><h2>{output.mediaType === "application/zip" ? "Result archive is ready" : "Your PDF is ready"}</h2><p className="muted">{output.filename}</p></div><button className="button button-primary" onClick={() => saveDownload(output)}><ArrowDownToLine size={17} />Download {output.mediaType === "application/zip" ? "ZIP" : "PDF"}</button></div>
      {previewUrl && <iframe className={styles.pdfPreview} src={previewUrl} title="Generated invoice PDF preview" />}
      {report && <><div className={styles.counts}><span className={styles.valid}>{successes} generated</span><span className={styles.invalid}>{report.length - successes} unsuccessful</span><span className="muted">{report.length} total</span></div>{successes === 0 && <Notice tone="warning">No PDFs were generated. The ZIP contains the report explaining why each document could not be rendered.</Notice>}<div className={styles.batchResults}>{report.map((row, index) => <div className={styles.renderRow} key={index}><div className={styles.renderRowTitle}><span className={styles.rowNumber}>{String(index + 1).padStart(2, "0")}</span>{"output" in row ? <CheckCircle2 size={18} className={styles.successIcon} /> : <XCircle size={18} className={styles.errorIcon} />}<strong>{row.file}</strong><span className={`${styles.status} ${"output" in row ? styles.valid : styles.invalid}`}>{"output" in row ? "Generated" : "validation" in row ? "Validation failed" : "Could not render"}</span></div>{"output" in row ? <p className={styles.outputName}><FileText size={14} />{row.output}</p> : "error" in row ? <div className={styles.batchBody}><ApiError error={new Error(`${row.error.code}: ${row.error.message}`)} /></div> : <div className={styles.batchBody}><RuleIssues issues={row.validation.issues} /></div>}</div>)}</div><p className={styles.caption}><FileArchive size={14} />The ZIP includes generated PDFs and report.json with all document outcomes.</p></>}
      <ApiError error={reportError} />
    </section>}
    {!output && !busy && !error && <EmptyState title="Readable invoices start here" description="Upload CII or UBL XML to generate a PDF. Multiple invoices are returned together in a ZIP."><FileText size={32} /></EmptyState>}
  </>;
}
