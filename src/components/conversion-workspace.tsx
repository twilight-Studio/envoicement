"use client";

import { useEffect, useRef, useState } from "react";
import Decimal from "decimal.js";
import { ArrowRight, Check, Download, FileCode2, FileText, Loader2, ScanLine, ShieldCheck, Sparkles } from "lucide-react";
import { api, formatMoney, getLocalizedProfiles, saveDownload } from "@/lib/api";
import { InvoiceApiError, isCompletePreview, type ConvertPdfRequest, type FieldError, type InvoiceDraft, type PdfInspection, type PreviewResponse, type Profile, type ValidationResult } from "@/lib/invoice-api";
import type { ConversionCheckResponse } from "@/app/api/ai-check/route";
import { InvoiceForm } from "@/components/invoice-form";
import { PdfPreview } from "@/components/pdf-preview";
import { SourceView } from "@/components/source-view";
import { ApiError, DisabledTooltip, Field, FileDropzone, Notice, PageHeading } from "@/components/ui";
import { useLocale, useWorkspace } from "@/components/workspace-provider";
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
  const isDe = useLocale() === "de";
  return <span className={`${styles.matchBadge} ${styles[status]}`}>{status === "match" ? (isDe ? "Stimmt überein" : "Matches") : status === "different" ? (isDe ? "Abweichend" : "Different") : (isDe ? "Unbekannt" : "Unknown")}</span>;
}

function AmountComparison({ inspection, preview }: { inspection: PdfInspection; preview: PreviewResponse | null }) {
  const locale = useLocale();
  const isDe = locale === "de";
  const sourceCurrency = inspection.source !== "pdf-text-or-ocr" ? inspection.view.invoice.currency : inspection.draft.currency;
  const reviewedCurrency = preview?.invoice.currency;
  const currencyDiffers = !!sourceCurrency && !!reviewedCurrency && sourceCurrency !== reviewedCurrency;
  const amount = (value: string | null | undefined, currency: string | null | undefined) => value == null || value.trim() === "" ? (isDe ? "Unbekannt" : "Unknown") : currency ? formatMoney(value, currency, locale) : `${value} (${isDe ? "Währung unbekannt" : "currency unknown"})`;
  const comparison = (source: string | null | undefined, calculated: string | null | undefined): Match => {
    const result = compareAmounts(source, calculated);
    return result === "unknown" ? result : currencyDiffers ? "different" : result;
  };
  const totalRows = [
    { label: isDe ? "Nettobetrag" : "Net amount", source: inspection.source_totals.net, calculated: preview?.totals.net },
    { label: isDe ? "Steuer" : "Tax", source: inspection.source_totals.tax, calculated: preview?.totals.tax },
    { label: isDe ? "Bruttobetrag" : "Gross amount", source: inspection.source_totals.gross, calculated: preview?.totals.gross },
    { label: isDe ? "Bereits bezahlt" : "Already paid", source: inspection.source_totals.prepaid, calculated: preview?.totals.prepaid },
    { label: isDe ? "Zahlbetrag" : "Amount due", source: inspection.source_totals.due, calculated: preview?.totals.payable },
  ];
  const count = Math.max(inspection.source_line_nets.length, preview?.totals.line_nets.length ?? 0);
  const hasDifference = totalRows.some(row => comparison(row.source, row.calculated) === "different") || Array.from({ length: count }).some((_, i) => comparison(inspection.source_line_nets[i], preview?.totals.line_nets[i]) === "different");
  return <section className={`card ${styles.section}`} aria-labelledby="comparison-heading">
    <div className={styles.sectionHeading}><div><span className="eyebrow">{isDe ? "BETRÄGE PRÜFEN" : "CHECK THE NUMBERS"}</span><h2 id="comparison-heading">{isDe ? "Quell- und geprüfte Summen" : "Source & reviewed totals"}</h2></div><span className={styles.smallIcon}><ShieldCheck size={20} /></span></div>
    <p className={styles.helper}>{isDe ? "Vergleichen Sie die Quellbeträge mit der aktuellen Servervorschau. Fehlende Werte bleiben unbekannt. Unvollständige Entwürfe haben vorläufige Summen." : "Compare source amounts with the latest server preview. Missing values stay unknown. Incomplete drafts have provisional totals."}</p>
    {!preview && <Notice tone="info">{isDe ? "Erstellen Sie nach Ihren Änderungen eine Vorschau, um die geprüften Summen zu berechnen." : "Generate a preview after your edits to calculate reviewed totals."}</Notice>}
    {hasDifference && <Notice tone="warning">{isDe ? "Beträge weichen ab. Prüfen Sie Mengen, Preise, Steuersätze, Vorauszahlungen und Zu-/Abschläge, bevor Sie bestätigen." : "Amounts differ. Check line quantities, prices, tax, prepayments, and any source adjustments before confirming your review."}</Notice>}
    {currencyDiffers && <Notice tone="warning">{isDe ? `Die Quellwährung ist ${sourceCurrency}; die geprüfte Währung ist ${reviewedCurrency}. Diese Beträge haben unterschiedliche Währungen.` : `The source currency is ${sourceCurrency}; the reviewed currency is ${reviewedCurrency}. These amounts are in different currencies.`}</Notice>}
    <div className={styles.tableScroll}><table className={styles.comparisonTable}><thead><tr><th>{isDe ? "Betrag" : "Amount"}</th><th>{isDe ? "Quelle" : "Source"}</th><th>{isDe ? "Geprüft" : "Reviewed"}</th><th>{isDe ? "Vergleich" : "Comparison"}</th></tr></thead><tbody>
      {totalRows.map(row => <tr key={row.label}><th scope="row">{row.label}</th><td>{amount(row.source, sourceCurrency)}</td><td>{amount(row.calculated, reviewedCurrency)}</td><td><ComparisonBadge status={comparison(row.source, row.calculated)} /></td></tr>)}
    </tbody></table></div>
    {count > 0 && <details className={styles.details}><summary>{isDe ? "Positionsbeträge" : "Line amounts"} <span>{count} {isDe ? (count === 1 ? "Position" : "Positionen") : (count === 1 ? "line" : "lines")}</span></summary><p className={styles.helper}>{isDe ? "Positionen werden in Reihenfolge verglichen. Prüfen Sie die Beschreibungen, wenn Zeilen hinzugefügt, entfernt oder umsortiert wurden." : "Lines are compared in order. Check their descriptions if you add, remove, or reorder rows."}</p><div className={styles.tableScroll}><table className={styles.comparisonTable}><thead><tr><th>{isDe ? "Position" : "Line"}</th><th>{isDe ? "Quelle netto" : "Source net"}</th><th>{isDe ? "Geprüft netto" : "Reviewed net"}</th><th>{isDe ? "Vergleich" : "Comparison"}</th></tr></thead><tbody>
      {Array.from({ length: count }, (_, i) => <tr key={i}><th scope="row">{i + 1}</th><td>{amount(inspection.source_line_nets[i], sourceCurrency)}</td><td>{amount(preview?.totals.line_nets[i], reviewedCurrency)}</td><td><ComparisonBadge status={comparison(inspection.source_line_nets[i], preview?.totals.line_nets[i])} /></td></tr>)}
    </tbody></table></div></details>}
  </section>;
}

export function ConversionWorkspace() {
  const { addActivity, locale } = useWorkspace();
  const isDe = locale === "de";
  const profiles = getLocalizedProfiles(locale);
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
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState<ConversionCheckResponse | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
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
    setAiResult(null);
    setAiError(null);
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

  async function runConversionCheck() {
    if (!draft || !inspection) return;
    setAiBusy(true);
    setAiError(null);
    setAiResult(null);
    try {
      const sourceText = inspection.source === "pdf-text-or-ocr"
        ? inspection.pages.map(p => p.text).join("\n")
        : JSON.stringify(inspection.view.invoice);
      const res = await fetch("/api/ai-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draft,
          sourceText,
          payable: preview?.totals.payable ?? inspection.source_totals.due,
          locale,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.detail || `HTTP ${res.status}`);
      setAiResult(data as ConversionCheckResponse);
    } catch (cause) {
      setAiError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setAiBusy(false);
    }
  }

  const xmlAvailable = inspection !== null && inspection.source !== "pdf-text-or-ocr";
  const sourceXmlInvalid = inspection?.source === "supplied-xml" && sourceValidation?.valid === false;
  const preserveAvailable = xmlAvailable && !sourceXmlInvalid;
  const complete = preview !== null && isCompletePreview(preview);
  const canExport = !!pdf && !!inspection && reviewed && !busy && (mode === "preserve" ? preserveAvailable : complete);
  const compatible = inspection ? compatibleProfiles(inspection) : [];
  const sourceSyntax = inspection && inspection.source !== "pdf-text-or-ocr" ? inspection.view.syntax.toUpperCase() : "XML";
  const hasDisabledPreserveProfiles = mode === "preserve" && compatible.length < profiles.length;
  const preserveProfileDisabledReason = (profileLabel: string) =>
    isDe
      ? `${profileLabel} ist im Modus „Vorhandenes XML verwenden“ deaktiviert, da das Quell-XML (${sourceSyntax}) beibehalten wird. Wählen Sie „Angaben bearbeiten“, um in andere Formate zu konvertieren.`
      : `${profileLabel} is disabled in "Use the existing XML" mode because the source XML (${sourceSyntax}) is kept unchanged. Switch to "Edit details and create new XML" to convert to other profiles.`;
  const outputProfileTooltip = hasDisabledPreserveProfiles
    ? isDe
      ? "Einige Ausgabeprofile sind deaktiviert, weil nur zur Original-XML-Syntax kompatible Profile beibehalten werden können. Wechseln Sie oben zu „Angaben bearbeiten“, um alle Profile freizuschalten."
      : "Some output profiles are disabled because only profiles matching the original XML syntax can be preserved. Choose \"Edit details and create new XML\" above to unlock all profiles."
    : undefined;
  const reviewDisabledReason =
    busy !== null
      ? isDe
        ? "Bitte warten, bis der aktuelle Vorgang abgeschlossen ist."
        : "Please wait until the current operation finishes."
      : mode === "reviewed" && !complete
        ? !preview
          ? isDe
            ? "Berechnen Sie zuerst unter „Bearbeitbare Rechnungsangaben“ eine Vorschau, bevor Sie die Prüfung bestätigen."
            : "Calculate a preview under \"Editable invoice details\" first before confirming your review."
          : preview.invoice_errors.length > 0
            ? isDe
              ? `Beheben Sie zuerst ${preview.invoice_errors.length} fehlende bzw. ungültige Angabe(n) unter „Bearbeitbare Rechnungsangaben“ und aktualisieren Sie die Vorschau.`
              : `Fix the ${preview.invoice_errors.length} remaining field error(s) in \"Editable invoice details\" and refresh the preview first.`
            : isDe
              ? "Aktualisieren Sie zuerst die Vorschau unter „Bearbeitbare Rechnungsangaben“, damit Ihre Änderungen geprüft werden."
              : "Click \"Refresh preview\" under \"Editable invoice details\" so the preview reflects your latest edits."
        : mode === "preserve" && !preserveAvailable
          ? isDe
            ? "Das vorhandene XML hat die Validierung nicht bestanden und kann nicht unverändert übernommen werden."
            : "The existing XML failed validation and cannot be preserved unchanged."
          : undefined;
  const exportDisabledReason =
    busy !== null
      ? isDe
        ? "Bitte warten, die Rechnung wird gerade verarbeitet."
        : "Please wait while the invoice is being processed."
      : !pdf || !inspection
        ? isDe
          ? "Laden Sie zuerst eine PDF-Rechnung hoch und starten Sie die Prüfung."
          : "Upload and inspect a PDF invoice first."
        : mode === "reviewed" && !complete
          ? !preview
            ? isDe
              ? "Vervollständigen Sie die bearbeitbaren Rechnungsangaben und berechnen Sie zuerst eine Vorschau."
              : "Complete the editable invoice details and calculate a current preview first."
            : preview.invoice_errors.length > 0
              ? isDe
                ? `Beheben Sie zuerst ${preview.invoice_errors.length} Fehler in den bearbeitbaren Rechnungsangaben und aktualisieren Sie die Vorschau.`
                : `Resolve the ${preview.invoice_errors.length} field error(s) in editable invoice details and refresh the preview first.`
              : isDe
                ? "Berechnen Sie nach Ihren letzten Änderungen eine aktuelle Vorschau."
                : "Refresh the preview after your latest edits to enable download."
          : mode === "preserve" && !preserveAvailable
            ? isDe
              ? "Das vorhandene XML ist ungültig und kann nicht exportiert werden. Wechseln Sie in den Bearbeitungsmodus."
              : "The uploaded XML failed validation and cannot be exported unchanged. Switch to edit mode."
            : !reviewed
              ? isDe
                ? "Bestätigen Sie oben „Ich habe die Rechnung geprüft“, um den Download zu aktivieren."
                : "Check \"I have reviewed the invoice\" above to confirm and enable download."
              : undefined;
  const preserveModeDisabledReason = !preserveAvailable
    ? sourceXmlInvalid
      ? isDe
        ? "Deaktiviert, da das bereitgestellte XML die Rechnungsprüfung nicht bestanden hat."
        : "Disabled because the supplied XML failed invoice validation."
      : isDe
        ? "Deaktiviert, da in dieser Datei kein wiederverwendbares XML gefunden wurde."
        : "Disabled because no reusable XML was found in this document."
    : undefined;
  const reviewedModeDisabledReason =
    draft === null
      ? isDe
        ? "Deaktiviert, da diese Quelle nicht zuverlässig in ein bearbeitbares Formular abgebildet werden konnte."
        : "Disabled because this source could not be mapped into an editable draft."
      : undefined;
  const selectedProfile = profiles.find(option => option.value === (mode === "reviewed" ? profile : reuseProfile));
  const fieldErrors: FieldError[] = error instanceof InvoiceApiError && Array.isArray(error.detail) ? error.detail : preview?.invoice_errors ?? [];
  const sourceLabel = inspection?.source === "supplied-xml"
    ? (isDe ? "Bereitgestelltes XML" : "Supplied XML")
    : inspection?.source === "embedded-xml"
      ? (isDe ? "Eingebettetes XML" : "Embedded XML")
      : (isDe ? "PDF-Text / OCR" : "PDF text / OCR");
  const automaticOutput = inspection && inspection.source !== "pdf-text-or-ocr" && inspection.view.syntax === "ubl"
    ? (isDe ? "Das originale UBL-XML wird heruntergeladen." : "The original UBL XML will download.")
    : (isDe ? "Ein PDF mit dem originalen CII-XML wird heruntergeladen." : "A PDF with the original CII XML will download.");
  const outputFormat = mode === "preserve" && reuseProfile === "auto"
    ? inspection && inspection.source !== "pdf-text-or-ocr" && inspection.view.syntax === "ubl" ? "XML" : "PDF"
    : selectedProfile?.format ?? "PDF";

  async function exportInvoice() {
    if (!canExport || !pdf || !inspection) return;
    let request: ConvertPdfRequest;
    if (mode === "reviewed") {
      if (!preview || !isCompletePreview(preview)) return;
      request = { pdf, invoice: preview.invoice, profile, language: locale };
    } else {
      if (inspection.source === "pdf-text-or-ocr") return;
      request = { pdf, language: locale, ...(inspection.source === "supplied-xml" && sourceXml ? { source_xml: sourceXml } : {}), ...(reuseProfile !== "auto" ? { profile: reuseProfile } : {}) };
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
      setSuccess(isDe ? `${result.filename} ist bereit. Der Download wurde gestartet.` : `${result.filename} is ready. Your download has started.`);
      addActivity({ title: result.mediaType === "application/pdf" ? (isDe ? "PDF konvertiert" : "PDF converted") : (isDe ? "XML heruntergeladen" : "XML downloaded"), detail: `${pdf.name} · ${mode === "preserve" ? (isDe ? "Original-XML beibehalten" : "Original XML preserved") : selectedProfile?.label ?? profile}`, type: "converted" });
    } catch (cause) {
      if (current === revision.current && !controller.signal.aborted) { setError(cause); setErrorContext("export"); }
    } finally {
      if (current === revision.current) { setBusy(null); pending.current = null; }
    }
  }

  return <div className={styles.workspace}>
    <PageHeading eyebrow={isDe ? "02 / KONVERTIEREN" : "02 / CONVERT"} title={isDe ? "PDF in eine E-Rechnung umwandeln" : "Turn a PDF into an e-invoice"} description={isDe ? "Rechnungsdaten prüfen und anschließend ein PDF mit XML oder eine eigenständige XML-Datei herunterladen." : "Review the invoice data, then create a PDF with XML or download standalone XML."} />
    <div className={styles.steps} aria-label={isDe ? "Konvertierungsschritte" : "Conversion steps"}>
      <div className={inspection ? styles.doneStep : styles.currentStep}><span>{inspection ? <Check size={14} /> : "1"}</span>{isDe ? "Hochladen" : "Upload"}</div><ArrowRight size={15} />
      <div className={inspection && !reviewed ? styles.currentStep : reviewed ? styles.doneStep : ""}><span>{reviewed ? <Check size={14} /> : "2"}</span>{isDe ? "Prüfen" : "Review"}</div><ArrowRight size={15} />
      <div className={reviewed ? styles.currentStep : ""}><span>3</span>{isDe ? "Herunterladen" : "Download"}</div>
    </div>

    {showUpload || !inspection ? <section className={`card ${styles.uploadSection}`} aria-labelledby="upload-heading">
      <div className={styles.sectionHeading}><div><span className="eyebrow">{isDe ? "01 / IHR DOKUMENT" : "01 / YOUR DOCUMENT"}</span><h2 id="upload-heading">{isDe ? "Mit einem Rechnungs-PDF starten" : "Start with one invoice PDF"}</h2></div><span className="badge">{isDe ? "PDF → PDF oder XML" : "PDF → PDF or XML"}</span></div>
      <p className={styles.uploadIntro}>{isDe ? "Wählen Sie das PDF aus, das Sie umwandeln möchten. Wir lesen die Rechnungsdaten aus und behalten Ihre Seiten im fertigen PDF bei." : "Choose the PDF you want to convert. We’ll read its invoice data and keep the original pages in the finished PDF."}</p>
      <div className={styles.primaryUpload}><FileDropzone files={pdf ? [pdf] : []} onFiles={files => changeSource("pdf", files)} accept=".pdf,application/pdf" label={isDe ? "Rechnungs-PDF hier ablegen" : "Drop your invoice PDF here"} description={isDe ? "oder klicken, um ein PDF auszuwählen" : "or click to choose a PDF"} /></div>
      <details className={styles.optionalXml}>
        <summary className={styles.optionalXmlSummary}><FileCode2 size={18} /><span>{sourceXml ? (isDe ? "Passendes XML hinzugefügt" : "Matching XML added") : (isDe ? "Passende XML-Datei vorhanden?" : "Have a matching XML file?")}</span><small>{isDe ? "Optional" : "Optional"}</small></summary>
        <div><p>{isDe ? "Verwenden Sie eine CII- oder UBL-XML-Datei für dieselbe Rechnung. Sie hat Vorrang vor im PDF eingebettetem XML." : "Use a CII or UBL XML file for this same invoice. It takes priority over XML embedded in the PDF."}</p><FileDropzone files={sourceXml ? [sourceXml] : []} onFiles={files => changeSource("xml", files)} accept=".xml,application/xml,text/xml" label={isDe ? "Passendes XML hier ablegen" : "Drop the matching XML here"} description={isDe ? "oder klicken, um eine XML-Datei auszuwählen" : "or click to choose an XML file"} /></div>
      </details>
      <div className={styles.uploadFooter}><p>{isDe ? "Ein PDF allein genügt. Sie können die erkannten Angaben vor dem Export prüfen und korrigieren." : "PDF alone is enough. You can review and correct the extracted details before exporting."}</p><button type="button" className="button button-primary" onClick={inspect} disabled={!pdf || busy !== null}>{busy === "inspection" ? <Loader2 className="spinner" size={17} /> : <ScanLine size={17} />}{busy === "inspection" ? (isDe ? "Rechnung wird gelesen…" : "Reading invoice…") : (isDe ? "Weiter zur Prüfung" : "Continue to review")}<ArrowRight size={16} /></button></div>
    </section> : <section className={styles.selectedFiles} aria-label={isDe ? "Ausgewählte Rechnungsdateien" : "Selected invoice files"}>
      <div className={styles.selectedFile}><span className={styles.selectedFileIcon}><FileText size={19} /></span><span className={styles.selectedFileMeta}><strong>{pdf?.name}</strong><small>{sourceXml ? (isDe ? `Mit ${sourceXml.name}` : `With ${sourceXml.name}`) : sourceLabel}</small></span></div>
      <div className={styles.selectedFileActions}><button type="button" className="button button-ghost" onClick={() => setShowUpload(true)}>{isDe ? "Dateien ändern" : "Change files"}</button><button type="button" className="button button-secondary" onClick={inspect} disabled={busy !== null}>{busy === "inspection" ? <Loader2 className="spinner" size={16} /> : <ScanLine size={16} />}{busy === "inspection" ? (isDe ? "Liest…" : "Reading…") : (isDe ? "Erneut prüfen" : "Inspect again")}</button></div>
    </section>}

    {error != null && errorContext === "inspection" && <ApiError error={error} />}

    {inspection && pdf ? <div className={styles.reviewGrid}>
      <aside className={styles.originalPane}>
        <div className={styles.originalHeader}><div><span className="eyebrow">{isDe ? "IHR ORIGINAL" : "YOUR ORIGINAL"}</span><h2>{isDe ? "Quelldokument" : "Source document"}</h2></div><FileText size={20} /></div>
        <p className={styles.filename} title={pdf.name}>{pdf.name}</p>
        <div className={styles.originalPreview}><PdfPreview file={pdf} /></div>
        <p className={styles.sourceCaption}>{isDe ? "Behalten Sie das Original beim Prüfen der strukturierten Rechnung im Blick." : "Keep the original in view while reviewing the structured invoice."}</p>
      </aside>

      <div className={styles.reviewContent}>
          <section className={`card ${styles.section} ${styles.reviewIntro}`}>
            <div className={styles.sectionHeading}><div><span className="eyebrow">{isDe ? "02 / DATEN PRÜFEN" : "02 / CHECK THE DATA"}</span><h2>{isDe ? "Vor dem Konvertieren prüfen" : "Review before you convert"}</h2></div><span className="badge">{sourceLabel}</span></div>
            <p className={styles.helper}>{isDe ? "Vergleichen Sie das Original-PDF mit den Rechnungsdaten und prüfen Sie alle Hinweise vor dem Download." : "Compare the original PDF with the invoice data. Check any warnings before downloading."}</p>
            {inspection.warnings.length > 0 && <Notice tone="warning"><strong>{isDe ? `${inspection.warnings.length} ${inspection.warnings.length === 1 ? "Hinweis erfordert" : "Hinweise erfordern"} Ihre Aufmerksamkeit` : `${inspection.warnings.length} ${inspection.warnings.length === 1 ? "item needs" : "items need"} your attention`}</strong><ul className={styles.warnings}>{inspection.warnings.map((warning, index) => <li key={`${index}-${warning}`}>{warning}</li>)}</ul></Notice>}
            {inspection.warnings.length === 0 && <Notice tone="info">{isDe ? "Keine Auslesewarnungen vorhanden. Prüfen Sie die Angaben dennoch vor dem Export anhand des PDFs." : "No extraction warnings were returned. Check the details against the PDF before exporting."}</Notice>}
            {xmlAvailable ? <fieldset className={styles.modeFieldset}><legend>{isDe ? "Welche Rechnungsdaten sollen verwendet werden?" : "Which invoice data should we use?"}</legend>
              <DisabledTooltip reason={preserveModeDisabledReason} block>
                <label className={`${styles.modeOption} ${mode === "preserve" ? styles.selectedOption : ""}`}><input type="radio" name="conversion-mode" value="preserve" checked={mode === "preserve"} disabled={!preserveAvailable} onChange={() => { invalidate(false); setMode("preserve"); }} /><span><strong>{isDe ? "Vorhandenes XML verwenden" : "Use the existing XML"}</strong><small>{sourceXmlInvalid ? (isDe ? "Dieses XML hat die Prüfung nicht bestanden und kann nicht unverändert übernommen werden." : "This XML failed validation and cannot be used as it is.") : (isDe ? "Das bereitgestellte oder eingebettete XML unverändert behalten. Änderungen im Formular werden nicht exportiert." : "Keep the supplied or embedded XML unchanged. Changes to the editable form will not appear in the download.")}</small></span></label>
              </DisabledTooltip>
              <DisabledTooltip reason={reviewedModeDisabledReason} block>
                <label className={`${styles.modeOption} ${mode === "reviewed" ? styles.selectedOption : ""}`}><input type="radio" name="conversion-mode" value="reviewed" checked={mode === "reviewed"} disabled={draft === null} onChange={() => { invalidate(false); setMode("reviewed"); setEditorOpen(true); }} /><span><strong>{isDe ? "Angaben bearbeiten und neues XML erzeugen" : "Edit details and create new XML"}</strong><small>{isDe ? "Erkannte Felder korrigieren, neue Vorschau berechnen und XML für das gewählte Profil erzeugen." : "Correct the extracted fields, calculate a fresh preview, then generate XML for your chosen profile."}</small></span></label>
              </DisabledTooltip>
            </fieldset> : <p className={styles.workflowHint}>{isDe ? "Kein Rechnungs-XML gefunden. Prüfen Sie die erkannten Felder unten, um eines zu erzeugen." : "No invoice XML was found. Review the extracted fields below to create one."}</p>}
            {sourceXmlInvalid && <Notice tone="warning"><strong>{isDe ? "Das hochgeladene XML ist ungültig und kann nicht direkt übernommen werden." : "The uploaded XML failed validation, so it cannot be preserved."}</strong><ul className={styles.warnings}>{sourceValidation?.issues.filter(issue => issue.severity === "error").slice(0, 3).map((issue, index) => <li key={`${issue.code}-${index}`}><b>{issue.code}</b> — {issue.message}</li>)}</ul><p>{isDe ? "Entfernen Sie das XML, um die im PDF eingebetteten Daten zu nutzen, oder korrigieren Sie die Angaben im Bearbeitungsmodus." : "Remove the XML to use the data embedded in the PDF, or correct the reviewed details and create new XML."}</p></Notice>}
            {sourceValidationError && <Notice tone="warning">{isDe ? "Das bereitgestellte XML konnte noch nicht geprüft werden. Beim Export wird es vor dem Download validiert." : "The supplied XML could not be checked yet. Export will validate it before any download."}</Notice>}
            {draft === null && <Notice tone="warning">{isDe ? "Diese Quelle lässt sich nicht zuverlässig in ein bearbeitbares Formular abbilden. Prüfen Sie die Originaldaten unten." : "This source cannot be mapped reliably to an editable invoice. Review its original structured data below. You can preserve compatible XML; no replacement draft has been created."}</Notice>}
          </section>

          <section className={`card ${styles.section} ${styles.exportSection}`} aria-labelledby="export-heading">
            <div className={styles.sectionHeading}><div><span className="eyebrow">{isDe ? "03 / FERTIGE DATEI" : "03 / FINISHED FILE"}</span><h2 id="export-heading">{isDe ? "Ausgabe wählen" : "Choose the output"}</h2></div><span className={styles.smallIcon}><Download size={20} /></span></div>
            <p className={styles.exportLead}>{isDe ? "Profil wählen, Rechnung bestätigen und konvertierte Datei herunterladen." : "Choose a profile, confirm the invoice, then download the converted file."}</p>
            <Field label={isDe ? "Ausgabeprofil" : "Output profile"} hint={mode === "preserve" && reuseProfile === "auto" ? automaticOutput : selectedProfile?.description}>
              {mode === "reviewed" ? (
                <select value={profile} onChange={event => { invalidate(false); setProfile(event.target.value as Profile); }}>
                  {profiles.map(option => <option key={option.value} value={option.value}>{option.label} · {option.format}</option>)}
                </select>
              ) : (
                <DisabledTooltip reason={outputProfileTooltip} block>
                  <select value={reuseProfile} onChange={event => { invalidate(false); setReuseProfile(event.target.value as Profile | "auto"); }}>
                    <option value="auto">{isDe ? "Automatisch · passendes Profil beibehalten" : "Automatic · preserve matching profile"}</option>
                    {profiles.map(option => {
                      const isCompatible = compatible.includes(option.value);
                      return (
                        <option
                          key={option.value}
                          value={option.value}
                          disabled={!isCompatible}
                          title={!isCompatible ? preserveProfileDisabledReason(option.label) : undefined}
                        >
                          {option.label} · {option.format}{!isCompatible ? (isDe ? " (nicht kompatibel)" : " (incompatible)") : ""}
                        </option>
                      );
                    })}
                  </select>
                </DisabledTooltip>
              )}
            </Field>
            <p className={styles.exportStatus}><strong>{isDe ? `${outputFormat}-Ausgabe` : `${outputFormat} output`}</strong><span>{mode === "preserve" ? outputFormat === "PDF" ? (isDe ? "Originalseiten mit unverändert angehängtem XML" : "Original pages with unchanged XML attached") : (isDe ? "Original-XML, unverändert" : "Original XML, unchanged") : outputFormat === "PDF" ? (isDe ? "Originalseiten mit neu erzeugtem XML" : "Original pages with newly generated XML") : (isDe ? "Neues XML aus den geprüften Feldern" : "New XML from the reviewed fields")}</span></p>
            <DisabledTooltip reason={reviewDisabledReason} block>
              <label className={styles.reviewCheckbox}><input type="checkbox" checked={reviewed} disabled={busy !== null || (mode === "reviewed" ? !complete : !preserveAvailable)} onChange={event => setReviewed(event.target.checked)} /><span><strong>{isDe ? "Ich habe die Rechnung geprüft" : "I have reviewed the invoice"}</strong><small>{isDe ? `Ich habe das Original-PDF mit ${mode === "preserve" ? "dem strukturierten Original-XML" : "den geprüften Angaben und berechneten Summen"} einschließlich Warnungen, unbekannter Werte und eventueller Abweichungen verglichen.` : `I compared the original PDF with ${mode === "preserve" ? "the original structured XML" : "the reviewed details and calculated totals"}, including warnings, unknown values, and any differences.`}</small></span></label>
            </DisabledTooltip>
            {mode === "reviewed" && !complete && <p className={styles.workflowHint}>{isDe ? <>Vervollständigen Sie die <a href="#reviewed-details" onClick={() => setEditorOpen(true)}>bearbeitbaren Rechnungsangaben</a> und berechnen Sie eine aktuelle Vorschau, um den Download freizuschalten.</> : <>Complete the <a href="#reviewed-details" onClick={() => setEditorOpen(true)}>editable invoice details</a> and calculate a current preview to enable download.</>}</p>}
            {mode === "preserve" && sourceXmlInvalid && <Notice tone="warning">{isDe ? "Das bereitgestellte XML verstößt gegen Rechnungsregeln. Entfernen Sie es oder korrigieren Sie die Angaben im Bearbeitungsmodus." : "The supplied XML fails invoice rules, so export is unavailable. Remove it to use the PDF’s embedded XML, or fix the invoice in reviewed mode."}</Notice>}
            {error != null && errorContext === "export" && <ApiError error={error} />}
            {success && <Notice tone="success">{success}</Notice>}
            <DisabledTooltip reason={exportDisabledReason} block>
              <button className={`button button-primary ${styles.exportButton}`} onClick={exportInvoice} disabled={!canExport}>{busy === "export" ? <Loader2 className="spinner" size={17} /> : <Download size={17} />}{busy === "export" ? (isDe ? "Rechnung wird konvertiert…" : "Converting invoice…") : (isDe ? "Konvertieren & herunterladen" : "Convert & download")}<ArrowRight size={16} /></button>
            </DisabledTooltip>
            {outputFormat === "PDF" && <p className={styles.exportNote}>{isDe ? "Die PDF-Ausgabe behält Ihre hochgeladenen Seiten bei. Die PDF/A-Normalisierung kann die Darstellung leicht verändern; prüfen Sie das Ergebnis." : "PDF output retains your uploaded pages. PDF/A normalization can change their rendering; check the downloaded result."}</p>}
          </section>

          {inspection.source !== "pdf-text-or-ocr" && <details className={`card ${styles.sourceDetails}`}><summary>{isDe ? "Strukturierte Originalrechnung" : "Original structured invoice"} <span>{inspection.view.syntax.toUpperCase()} · {inspection.view.profile}</span></summary><div className={styles.sourceView}><SourceView view={inspection.view} file={inspection.source === "supplied-xml" ? sourceXml : pdf} /></div></details>}

          {inspection.source === "pdf-text-or-ocr" && <details className={`card ${styles.sourceDetails}`}><summary>{isDe ? "Erkannte Textstellen" : "Extraction evidence"} <span>{Object.keys(inspection.evidence).length} {isDe ? "Treffer" : "references"}</span></summary><div className={styles.evidence}>
            <p className={styles.helper}>{isDe ? "Diese Auszüge zeigen, wo mögliche Werte gefunden wurden. Bitte prüfen Sie sie anhand des Originals." : "These excerpts show where candidate values were found. They are evidence to review, not a guarantee that the values are correct."}</p>
            {Object.entries(inspection.evidence).length === 0 && <p className="muted">{isDe ? "Keine feldbezogenen Nachweise vorhanden." : "No field-level evidence was returned."}</p>}
            <dl>{Object.entries(inspection.evidence).map(([field, evidence]) => <div key={field}><dt>{field}<span>{isDe ? "Seite" : "Page"} {evidence.page}</span></dt><dd>{evidence.text}</dd></div>)}</dl>
            {inspection.pages.map(page => <details className={styles.details} key={page.page}><summary>{isDe ? "Seite" : "Page"} {page.page}<span>{page.method === "ocr" ? "OCR" : page.method === "text" ? (isDe ? "Extrahierter Text" : "Extracted text") : (isDe ? "Kein Text" : "No text")}</span></summary><pre className={styles.extractedText}>{page.text || (isDe ? "Auf dieser Seite wurde kein lesbarer Text gefunden." : "No readable text was found on this page.")}</pre></details>)}
          </div></details>}

          {mode === "reviewed" && draft !== null && <>
            <details id="reviewed-details" className={`card ${styles.reviewDetails}`} open={editorOpen} onToggle={event => setEditorOpen(event.currentTarget.open)}><summary>{isDe ? "Bearbeitbare Rechnungsangaben" : "Editable invoice details"} <span>{complete ? (isDe ? "Vorschau bereit" : "Preview ready") : (isDe ? "Prüfen & berechnen" : "Review & calculate")}</span></summary><div className={styles.reviewDetailsBody}><p className={styles.helper}>{isDe ? "Vergleichen Sie jedes Feld mit dem Original-PDF. Korrigieren Sie fehlende oder falsche Werte und berechnen Sie eine neue Vorschau." : "Compare each field with the original PDF. Update any missing or incorrect values, then calculate a new preview."}</p><InvoiceForm value={draft} errors={fieldErrors} onChange={value => { invalidate(); setDraft(value); }} /><div className={styles.previewActions}><p>{isDe ? "Jede Änderung setzt die vorherige Vorschau und Prüfbestätigung zurück." : "Every edit clears the previous preview and review confirmation."}</p><button type="button" className="button button-secondary" onClick={refreshPreview} disabled={busy !== null}>{busy === "preview" ? <Loader2 className="spinner" size={16} /> : <ScanLine size={16} />}{busy === "preview" ? (isDe ? "Vorschau wird berechnet…" : "Calculating preview…") : preview ? (isDe ? "Vorschau aktualisieren" : "Refresh preview") : (isDe ? "Vorschau & Summen berechnen" : "Preview & calculate")}</button></div>
              {error != null && errorContext === "preview" && <ApiError error={error} />}
              {preview && <Notice tone={complete ? "success" : "warning"}>{complete ? (isDe ? "Der geprüfte Entwurf ist vollständig. Prüfen Sie die Summen unten und bestätigen Sie die Prüfung." : "The reviewed draft is complete. Check the totals below and confirm your review.") : (isDe ? `${preview.invoice_errors.length} ${preview.invoice_errors.length === 1 ? "Rechnungsfeld erfordert" : "Rechnungsfelder erfordern"} Aufmerksamkeit. Korrigieren Sie die Angaben und aktualisieren Sie die Vorschau.` : `${preview.invoice_errors.length} invoice ${preview.invoice_errors.length === 1 ? "field needs" : "fields need"} attention. Correct the details and refresh the preview.`)}</Notice>}
            </div></details>
            <AmountComparison inspection={inspection} preview={preview} />
            <section className={`card ${styles.section}`}>
              <div className={styles.sectionHeading}>
                <div>
                  <span className="eyebrow">{isDe ? "KONVERTIERUNGSPRÜFUNG" : "CONVERSION AUDIT"}</span>
                  <h2>{isDe ? "Felder gegen Original abgleichen" : "Verify conversion against source"}</h2>
                </div>
                <button type="button" className="button button-secondary" disabled={aiBusy || !draft} onClick={() => void runConversionCheck()}>
                  {aiBusy ? <Loader2 className="spinner" size={16} /> : <Sparkles size={16} />}
                  {aiBusy ? (isDe ? "Prüfe…" : "Checking…") : (isDe ? "Konvertierung prüfen" : "Check conversion")}
                </button>
              </div>
              {aiError && <Notice tone="warning">{aiError}</Notice>}
              {aiResult && (
                <div style={{ display: "grid", gap: "12px", marginTop: "10px" }}>
                  <Notice tone={aiResult.passed ? "success" : "warning"}>
                    <strong>{aiResult.mode === "ai" ? (isDe ? "KI-Prüfung" : "AI Check") : (isDe ? "Textabgleich" : "Source Check")}:</strong> {aiResult.summary}
                  </Notice>
                  <div className={styles.tableScroll}>
                    <table className={styles.comparisonTable}>
                      <thead><tr><th>{isDe ? "Feld" : "Field"}</th><th>{isDe ? "Status" : "Status"}</th><th>{isDe ? "Detail" : "Detail"}</th></tr></thead>
                      <tbody>
                        {aiResult.checks.map(item => (
                          <tr key={item.field}>
                            <th scope="row">{item.label}</th>
                            <td><span className={`${styles.matchBadge} ${item.status === "verified" ? styles.match : item.status === "mismatch" ? styles.different : styles.unknown}`}>{item.status === "verified" ? (isDe ? "Bestätigt" : "Verified") : item.status === "mismatch" ? (isDe ? "Abweichung" : "Mismatch") : (isDe ? "Ungeprüft" : "Unverified")}</span></td>
                            <td>{item.detail}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {aiResult.notes.map((note, idx) => <p key={idx} className={styles.helper}>{note}</p>)}
                </div>
              )}
            </section>
            {preview && <details className={`card ${styles.sourceDetails}`}><summary>{isDe ? "Vorschau der geprüften Rechnung" : "Reviewed invoice preview"} <span>{complete ? (isDe ? "Vollständiger Entwurf" : "Complete draft") : (isDe ? "Vorläufiger Entwurf" : "Provisional draft")}</span></summary><div className={styles.previewBody}><PdfPreview base64={preview.pdf_base64} fields={preview.fields} nativeLanguagePdf={Boolean(preview.invoice?.logo_base64 !== undefined || preview.fields.some(f => f.field === "/logo_base64"))} /></div></details>}
          </>}

      </div>
    </div> : null}
  </div>;
}
