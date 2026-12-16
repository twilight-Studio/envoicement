"use client";

import { useEffect, useRef, useState } from "react";
import { unzipSync } from "fflate";
import { ArrowDownToLine, ArrowRight, Check, CheckCircle2, Eye, FileCheck2, FileText, LoaderCircle, ShieldCheck, X, XCircle } from "lucide-react";
import { api, saveDownload } from "@/lib/api";
import type { BatchValidation, InvoiceView, RuleIssue, ValidationResult } from "@/lib/invoice-api";
import { ApiError, EmptyState, FileDropzone, Notice, PageHeading } from "@/components/ui";
import { useWorkspace } from "@/components/workspace-provider";
import { SourceView } from "./source-view";
import styles from "./document-tools.module.css";

export function ValidationStatus({ valid }: { valid: boolean | null }) {
  return <span className={`${styles.status} ${valid === true ? styles.valid : valid === false ? styles.invalid : styles.unchecked}`}>{valid === true ? <CheckCircle2 size={14} /> : valid === false ? <XCircle size={14} /> : <FileText size={14} />}{valid === true ? "Valid" : valid === false ? "Invalid" : "Could not check"}</span>;
}

export function RuleIssues({ issues }: { issues: RuleIssue[] }) {
  if (!issues.length) return <p className={styles.noIssues}><Check size={15} />No validation issues reported.</p>;
  return <div className={styles.issues}>{issues.map((issue, index) => <div key={index} className={`${styles.issue} ${issue.severity === "error" ? styles.issueError : styles.issueNotice}`}><div className={styles.issueHeader}><span>{issue.severity}</span><code>{issue.code}</code></div><p>{issue.message}</p>{issue.location && <details><summary>Document location</summary><code>{issue.location}</code></details>}</div>)}</div>;
}

function ResultDetails({ result }: { result: ValidationResult }) {
  return <><div className={styles.resultMetadata}>{result.profile && <span><span className="muted">Profile</span>{result.profile}</span>}{result.invoice?.number && <span><span className="muted">Invoice</span>{result.invoice.number}</span>}{result.invoice?.seller && <span><span className="muted">Seller</span>{result.invoice.seller}</span>}{result.invoice?.gross && <span><span className="muted">Gross amount</span>{result.invoice.gross} {result.invoice.currency}</span>}</div><RuleIssues issues={result.issues} />{result.checks?.length ? <div className={styles.checks}><span className="muted">Checks completed</span>{result.checks.map((check, index) => <span key={index}><Check size={13} />{check}</span>)}</div> : null}</>;
}

function enforceLimits(files: File[]) {
  if (!files.length) throw new Error("Choose at least one document.");
  if (files.length > 20) throw new Error("Choose up to 20 files at a time.");
  if (files.some(file => file.size > 20 * 1024 * 1024)) throw new Error("Each uploaded file or ZIP must be 20 MiB or smaller.");
  if (files.reduce((total, file) => total + file.size, 0) > 40 * 1024 * 1024) throw new Error("Choose files totaling no more than 40 MiB.");
}

async function readableMembers(files: File[]): Promise<{ file: File; label: string }[]> {
  const members: { file: File; label: string }[] = [];
  let entries = 0; let size = 0;
  for (const file of files) {
    if (!/\.zip$/i.test(file.name)) { entries++; size += file.size; members.push({ file, label: file.name }); continue; }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const archive = unzipSync(bytes, { filter: entry => {
      if (entry.name.endsWith("/")) return false;
      entries++; size += entry.originalSize;
      if (entries > 20 || size > 40 * 1024 * 1024) throw new Error("Archive source reading is limited to 20 entries and 40 MiB of expanded content.");
      if (/\.zip$/i.test(entry.name)) throw new Error("Nested ZIP archives cannot be opened for source reading.");
      return /\.(xml|pdf)$/i.test(entry.name);
    } });
    for (const [path, content] of Object.entries(archive)) {
      const name = path.split(/[\\/]/).pop() || "document.xml";
      const copy = new Uint8Array(content.length); copy.set(content);
      members.push({ file: new File([copy.buffer], name, { type: /\.pdf$/i.test(name) ? "application/pdf" : "application/xml" }), label: `${file.name} / ${path}` });
    }
  }
  if (entries > 20 || size > 40 * 1024 * 1024) throw new Error("Source reading is limited to 20 entries and 40 MiB of expanded content.");
  return members;
}

export function ValidationWorkspace() {
  const { addActivity } = useWorkspace();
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
  const controller = useRef<AbortController | null>(null);
  const inspectController = useRef<AbortController | null>(null);
  const csvController = useRef<AbortController | null>(null);
  useEffect(() => () => { controller.current?.abort(); inspectController.current?.abort(); csvController.current?.abort(); }, []);

  function selectFiles(next: File[]) {
    controller.current?.abort(); inspectController.current?.abort(); csvController.current?.abort();
    setFiles(next); setBusy(false); setCsvBusy(false); setInspecting(false); setError(null); setValidation(null); setBatch(null); setView(null); setSourceFile(undefined); setInspectionError(null); setMembers([]); setMemberError(null); setSelectedMember(0);
  }

  async function inspect(file: File) {
    inspectController.current?.abort(); const next = new AbortController(); inspectController.current = next;
    setInspecting(true); setView(null); setInspectionError(null); setSourceFile(file);
    try { const result = await api.inspect(file, next.signal); if (!next.signal.aborted) setView(result); }
    catch (failure) { if (!next.signal.aborted) setInspectionError(failure); }
    finally { if (!next.signal.aborted) setInspecting(false); }
  }

  async function validate() {
    try { enforceLimits(files); } catch (failure) { setError(failure); return; }
    controller.current?.abort(); inspectController.current?.abort(); const next = new AbortController(); controller.current = next;
    setBusy(true); setError(null); setValidation(null); setBatch(null); setView(null); setInspectionError(null); setMemberError(null); setMembers([]); setInspecting(false);
    const isBatch = files.length > 1 || /\.zip$/i.test(files[0].name);
    try {
      if (isBatch) {
        const results = await Promise.allSettled([api.validateBatch(files, next.signal), readableMembers(files)]);
        if (next.signal.aborted) return;
        if (results[0].status === "fulfilled") {
          const result = results[0].value; setBatch(result);
          const valid = result.results.filter(row => row.valid === true).length;
          addActivity({ type: "validated", title: "Batch validation completed", detail: `${result.results.length} documents · ${valid} valid` });
        } else setError(results[0].reason);
        if (results[1].status === "fulfilled") setMembers(results[1].value); else setMemberError(results[1].reason);
      } else {
        setSourceFile(files[0]);
        const [check, source] = await Promise.allSettled([api.validate(files[0], next.signal), api.inspect(files[0], next.signal)]);
        if (next.signal.aborted) return;
        if (check.status === "fulfilled") { setValidation(check.value); addActivity({ type: "validated", title: check.value.valid ? "Invoice validation passed" : "Invoice needs corrections", detail: files[0].name }); } else setError(check.reason);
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

  const counts = batch ? { valid: batch.results.filter(row => row.valid === true).length, invalid: batch.results.filter(row => row.valid === false).length, error: batch.results.filter(row => row.valid === null).length } : null;
  return <>
    <PageHeading eyebrow="03 / CHECK" title="Check an invoice" description="Validate XML or a hybrid PDF, inspect its details, and see which rules need attention." />
    <div className={styles.uploadLayout}><section className={`card ${styles.uploadCard}`}><div className={styles.stepHeading}><span className={styles.stepNumber}>01</span><div><h2>Choose your documents</h2><p className="muted">XML, hybrid PDF, or a ZIP of invoices</p></div></div>
      <FileDropzone files={files} onFiles={selectFiles} accept=".xml,.pdf,.zip,application/xml,application/pdf,application/zip" multiple label="Drop invoices here" description="Browse files · up to 20 files, 20 MiB each" />
      <div className={styles.uploadActions}><span className="muted">Your files stay in this session.</span>{busy ? <button className="button button-secondary" onClick={() => { controller.current?.abort(); setBusy(false); }}><X size={16} />Cancel</button> : <button className="button button-primary" disabled={!files.length} onClick={validate}><ShieldCheck size={17} />Validate {files.length > 1 || (files[0] && /\.zip$/i.test(files[0].name)) ? "documents" : "invoice"}<ArrowRight size={16} /></button>}</div>
      {busy && <div role="status" className={styles.loading}><LoaderCircle size={18} className={styles.spin} /><div><strong>Checking your documents</strong><span>Batches are processed one document at a time.</span></div></div>}
    </section><aside className={`card ${styles.guideCard}`}><span className={styles.guideIcon}><FileCheck2 size={23} /></span><h3>A clear view of every invoice.</h3><p>See validation results, follow individual rules, and read the values recorded by the issuer.</p><ul><li><Check size={15} />Schema and profile checks</li><li><Check size={15} />Readable source details</li><li><Check size={15} />Attachment downloads</li></ul><div className={styles.guideNote}>A plain PDF may have no embedded invoice XML. Use Convert PDF to extract and review its contents.</div></aside></div>
    <ApiError error={error} />
    {validation && <section className={`card ${styles.resultCard}`}><div className={styles.sectionHeader}><div><p className="eyebrow">Validation result</p><h2>{files[0]?.name}</h2></div><ValidationStatus valid={validation.valid} /></div><ResultDetails result={validation} /></section>}
    {batch && <section className={`card ${styles.resultCard}`}><div className={styles.sectionHeader}><div><p className="eyebrow">Batch report</p><h2>{batch.results.length} documents checked</h2></div><button className="button button-secondary" disabled={csvBusy || busy} onClick={downloadCsv}>{csvBusy ? <LoaderCircle size={16} className={styles.spin} /> : <ArrowDownToLine size={16} />}{csvBusy ? "Preparing CSV…" : "Download CSV"}</button></div><div className={styles.counts}><span className={styles.valid}>{counts?.valid} valid</span><span className={styles.invalid}>{counts?.invalid} invalid</span><span className={styles.unchecked}>{counts?.error} could not check</span></div><div className={styles.batchResults}>{batch.results.map((row, index) => <details key={index} className={styles.batchRow}><summary><span className={styles.rowNumber}>{String(index + 1).padStart(2, "0")}</span><FileText size={18} /><strong>{row.file}</strong><ValidationStatus valid={row.valid} /></summary><div className={styles.batchBody}>{row.valid === null ? <ApiError error={new Error(`${row.error.code}: ${row.error.message}`)} /> : <ResultDetails result={row} />}</div></details>)}</div><p className={styles.caption}>CSV downloads run a fresh check using the same selected files.</p></section>}
    {batch && <section className={`card ${styles.resultCard}`}><div className={styles.sectionHeader}><div><p className="eyebrow">Read a document</p><h2>Explore an original invoice</h2></div><Eye size={21} /></div><ApiError error={memberError} />{members.length ? <div className={styles.memberPicker}><label htmlFor="source-member" className="sr-only">Document to read</label><select id="source-member" value={selectedMember} onChange={event => { inspectController.current?.abort(); setInspecting(false); setView(null); setInspectionError(null); setSelectedMember(Number(event.target.value)); }}>{members.map((member, index) => <option key={index} value={index}>{index + 1}. {member.label}</option>)}</select><button className="button button-secondary" disabled={inspecting} onClick={() => inspect(members[selectedMember].file)}>{inspecting ? <LoaderCircle size={16} className={styles.spin} /> : <Eye size={16} />}Read document</button></div> : !memberError && <p className="muted">No XML or PDF documents are available for source reading.</p>}</section>}
    {inspectionError != null && <div className={styles.inspectFailure}><Notice tone="warning">The original invoice could not be read. Its validation result is shown separately above.</Notice><ApiError error={inspectionError} /></div>}
    {view && <section className={`card ${styles.resultCard}`}><SourceView view={view} file={sourceFile} /></section>}
    {!validation && !batch && !view && !busy && !error && <EmptyState title="Ready when you are" description="Upload an invoice to see its validation report and original details."><ShieldCheck size={32} /></EmptyState>}
  </>;
}
