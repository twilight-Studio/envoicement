"use client";

import { useEffect, useRef, useState } from "react";
import Decimal from "decimal.js";
import { ArrowRight, Check, Download, FileCode2, FileText, Loader2, ScanLine, ShieldCheck } from "lucide-react";
import { api, formatMoney, PROFILES, saveDownload } from "@/lib/api";
import { InvoiceApiError, isCompletePreview, type ConvertPdfRequest, type FieldError, type InvoiceDraft, type PdfInspection, type PreviewResponse, type Profile, type ValidationResult } from "@/lib/invoice-api";
import { InvoiceForm } from "@/components/invoice-form";
import { PdfPreview } from "@/components/pdf-preview";
import { SourceView } from "@/components/source-view";
import { ApiError, Field, FileDropzone, Notice, PageHeading } from "@/components/ui";
import { useWorkspace } from "@/components/workspace-provider";
import styles from "./conversion.module.css";

type ConversionMode = "reviewed" | "preserve";
type Busy = "inspection" | "preview" | "export" | null;
type Match = "match" | "different" | "unknown";

function compareAmounts(source: string | null | undefined, calculated: string | null | undefined): Match {
  if (source == null || source.trim() === "" || calculated == null || calculated.trim() === "") return "unknown";
  try {
    const left = new Decimal(source);
    const right = new Decimal(calculated);
    if (!left.isFinite() || !right.isFinite()) return "unknown";
    return left.equals(right) ? "match" : "different";
  } catch {
    return "unknown";
  }
}

function compatibleProfiles(inspection: PdfInspection): Profile[] {
  if (inspection.source === "pdf-text-or-ocr") return [];
  switch (inspection.view.profile) {
    case "xrechnung-cii": return ["zugferd-xrechnung", "xrechnung-cii"];
    case "zugferd-en16931": return ["zugferd-en16931", "en16931-cii"];
    case "zugferd-extended": return ["zugferd-extended"];
    case "xrechnung-ubl": return ["xrechnung-ubl"];
    case "peppol-ubl": return ["peppol-ubl"];
    case "en16931-ubl": return ["en16931-ubl"];
    default: return [];
  }
}

function ComparisonBadge({ status }: { status: Match }) {
  return <span className={`${styles.matchBadge} ${styles[status]}`}>{status === "match" ? "Matches" : status === "different" ? "Different" : "Unknown"}</span>;
}

function AmountComparison({ inspection, preview }: { inspection: PdfInspection; preview: PreviewResponse | null }) {
  const sourceCurrency = inspection.source !== "pdf-text-or-ocr" ? inspection.view.invoice.currency : inspection.draft.currency;
  const reviewedCurrency = preview?.invoice.currency;
  const currencyDiffers = !!sourceCurrency && !!reviewedCurrency && sourceCurrency !== reviewedCurrency;
  const amount = (value: string | null | undefined, currency: string | null | undefined) => value == null || value.trim() === "" ? "Unknown" : currency ? formatMoney(value, currency) : `${value} (currency unknown)`;
  const comparison = (source: string | null | undefined, calculated: string | null | undefined): Match => {
    const result = compareAmounts(source, calculated);
    return result === "unknown" ? result : currencyDiffers ? "different" : result;
  };
  const totalRows = [
    { label: "Net amount", source: inspection.source_totals.net, calculated: preview?.totals.net },
    { label: "Tax", source: inspection.source_totals.tax, calculated: preview?.totals.tax },
    { label: "Gross amount", source: inspection.source_totals.gross, calculated: preview?.totals.gross },
    { label: "Already paid", source: inspection.source_totals.prepaid, calculated: preview?.totals.prepaid },
    { label: "Amount due", source: inspection.source_totals.due, calculated: preview?.totals.payable },
  ];
  const count = Math.max(inspection.source_line_nets.length, preview?.totals.line_nets.length ?? 0);
  const hasDifference = totalRows.some(row => comparison(row.source, row.calculated) === "different") || Array.from({ length: count }).some((_, i) => comparison(inspection.source_line_nets[i], preview?.totals.line_nets[i]) === "different");
  return <section className={`card ${styles.section}`} aria-labelledby="comparison-heading">
    <div className={styles.sectionHeading}><div><span className="eyebrow">CHECK THE NUMBERS</span><h2 id="comparison-heading">Source & reviewed totals</h2></div><span className={styles.smallIcon}><ShieldCheck size={20} /></span></div>
    <p className={styles.helper}>Compare source amounts with the latest server preview. Missing values stay unknown. Incomplete drafts have provisional totals.</p>
    {!preview && <Notice tone="info">Generate a preview after your edits to calculate reviewed totals.</Notice>}
    {hasDifference && <Notice tone="warning">Amounts differ. Check line quantities, prices, tax, prepayments, and any source adjustments before confirming your review.</Notice>}
    {currencyDiffers && <Notice tone="warning">The source currency is {sourceCurrency}; the reviewed currency is {reviewedCurrency}. These amounts are in different currencies.</Notice>}
    <div className={styles.tableScroll}><table className={styles.comparisonTable}><thead><tr><th>Amount</th><th>Source</th><th>Reviewed</th><th>Comparison</th></tr></thead><tbody>
      {totalRows.map(row => <tr key={row.label}><th scope="row">{row.label}</th><td>{amount(row.source, sourceCurrency)}</td><td>{amount(row.calculated, reviewedCurrency)}</td><td><ComparisonBadge status={comparison(row.source, row.calculated)} /></td></tr>)}
    </tbody></table></div>
    {count > 0 && <details className={styles.details}><summary>Line amounts <span>{count} {count === 1 ? "line" : "lines"}</span></summary><p className={styles.helper}>Lines are compared in order. Check their descriptions if you add, remove, or reorder rows.</p><div className={styles.tableScroll}><table className={styles.comparisonTable}><thead><tr><th>Line</th><th>Source net</th><th>Reviewed net</th><th>Comparison</th></tr></thead><tbody>
      {Array.from({ length: count }, (_, i) => <tr key={i}><th scope="row">{i + 1}</th><td>{amount(inspection.source_line_nets[i], sourceCurrency)}</td><td>{amount(preview?.totals.line_nets[i], reviewedCurrency)}</td><td><ComparisonBadge status={comparison(inspection.source_line_nets[i], preview?.totals.line_nets[i])} /></td></tr>)}
    </tbody></table></div></details>}
  </section>;
}

export function ConversionWorkspace() {
  const { addActivity } = useWorkspace();
  const [pdf, setPdf] = useState<File | undefined>();
  const [sourceXml, setSourceXml] = useState<File | undefined>();
  const [inspection, setInspection] = useState<PdfInspection | null>(null);
  const [sourceValidation, setSourceValidation] = useState<ValidationResult | null>(null);
  const [sourceValidationError, setSourceValidationError] = useState(false);
  const [draft, setDraft] = useState<InvoiceDraft | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [mode, setMode] = useState<ConversionMode>("reviewed");
  const [profile, setProfile] = useState<Profile>("zugferd-en16931");
  const [reuseProfile, setReuseProfile] = useState<Profile | "auto">("auto");
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<unknown>(null);
  const [errorContext, setErrorContext] = useState<Busy>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showUpload, setShowUpload] = useState(true);
  const [editorOpen, setEditorOpen] = useState(true);
  const revision = useRef(0);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => { revision.current += 1; pending.current?.abort(); }, []);

  function invalidate(clearPreview = true) {
    revision.current += 1;
    pending.current?.abort();
    pending.current = null;
    setBusy(null);
    setReviewed(false);
    setError(null);
    setErrorContext(null);
    setSuccess(null);
    if (clearPreview) setPreview(null);
  }

  function changeSource(kind: "pdf" | "xml", files: File[]) {
    invalidate();
    setShowUpload(true);
    if (kind === "pdf") setPdf(files[0]);
    else setSourceXml(files[0]);
    setInspection(null);
    setSourceValidation(null);
    setSourceValidationError(false);
    setDraft(null);
    setMode("reviewed");
    setReuseProfile("auto");
  }

  async function inspect() {
    if (!pdf) return;
    invalidate();
    setInspection(null);
    setSourceValidation(null);
    setSourceValidationError(false);
    setDraft(null);
    setReuseProfile("auto");
    const current = revision.current;
    const controller = new AbortController();
    pending.current = controller;
    setBusy("inspection");
    try {
      const result = await api.inspectPdf({ pdf, ...(sourceXml ? { source_xml: sourceXml } : {}) }, controller.signal);
      if (current !== revision.current || controller.signal.aborted) return;
      setInspection(result);
      setDraft(result.draft);
      setMode(result.source === "pdf-text-or-ocr" ? "reviewed" : "preserve");
      setEditorOpen(result.source === "pdf-text-or-ocr");
      setShowUpload(false);
      if (result.source === "supplied-xml" && sourceXml) {
        try {
          const validation = await api.validate(sourceXml, controller.signal);
          if (current !== revision.current || controller.signal.aborted) return;
          setSourceValidation(validation);
          if (!validation.valid && result.draft) { setMode("reviewed"); setEditorOpen(true); }
        } catch {
          if (current !== revision.current || controller.signal.aborted) return;
          setSourceValidationError(true);
        }
      }
    } catch (cause) {
      if (current === revision.current && !controller.signal.aborted) { setError(cause); setErrorContext("inspection"); }
    } finally {
      if (current === revision.current) { setBusy(null); pending.current = null; }
    }
  }

  async function refreshPreview() {
    if (!draft) return;
    invalidate();
    const current = revision.current;
    const controller = new AbortController();
    pending.current = controller;
    setBusy("preview");
    try {
      const result = await api.preview({ invoice: draft, mode: "edit" }, controller.signal);
      if (current !== revision.current || controller.signal.aborted) return;
      setPreview(result);
    } catch (cause) {
      if (current === revision.current && !controller.signal.aborted) { setError(cause); setErrorContext("preview"); }
    } finally {
      if (current === revision.current) { setBusy(null); pending.current = null; }
    }
  }

  const xmlAvailable = inspection !== null && inspection.source !== "pdf-text-or-ocr";
  const sourceXmlInvalid = inspection?.source === "supplied-xml" && sourceValidation?.valid === false;
  const preserveAvailable = xmlAvailable && !sourceXmlInvalid;
  const complete = preview !== null && isCompletePreview(preview);
  const canExport = !!pdf && !!inspection && reviewed && !busy && (mode === "preserve" ? preserveAvailable : complete);
  const selectedProfile = PROFILES.find(option => option.value === (mode === "reviewed" ? profile : reuseProfile));
  const fieldErrors: FieldError[] = error instanceof InvoiceApiError && Array.isArray(error.detail) ? error.detail : preview?.invoice_errors ?? [];
  const sourceLabel = inspection?.source === "supplied-xml" ? "Supplied XML" : inspection?.source === "embedded-xml" ? "Embedded XML" : "PDF text / OCR";
  const automaticOutput = inspection && inspection.source !== "pdf-text-or-ocr" && inspection.view.syntax === "ubl"
    ? "The original UBL XML will download."
    : "A PDF with the original CII XML will download.";
  const outputFormat = mode === "preserve" && reuseProfile === "auto"
    ? inspection && inspection.source !== "pdf-text-or-ocr" && inspection.view.syntax === "ubl" ? "XML" : "PDF"
    : selectedProfile?.format ?? "PDF";

  async function exportInvoice() {
    if (!canExport || !pdf || !inspection) return;
    let request: ConvertPdfRequest;
    if (mode === "reviewed") {
      if (!preview || !isCompletePreview(preview)) return;
      request = { pdf, invoice: preview.invoice, profile };
    } else {
      if (inspection.source === "pdf-text-or-ocr") return;
      request = { pdf, ...(inspection.source === "supplied-xml" && sourceXml ? { source_xml: sourceXml } : {}), ...(reuseProfile !== "auto" ? { profile: reuseProfile } : {}) };
    }
    pending.current?.abort();
    const current = ++revision.current;
    const controller = new AbortController();
    pending.current = controller;
    setError(null);
    setErrorContext(null);
    setSuccess(null);
    setBusy("export");
    try {
      const result = await api.convertPdf(request, controller.signal);
      if (current !== revision.current || controller.signal.aborted) return;
      saveDownload(result);
      setSuccess(`${result.filename} is ready. Your download has started.`);
      addActivity({ title: result.mediaType === "application/pdf" ? "PDF converted" : "XML downloaded", detail: `${pdf.name} · ${mode === "preserve" ? "Original XML preserved" : selectedProfile?.label ?? profile}`, type: "converted" });
    } catch (cause) {
      if (current === revision.current && !controller.signal.aborted) { setError(cause); setErrorContext("export"); }
    } finally {
      if (current === revision.current) { setBusy(null); pending.current = null; }
    }
  }

  return <div className={styles.workspace}>
    <PageHeading eyebrow="02 / CONVERT" title="Turn a PDF into an e-invoice" description="Review the invoice data, then create a PDF with XML or download standalone XML." />
    <div className={styles.steps} aria-label="Conversion steps">
      <div className={inspection ? styles.doneStep : styles.currentStep}><span>{inspection ? <Check size={14} /> : "1"}</span>Upload</div><ArrowRight size={15} />
      <div className={inspection && !reviewed ? styles.currentStep : reviewed ? styles.doneStep : ""}><span>{reviewed ? <Check size={14} /> : "2"}</span>Review</div><ArrowRight size={15} />
      <div className={reviewed ? styles.currentStep : ""}><span>3</span>Download</div>
    </div>

    {showUpload || !inspection ? <section className={`card ${styles.uploadSection}`} aria-labelledby="upload-heading">
      <div className={styles.sectionHeading}><div><span className="eyebrow">01 / YOUR DOCUMENT</span><h2 id="upload-heading">Start with one invoice PDF</h2></div><span className="badge">PDF → PDF or XML</span></div>
      <p className={styles.uploadIntro}>Choose the PDF you want to convert. We’ll read its invoice data and keep the original pages in the finished PDF.</p>
      <div className={styles.primaryUpload}><FileDropzone files={pdf ? [pdf] : []} onFiles={files => changeSource("pdf", files)} accept=".pdf,application/pdf" label="Drop your invoice PDF here" description="or click to choose a PDF" /></div>
      <details className={styles.optionalXml}>
        <summary className={styles.optionalXmlSummary}><FileCode2 size={18} /><span>{sourceXml ? "Matching XML added" : "Have a matching XML file?"}</span><small>Optional</small></summary>
        <div><p>Use a CII or UBL XML file for this same invoice. It takes priority over XML embedded in the PDF.</p><FileDropzone files={sourceXml ? [sourceXml] : []} onFiles={files => changeSource("xml", files)} accept=".xml,application/xml,text/xml" label="Drop the matching XML here" description="or click to choose an XML file" /></div>
      </details>
      <div className={styles.uploadFooter}><p>PDF alone is enough. You can review and correct the extracted details before exporting.</p><button type="button" className="button button-primary" onClick={inspect} disabled={!pdf || busy !== null}>{busy === "inspection" ? <Loader2 className="spinner" size={17} /> : <ScanLine size={17} />}{busy === "inspection" ? "Reading invoice…" : "Continue to review"}<ArrowRight size={16} /></button></div>
    </section> : <section className={styles.selectedFiles} aria-label="Selected invoice files">
      <div className={styles.selectedFile}><span className={styles.selectedFileIcon}><FileText size={19} /></span><span className={styles.selectedFileMeta}><strong>{pdf?.name}</strong><small>{sourceXml ? `With ${sourceXml.name}` : sourceLabel}</small></span></div>
      <div className={styles.selectedFileActions}><button type="button" className="button button-ghost" onClick={() => setShowUpload(true)}>Change files</button><button type="button" className="button button-secondary" onClick={inspect} disabled={busy !== null}>{busy === "inspection" ? <Loader2 className="spinner" size={16} /> : <ScanLine size={16} />}{busy === "inspection" ? "Reading…" : "Inspect again"}</button></div>
    </section>}

    {error != null && errorContext === "inspection" && <ApiError error={error} />}

    {inspection && pdf ? <div className={styles.reviewGrid}>
      <aside className={styles.originalPane}>
        <div className={styles.originalHeader}><div><span className="eyebrow">YOUR ORIGINAL</span><h2>Source document</h2></div><FileText size={20} /></div>
        <p className={styles.filename} title={pdf.name}>{pdf.name}</p>
        <div className={styles.originalPreview}><PdfPreview file={pdf} /></div>
        <p className={styles.sourceCaption}>Keep the original in view while reviewing the structured invoice.</p>
      </aside>

      <div className={styles.reviewContent}>
          <section className={`card ${styles.section} ${styles.reviewIntro}`}>
            <div className={styles.sectionHeading}><div><span className="eyebrow">02 / CHECK THE DATA</span><h2>Review before you convert</h2></div><span className="badge">{sourceLabel}</span></div>
            <p className={styles.helper}>Compare the original PDF with the invoice data. Check any warnings before downloading.</p>
            {inspection.warnings.length > 0 && <Notice tone="warning"><strong>{inspection.warnings.length} {inspection.warnings.length === 1 ? "item needs" : "items need"} your attention</strong><ul className={styles.warnings}>{inspection.warnings.map((warning, index) => <li key={`${index}-${warning}`}>{warning}</li>)}</ul></Notice>}
            {inspection.warnings.length === 0 && <Notice tone="info">No extraction warnings were returned. Check the details against the PDF before exporting.</Notice>}
            {xmlAvailable ? <fieldset className={styles.modeFieldset}><legend>Which invoice data should we use?</legend>
              <label className={`${styles.modeOption} ${mode === "preserve" ? styles.selectedOption : ""}`}><input type="radio" name="conversion-mode" value="preserve" checked={mode === "preserve"} disabled={!preserveAvailable} onChange={() => { invalidate(false); setMode("preserve"); }} /><span><strong>Use the existing XML</strong><small>{sourceXmlInvalid ? "This XML failed validation and cannot be used as it is." : "Keep the supplied or embedded XML unchanged. Changes to the editable form will not appear in the download."}</small></span></label>
              <label className={`${styles.modeOption} ${mode === "reviewed" ? styles.selectedOption : ""}`}><input type="radio" name="conversion-mode" value="reviewed" checked={mode === "reviewed"} disabled={draft === null} onChange={() => { invalidate(false); setMode("reviewed"); setEditorOpen(true); }} /><span><strong>Edit details and create new XML</strong><small>Correct the extracted fields, calculate a fresh preview, then generate XML for your chosen profile.</small></span></label>
            </fieldset> : <p className={styles.workflowHint}>No invoice XML was found. Review the extracted fields below to create one.</p>}
            {sourceXmlInvalid && <Notice tone="warning"><strong>The uploaded XML failed validation, so it cannot be preserved.</strong><ul className={styles.warnings}>{sourceValidation?.issues.filter(issue => issue.severity === "error").slice(0, 3).map((issue, index) => <li key={`${issue.code}-${index}`}><b>{issue.code}</b> — {issue.message}</li>)}</ul><p>Remove the XML to use the data embedded in the PDF, or correct the reviewed details and create new XML.</p></Notice>}
            {sourceValidationError && <Notice tone="warning">The supplied XML could not be checked yet. Export will validate it before any download.</Notice>}
            {draft === null && <Notice tone="warning">This source cannot be mapped reliably to an editable invoice. Review its original structured data below. You can preserve compatible XML; no replacement draft has been created.</Notice>}
          </section>

          <section className={`card ${styles.section} ${styles.exportSection}`} aria-labelledby="export-heading">
            <div className={styles.sectionHeading}><div><span className="eyebrow">03 / FINISHED FILE</span><h2 id="export-heading">Choose the output</h2></div><span className={styles.smallIcon}><Download size={20} /></span></div>
            <p className={styles.exportLead}>Choose a profile, confirm the invoice, then download the converted file.</p>
            <Field label="Output profile" hint={mode === "preserve" && reuseProfile === "auto" ? automaticOutput : selectedProfile?.description}>
              {mode === "reviewed" ? <select value={profile} onChange={event => { invalidate(false); setProfile(event.target.value as Profile); }}>{PROFILES.map(option => <option key={option.value} value={option.value}>{option.label} · {option.format}</option>)}</select> : <select value={reuseProfile} onChange={event => { invalidate(false); setReuseProfile(event.target.value as Profile | "auto"); }}><option value="auto">Automatic · preserve matching profile</option>{PROFILES.filter(option => compatibleProfiles(inspection).includes(option.value)).map(option => <option key={option.value} value={option.value}>{option.label} · {option.format}</option>)}</select>}
            </Field>
            <p className={styles.exportStatus}><strong>{outputFormat} output</strong><span>{mode === "preserve" ? outputFormat === "PDF" ? "Original pages with unchanged XML attached" : "Original XML, unchanged" : outputFormat === "PDF" ? "Original pages with newly generated XML" : "New XML from the reviewed fields"}</span></p>
            <label className={styles.reviewCheckbox}><input type="checkbox" checked={reviewed} disabled={busy !== null || (mode === "reviewed" ? !complete : !preserveAvailable)} onChange={event => setReviewed(event.target.checked)} /><span><strong>I have reviewed the invoice</strong><small>I compared the original PDF with {mode === "preserve" ? "the original structured XML" : "the reviewed details and calculated totals"}, including warnings, unknown values, and any differences.</small></span></label>
            {mode === "reviewed" && !complete && <p className={styles.workflowHint}>Complete the <a href="#reviewed-details" onClick={() => setEditorOpen(true)}>editable invoice details</a> and calculate a current preview to enable download.</p>}
            {mode === "preserve" && sourceXmlInvalid && <Notice tone="warning">The supplied XML fails invoice rules, so export is unavailable. Remove it to use the PDF’s embedded XML, or fix the invoice in reviewed mode.</Notice>}
            {error != null && errorContext === "export" && <ApiError error={error} />}
            {success && <Notice tone="success">{success}</Notice>}
            <button className={`button button-primary ${styles.exportButton}`} onClick={exportInvoice} disabled={!canExport}>{busy === "export" ? <Loader2 className="spinner" size={17} /> : <Download size={17} />}{busy === "export" ? "Converting invoice…" : "Convert & download"}<ArrowRight size={16} /></button>
            {outputFormat === "PDF" && <p className={styles.exportNote}>PDF output retains your uploaded pages. PDF/A normalization can change their rendering; check the downloaded result.</p>}
          </section>

          {inspection.source !== "pdf-text-or-ocr" && <details className={`card ${styles.sourceDetails}`}><summary>Original structured invoice <span>{inspection.view.syntax.toUpperCase()} · {inspection.view.profile}</span></summary><div className={styles.sourceView}><SourceView view={inspection.view} file={inspection.source === "supplied-xml" ? sourceXml : pdf} /></div></details>}

          {inspection.source === "pdf-text-or-ocr" && <details className={`card ${styles.sourceDetails}`}><summary>Extraction evidence <span>{Object.keys(inspection.evidence).length} references</span></summary><div className={styles.evidence}>
            <p className={styles.helper}>These excerpts show where candidate values were found. They are evidence to review, not a guarantee that the values are correct.</p>
            {Object.entries(inspection.evidence).length === 0 && <p className="muted">No field-level evidence was returned.</p>}
            <dl>{Object.entries(inspection.evidence).map(([field, evidence]) => <div key={field}><dt>{field}<span>Page {evidence.page}</span></dt><dd>{evidence.text}</dd></div>)}</dl>
            {inspection.pages.map(page => <details className={styles.details} key={page.page}><summary>Page {page.page}<span>{page.method === "ocr" ? "OCR" : page.method === "text" ? "Extracted text" : "No text"}</span></summary><pre className={styles.extractedText}>{page.text || "No readable text was found on this page."}</pre></details>)}
          </div></details>}

          {mode === "reviewed" && draft !== null && <>
            <details id="reviewed-details" className={`card ${styles.reviewDetails}`} open={editorOpen} onToggle={event => setEditorOpen(event.currentTarget.open)}><summary>Editable invoice details <span>{complete ? "Preview ready" : "Review & calculate"}</span></summary><div className={styles.reviewDetailsBody}><p className={styles.helper}>Compare each field with the original PDF. Update any missing or incorrect values, then calculate a new preview.</p><InvoiceForm value={draft} errors={fieldErrors} onChange={value => { invalidate(); setDraft(value); }} /><div className={styles.previewActions}><p>Every edit clears the previous preview and review confirmation.</p><button type="button" className="button button-secondary" onClick={refreshPreview} disabled={busy !== null}>{busy === "preview" ? <Loader2 className="spinner" size={16} /> : <ScanLine size={16} />}{busy === "preview" ? "Calculating preview…" : preview ? "Refresh preview" : "Preview & calculate"}</button></div>
              {error != null && errorContext === "preview" && <ApiError error={error} />}
              {preview && <Notice tone={complete ? "success" : "warning"}>{complete ? "The reviewed draft is complete. Check the totals below and confirm your review." : `${preview.invoice_errors.length} invoice ${preview.invoice_errors.length === 1 ? "field needs" : "fields need"} attention. Correct the details and refresh the preview.`}</Notice>}
            </div></details>
            <AmountComparison inspection={inspection} preview={preview} />
            {preview && <details className={`card ${styles.sourceDetails}`}><summary>Reviewed invoice preview <span>{complete ? "Complete draft" : "Provisional draft"}</span></summary><div className={styles.previewBody}><PdfPreview base64={preview.pdf_base64} fields={preview.fields} /></div></details>}
          </>}

      </div>
    </div> : null}
  </div>;
}
