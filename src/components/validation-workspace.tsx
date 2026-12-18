"use client";

import { useEffect, useRef, useState } from "react";
import { unzipSync } from "fflate";
import { ArrowDownToLine, ArrowRight, Check, CheckCircle2, Eye, FileCheck2, FileText, Globe, LoaderCircle, ShieldCheck, X, XCircle } from "lucide-react";
import { api, saveDownload } from "@/lib/api";
import type { BatchValidation, InvoiceView, RuleIssue, ValidationResult } from "@/lib/invoice-api";
import type { EuValidationResult } from "@/app/api/validate-eu/route";
import type { Locale } from "@/lib/i18n";
import { ApiError, DisabledTooltip, EmptyState, FileDropzone, Notice, PageHeading } from "@/components/ui";
import { useLocale, useWorkspace } from "@/components/workspace-provider";
import { SourceView } from "./source-view";
import styles from "./document-tools.module.css";

export function ValidationStatus({ valid }: { valid: boolean | null }) {
  const isDe = useLocale() === "de";
  return <span className={`${styles.status} ${valid === true ? styles.valid : valid === false ? styles.invalid : styles.unchecked}`}>{valid === true ? <CheckCircle2 size={14} /> : valid === false ? <XCircle size={14} /> : <FileText size={14} />}{valid === true ? (isDe ? "Gültig" : "Valid") : valid === false ? (isDe ? "Ungültig" : "Invalid") : (isDe ? "Nicht prüfbar" : "Could not check")}</span>;
}

export function RuleIssues({ issues }: { issues: RuleIssue[] }) {
  const isDe = useLocale() === "de";
  if (!issues.length) return <p className={styles.noIssues}><Check size={15} />{isDe ? "Keine Validierungsfehler gemeldet." : "No validation issues reported."}</p>;
  return <div className={styles.issues}>{issues.map((issue, index) => <div key={index} className={`${styles.issue} ${issue.severity === "error" ? styles.issueError : styles.issueNotice}`}><div className={styles.issueHeader}><span>{issue.severity === "error" ? (isDe ? "Fehler" : "error") : (isDe ? "Hinweis" : issue.severity)}</span><code>{issue.code}</code></div><p>{issue.message}</p>{issue.location && <details><summary>{isDe ? "Stelle im Dokument" : "Document location"}</summary><code>{issue.location}</code></details>}</div>)}</div>;
}

function ResultDetails({ result }: { result: ValidationResult }) {
  const isDe = useLocale() === "de";
  return <><div className={styles.resultMetadata}>{result.profile && <span><span className="muted">{isDe ? "Profil" : "Profile"}</span>{result.profile}</span>}{result.invoice?.number && <span><span className="muted">{isDe ? "Rechnung" : "Invoice"}</span>{result.invoice.number}</span>}{result.invoice?.seller && <span><span className="muted">{isDe ? "Verkäufer" : "Seller"}</span>{result.invoice.seller}</span>}{result.invoice?.gross && <span><span className="muted">{isDe ? "Bruttobetrag" : "Gross amount"}</span>{result.invoice.gross} {result.invoice.currency}</span>}</div><RuleIssues issues={result.issues} />{result.checks?.length ? <div className={styles.checks}><span className="muted">{isDe ? "Durchgeführte Prüfungen" : "Checks completed"}</span>{result.checks.map((check, index) => <span key={index}><Check size={13} />{check}</span>)}</div> : null}</>;
}

function enforceLimits(files: File[], locale: Locale) {
  const isDe = locale === "de";
  if (!files.length) throw new Error(isDe ? "Bitte mindestens ein Dokument auswählen." : "Choose at least one document.");
  if (files.length > 20) throw new Error(isDe ? "Maximal 20 Dateien gleichzeitig auswählen." : "Choose up to 20 files at a time.");
  if (files.some(file => file.size > 20 * 1024 * 1024)) throw new Error(isDe ? "Jede hochgeladene Datei oder ZIP-Datei darf höchstens 20 MiB groß sein." : "Each uploaded file or ZIP must be 20 MiB or smaller.");
  if (files.reduce((total, file) => total + file.size, 0) > 40 * 1024 * 1024) throw new Error(isDe ? "Die Dateien dürfen zusammen höchstens 40 MiB groß sein." : "Choose files totaling no more than 40 MiB.");
}

async function readableMembers(files: File[], locale: Locale): Promise<{ file: File; label: string }[]> {
  const isDe = locale === "de";
  const members: { file: File; label: string }[] = [];
  let entries = 0; let size = 0;
  for (const file of files) {
    if (!/\.zip$/i.test(file.name)) { entries++; size += file.size; members.push({ file, label: file.name }); continue; }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const archive = unzipSync(bytes, { filter: entry => {
      if (entry.name.endsWith("/")) return false;
      entries++; size += entry.originalSize;
      if (entries > 20 || size > 40 * 1024 * 1024) throw new Error(isDe ? "Das Lesen von Archivquellen ist auf 20 Einträge und 40 MiB entpackten Inhalt begrenzt." : "Archive source reading is limited to 20 entries and 40 MiB of expanded content.");
      if (/\.zip$/i.test(entry.name)) throw new Error(isDe ? "Verschachtelte ZIP-Archive können nicht direkt gelesen werden." : "Nested ZIP archives cannot be opened for source reading.");
      return /\.(xml|pdf)$/i.test(entry.name);
    } });
    for (const [path, content] of Object.entries(archive)) {
      const name = path.split(/[\\/]/).pop() || "document.xml";
      const copy = new Uint8Array(content.length); copy.set(content);
      members.push({ file: new File([copy.buffer], name, { type: /\.pdf$/i.test(name) ? "application/pdf" : "application/xml" }), label: `${file.name} / ${path}` });
    }
  }
  if (entries > 20 || size > 40 * 1024 * 1024) throw new Error(isDe ? "Das Lesen von Quellen ist auf 20 Einträge und 40 MiB entpackten Inhalt begrenzt." : "Source reading is limited to 20 entries and 40 MiB of expanded content.");
  return members;
}

export function ValidationWorkspace() {
  const { addActivity, locale } = useWorkspace();
  const isDe = locale === "de";
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [csvBusy, setCsvBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [batch, setBatch] = useState<BatchValidation | null>(null);
  const [view, setView] = useState<InvoiceView | null>(null);
  const [sourceFile, setSourceFile] = useState<File | undefined>();
  const [inspectionError, setInspectionError] = useState<unknown>(null);
  const [inspecting, setInspecting] = useState(false);
  const [members, setMembers] = useState<{ file: File; label: string }[]>([]);
  const [memberError, setMemberError] = useState<unknown>(null);
  const [selectedMember, setSelectedMember] = useState(0);
  const [euBusy, setEuBusy] = useState(false);
  const [euResult, setEuResult] = useState<EuValidationResult | null>(null);
  const [euError, setEuError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const inspectController = useRef<AbortController | null>(null);
  const csvController = useRef<AbortController | null>(null);
  const euController = useRef<AbortController | null>(null);
  useEffect(() => () => { controller.current?.abort(); inspectController.current?.abort(); csvController.current?.abort(); euController.current?.abort(); }, []);

  function selectFiles(next: File[]) {
    controller.current?.abort(); inspectController.current?.abort(); csvController.current?.abort(); euController.current?.abort();
    setFiles(next); setBusy(false); setCsvBusy(false); setInspecting(false); setEuBusy(false); setError(null); setValidation(null); setBatch(null); setView(null); setSourceFile(undefined); setInspectionError(null); setMembers([]); setMemberError(null); setSelectedMember(0); setEuResult(null); setEuError(null);
  }

  async function inspect(file: File) {
    inspectController.current?.abort(); const next = new AbortController(); inspectController.current = next;
    setInspecting(true); setView(null); setInspectionError(null); setSourceFile(file);
    try { const result = await api.inspect(file, next.signal); if (!next.signal.aborted) setView(result); }
    catch (failure) { if (!next.signal.aborted) setInspectionError(failure); }
    finally { if (!next.signal.aborted) setInspecting(false); }
  }

  async function validate() {
    try { enforceLimits(files, locale); } catch (failure) { setError(failure); return; }
    controller.current?.abort(); inspectController.current?.abort(); const next = new AbortController(); controller.current = next;
    setBusy(true); setError(null); setValidation(null); setBatch(null); setView(null); setInspectionError(null); setMemberError(null); setMembers([]); setInspecting(false);
    const isBatch = files.length > 1 || /\.zip$/i.test(files[0].name);
    try {
      if (isBatch) {
        const results = await Promise.allSettled([api.validateBatch(files, next.signal), readableMembers(files, locale)]);
        if (next.signal.aborted) return;
        if (results[0].status === "fulfilled") {
          const result = results[0].value; setBatch(result);
          const valid = result.results.filter(row => row.valid === true).length;
          addActivity({ type: "validated", title: isDe ? "Stapelprüfung abgeschlossen" : "Batch validation completed", detail: isDe ? `${result.results.length} Dokumente · ${valid} gültig` : `${result.results.length} documents · ${valid} valid` });
        } else setError(results[0].reason);
        if (results[1].status === "fulfilled") setMembers(results[1].value); else setMemberError(results[1].reason);
      } else {
        setSourceFile(files[0]);
        const [check, source] = await Promise.allSettled([api.validate(files[0], next.signal), api.inspect(files[0], next.signal)]);
        if (next.signal.aborted) return;
        if (check.status === "fulfilled") { setValidation(check.value); addActivity({ type: "validated", title: check.value.valid ? (isDe ? "Rechnungsprüfung bestanden" : "Invoice validation passed") : (isDe ? "Rechnung erfordert Korrekturen" : "Invoice needs corrections"), detail: files[0].name }); } else setError(check.reason);
        if (source.status === "fulfilled") setView(source.value); else setInspectionError(source.reason);
      }
    } catch (failure) { if (!next.signal.aborted) setError(failure); }
    finally { if (!next.signal.aborted) setBusy(false); }
  }

  async function downloadCsv() {
    csvController.current?.abort(); const next = new AbortController(); csvController.current = next; setCsvBusy(true); setError(null);
    try { const result = await api.validateBatchCsv(files, next.signal); if (!next.signal.aborted) saveDownload(result); }
    catch (failure) { if (!next.signal.aborted) setError(failure); }
    finally { if (!next.signal.aborted) setCsvBusy(false); }
  }

  async function runOfficialEuCheck() {
    if (!sourceFile) return;
    euController.current?.abort();
    const next = new AbortController();
    euController.current = next;
    setEuBusy(true);
    setEuError(null);
    setEuResult(null);
    try {
      let xmlFile = sourceFile;
      if (/\.pdf$/i.test(sourceFile.name)) {
        const attachment = view?.attachments.find(item => item.embedded);
        if (!attachment) {
          throw new Error(isDe ? "Dieses PDF enthält kein eingebettetes Rechnungs-XML für die EU-Prüfung." : "This PDF has no embedded invoice XML for the EU validator.");
        }
        const downloaded = await api.attachment(sourceFile, attachment.index, "xml", next.signal);
        xmlFile = new File([downloaded.blob], downloaded.filename || "invoice.xml", { type: "application/xml" });
      }
      const form = new FormData();
      form.append("file", xmlFile);
      form.append("language", locale);
      const response = await fetch("/api/validate-eu", { method: "POST", body: form, signal: next.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.detail || `HTTP ${response.status}`);
      if (!next.signal.aborted) setEuResult(data as EuValidationResult);
    } catch (failure) {
      if (!next.signal.aborted) setEuError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (!next.signal.aborted) setEuBusy(false);
    }
  }

  const counts = batch ? { valid: batch.results.filter(row => row.valid === true).length, invalid: batch.results.filter(row => row.valid === false).length, error: batch.results.filter(row => row.valid === null).length } : null;
  return <>
    <PageHeading eyebrow={isDe ? "03 / PRÜFEN" : "03 / CHECK"} title={isDe ? "Rechnung prüfen" : "Check an invoice"} description={isDe ? "Validieren Sie XML oder ein hybrides PDF, lesen Sie alle Details aus und erkennen Sie Regelverstöße." : "Validate XML or a hybrid PDF, inspect its details, and see which rules need attention."} />
    <div className={styles.uploadLayout}><section className={`card ${styles.uploadCard}`}><div className={styles.stepHeading}><span className={styles.stepNumber}>01</span><div><h2>{isDe ? "Dokumente auswählen" : "Choose your documents"}</h2><p className="muted">{isDe ? "XML, hybrides PDF oder ein ZIP mit Rechnungen" : "XML, hybrid PDF, or a ZIP of invoices"}</p></div></div>
      <FileDropzone files={files} onFiles={selectFiles} accept=".xml,.pdf,.zip,application/xml,application/pdf,application/zip" multiple label={isDe ? "Rechnungen hier ablegen" : "Drop invoices here"} description={isDe ? "Dateien durchsuchen · bis zu 20 Dateien, je 20 MiB" : "Browse files · up to 20 files, 20 MiB each"} />
      <div className={styles.uploadActions}><span className="muted">{isDe ? "Ihre Dateien bleiben in dieser Sitzung." : "Your files stay in this session."}</span>{busy ? <button className="button button-secondary" onClick={() => { controller.current?.abort(); setBusy(false); }}><X size={16} />{isDe ? "Abbrechen" : "Cancel"}</button> : <button className="button button-primary" disabled={!files.length} onClick={validate}><ShieldCheck size={17} />{isDe ? (files.length > 1 || (files[0] && /\.zip$/i.test(files[0].name)) ? "Dokumente prüfen" : "Rechnung prüfen") : `Validate ${files.length > 1 || (files[0] && /\.zip$/i.test(files[0].name)) ? "documents" : "invoice"}`}<ArrowRight size={16} /></button>}</div>
      {busy && <div role="status" className={styles.loading}><LoaderCircle size={18} className={styles.spin} /><div><strong>{isDe ? "Dokumente werden geprüft" : "Checking your documents"}</strong><span>{isDe ? "Stapel werden Dokument für Dokument verarbeitet." : "Batches are processed one document at a time."}</span></div></div>}
    </section><aside className={`card ${styles.guideCard}`}><span className={styles.guideIcon}><FileCheck2 size={23} /></span><h3>{isDe ? "Klarer Überblick für jede Rechnung." : "A clear view of every invoice."}</h3><p>{isDe ? "Prüfergebnisse ansehen, einzelne Regeln nachvollziehen und die vom Aussteller erfassten Werte lesen." : "See validation results, follow individual rules, and read the values recorded by the issuer."}</p><ul><li><Check size={15} />{isDe ? "Schema- und Profilprüfungen" : "Schema and profile checks"}</li><li><Check size={15} />{isDe ? "Lesbare Quelldaten" : "Readable source details"}</li><li><Check size={15} />{isDe ? "Download von Anhängen" : "Attachment downloads"}</li></ul><div className={styles.guideNote}>{isDe ? "Ein einfaches PDF enthält eventuell kein eingebettetes Rechnungs-XML. Nutzen Sie „Konvertieren“, um den Inhalt auszulesen und zu prüfen." : "A plain PDF may have no embedded invoice XML. Use Convert PDF to extract and review its contents."}</div></aside></div>
    <ApiError error={error} />
    {validation && <section className={`card ${styles.resultCard}`}>
      <div className={styles.sectionHeader}>
        <div><p className="eyebrow">{isDe ? "Prüfergebnis" : "Validation result"}</p><h2>{files[0]?.name}</h2></div>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <DisabledTooltip reason={euBusy ? (isDe ? "Die EU-Prüfung läuft gerade." : "EU Test Bed validation is currently running.") : (/\.pdf$/i.test(sourceFile?.name || "") && !view?.attachments.some(a => a.embedded)) ? (isDe ? "Dieses PDF enthält kein eingebettetes XML. Die EU-Prüfung unterstützt nur XML- oder ZUGFeRD-Dateien." : "This plain PDF has no embedded XML. Official EU Test Bed only checks XML or ZUGFeRD PDFs.") : undefined}>
            <button type="button" className="button button-secondary" disabled={euBusy || (/\.pdf$/i.test(sourceFile?.name || "") && !view?.attachments.some(a => a.embedded))} onClick={() => void runOfficialEuCheck()}>
              {euBusy ? <LoaderCircle size={15} className={styles.spin} /> : <Globe size={15} />}
              {euBusy ? (isDe ? "EU-Prüfung läuft…" : "Checking with EU ITB…") : (isDe ? "Offizielle EU-Prüfung (EC ITB)" : "Official EU Check (EC ITB)")}
            </button>
          </DisabledTooltip>
          <ValidationStatus valid={validation.valid} />
        </div>
      </div>
      <ResultDetails result={validation} />
      {euError && <div style={{ marginTop: "16px" }}><Notice tone="warning">{euError}</Notice></div>}
      {euResult && (
        <div style={{ marginTop: "18px", paddingTop: "16px", borderTop: "1px solid var(--studio-line)" }}>
          <div className={styles.sectionHeader}>
            <div><p className="eyebrow">{euResult.service}</p><h3>{isDe ? `Offizielles EU-Ergebnis · Profil ${euResult.profileId.toUpperCase()}` : `Official EU Result · Profile ${euResult.profileId.toUpperCase()}`}</h3></div>
            <ValidationStatus valid={euResult.valid} />
          </div>
          <div className={styles.counts}>
            <span className={euResult.errors ? styles.invalid : styles.valid}>{euResult.errors} {isDe ? "Fehler" : "errors"}</span>
            <span className={styles.unchecked}>{euResult.warnings} {isDe ? "Warnungen" : "warnings"}</span>
          </div>
          {euResult.issues.length > 0 && (
            <div className={styles.issues}>
              {euResult.issues.map((issue, idx) => (
                <div key={idx} className={`${styles.issue} ${issue.severity === "error" ? styles.issueError : styles.issueNotice}`}>
                  <div className={styles.issueHeader}><span>{issue.severity === "error" ? (isDe ? "Fehler" : "error") : issue.severity}</span><code>EU-ITB</code></div>
                  <p>{issue.message}</p>
                  {issue.location && <details><summary>{isDe ? "Stelle im Dokument" : "Document location"}</summary><code>{issue.location}</code></details>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>}
    {batch && <section className={`card ${styles.resultCard}`}><div className={styles.sectionHeader}><div><p className="eyebrow">{isDe ? "Stapelbericht" : "Batch report"}</p><h2>{isDe ? `${batch.results.length} Dokumente geprüft` : `${batch.results.length} documents checked`}</h2></div><button className="button button-secondary" disabled={csvBusy || busy} onClick={downloadCsv}>{csvBusy ? <LoaderCircle size={16} className={styles.spin} /> : <ArrowDownToLine size={16} />}{csvBusy ? (isDe ? "CSV wird erstellt…" : "Preparing CSV…") : (isDe ? "CSV herunterladen" : "Download CSV")}</button></div><div className={styles.counts}><span className={styles.valid}>{counts?.valid} {isDe ? "gültig" : "valid"}</span><span className={styles.invalid}>{counts?.invalid} {isDe ? "ungültig" : "invalid"}</span><span className={styles.unchecked}>{counts?.error} {isDe ? "nicht prüfbar" : "could not check"}</span></div><div className={styles.batchResults}>{batch.results.map((row, index) => <details key={index} className={styles.batchRow}><summary><span className={styles.rowNumber}>{String(index + 1).padStart(2, "0")}</span><FileText size={18} /><strong>{row.file}</strong><ValidationStatus valid={row.valid} /></summary><div className={styles.batchBody}>{row.valid === null ? <ApiError error={new Error(`${row.error.code}: ${row.error.message}`)} /> : <ResultDetails result={row} />}</div></details>)}</div><p className={styles.caption}>{isDe ? "CSV-Downloads führen eine erneute Prüfung mit den ausgewählten Dateien durch." : "CSV downloads run a fresh check using the same selected files."}</p></section>}
    {batch && <section className={`card ${styles.resultCard}`}><div className={styles.sectionHeader}><div><p className="eyebrow">{isDe ? "Dokument lesen" : "Read a document"}</p><h2>{isDe ? "Originalrechnung ansehen" : "Explore an original invoice"}</h2></div><Eye size={21} /></div><ApiError error={memberError} />{members.length ? <div className={styles.memberPicker}><label htmlFor="source-member" className="sr-only">{isDe ? "Zu lesendes Dokument" : "Document to read"}</label><select id="source-member" value={selectedMember} onChange={event => { inspectController.current?.abort(); setInspecting(false); setView(null); setInspectionError(null); setSelectedMember(Number(event.target.value)); }}>{members.map((member, index) => <option key={index} value={index}>{index + 1}. {member.label}</option>)}</select><button className="button button-secondary" disabled={inspecting} onClick={() => inspect(members[selectedMember].file)}>{inspecting ? <LoaderCircle size={16} className={styles.spin} /> : <Eye size={16} />}{isDe ? "Dokument lesen" : "Read document"}</button></div> : !memberError && <p className="muted">{isDe ? "Keine XML- oder PDF-Dokumente zum Auslesen verfügbar." : "No XML or PDF documents are available for source reading."}</p>}</section>}
    {inspectionError != null && <div className={styles.inspectFailure}><Notice tone="warning">{isDe ? "Die Originalrechnung konnte nicht gelesen werden. Das Prüfergebnis wird oben separat angezeigt." : "The original invoice could not be read. Its validation result is shown separately above."}</Notice><ApiError error={inspectionError} /></div>}
    {view && <section className={`card ${styles.resultCard}`}><SourceView view={view} file={sourceFile} /></section>}
    {!validation && !batch && !view && !busy && !error && <EmptyState title={isDe ? "Bereit, wenn Sie es sind" : "Ready when you are"} description={isDe ? "Laden Sie eine Rechnung hoch, um den Prüfbericht und die Originaldaten zu sehen." : "Upload an invoice to see its validation report and original details."}><ShieldCheck size={32} /></EmptyState>}
  </>;
}
