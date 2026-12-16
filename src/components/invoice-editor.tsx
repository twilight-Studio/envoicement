"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownToLine, CheckCheck, Eye, FilePenLine, FileText, LayoutPanelLeft, LoaderCircle, RefreshCw } from "lucide-react";
import type { FieldError, InvoiceDraft, PreviewResponse, Profile } from "@/lib/invoice-api";
import { InvoiceApiError, isCompletePreview } from "@/lib/invoice-api";
import { api, PROFILES, saveDownload } from "@/lib/api";
import { useWorkspace } from "@/components/workspace-provider";
import { ApiError, Field, Notice, PageHeading } from "@/components/ui";
import { InvoiceForm, fieldErrorPath } from "./invoice-form";
import { PdfPreview } from "./pdf-preview";
import styles from "./editor.module.css";

function errorsFrom(error: unknown): FieldError[] {
  return error instanceof InvoiceApiError && Array.isArray(error.detail) ? error.detail : [];
}

export function InvoiceEditor() {
  const { draft, setDraft, addActivity } = useWorkspace();
  const [editorMode, setEditorMode] = useState<"form" | "visual">("form");
  const [layoutMode, setLayoutMode] = useState<"edit" | "print">("edit");
  const [profile, setProfile] = useState<Profile>("zugferd-en16931");
  const [output, setOutput] = useState<"electronic" | "classic">("electronic");
  const [preview, setPreview] = useState<PreviewResponse>();
  const [previewDraft, setPreviewDraft] = useState<InvoiceDraft>();
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [actionError, setActionError] = useState<unknown>();
  const [downloaded, setDownloaded] = useState<string>();
  const [sample, setSample] = useState(false);
  const [selectedField, setSelectedField] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const revision = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const draftRef = useRef(draft);
  useEffect(() => { draftRef.current = draft; }, [draft]);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; const currentRevision = revision; const currentController = controller; return () => { mounted.current = false; currentRevision.current++; currentController.current?.abort(); }; }, []);
  const focusFormField = useCallback((field: string) => {
    const target = document.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`[data-invoice-field="${CSS.escape(field)}"]`);
    if (!target) return;
    for (let parent = target.closest("details"); parent; parent = parent.parentElement?.closest("details") ?? null) parent.open = true;
    target.scrollIntoView({ block: "center", behavior: "smooth" });
    if (!target.disabled) target.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (editorMode !== "visual" || !selectedField) return;
    focusFormField(selectedField);
  }, [editorMode, selectedField, focusFormField]);

  const requestPreview = useCallback(async (snapshot: InvoiceDraft, mode: "edit" | "print") => {
    const requestRevision = ++revision.current;
    controller.current?.abort();
    const requestController = new AbortController();
    controller.current = requestController;
    setLoading(true);
    setError(undefined);
    try {
      const result = await api.preview(Object.keys(snapshot).length ? { invoice: snapshot, mode } : {}, requestController.signal);
      if (!mounted.current || requestRevision !== revision.current || snapshot !== draftRef.current) return undefined;
      setPreview(result);
      setPreviewDraft(snapshot);
      return result;
    } catch (cause: unknown) {
      if (!requestController.signal.aborted && mounted.current && requestRevision === revision.current && snapshot === draftRef.current) setError(cause);
      return undefined;
    } finally {
      if (mounted.current && requestRevision === revision.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (busy) return;
    revision.current++;
    controller.current?.abort();
    setLoading(true);
    const timer = window.setTimeout(() => { void requestPreview(draft, layoutMode); }, 450);
    return () => window.clearTimeout(timer);
  }, [draft, layoutMode, retry, requestPreview, busy]);

  const updateDraft = (next: InvoiceDraft) => {
    revision.current++;
    controller.current?.abort();
    draftRef.current = next;
    setDraft(next);
    setLayoutMode("edit");
    setActionError(undefined);
    setDownloaded(undefined);
  };
  const loadSample = async () => {
    setActionError(undefined);
    try {
      const response = await fetch("/examples/invoice.json");
      if (!response.ok) throw new Error("The sample invoice could not be loaded.");
      const value = await response.json() as InvoiceDraft;
      updateDraft(value);
      setSample(true);
      setSelectedField(null);
    } catch (cause) { setActionError(cause); }
  };
  const switchEditor = (mode: "form" | "visual") => {
    setSelectedField(null);
    setEditorMode(mode);
  };
  const togglePrint = async () => {
    const snapshot = draftRef.current;
    setActionError(undefined);
    if (layoutMode === "print") { setLayoutMode("edit"); return; }
    const current = await requestPreview(snapshot, "edit");
    if (!current) return;
    if (!isCompletePreview(current)) {
      setActionError(new Error("Complete the highlighted invoice fields before opening the print layout."));
      return;
    }
    setSelectedField(null);
    setLayoutMode("print");
  };
  const exportInvoice = async () => {
    const snapshot = draftRef.current;
    setBusy(true);
    setActionError(undefined);
    setDownloaded(undefined);
    try {
      const current = await requestPreview(snapshot, layoutMode);
      if (!current) return;
      if (!isCompletePreview(current)) {
        setActionError(new Error("A few invoice fields still need attention. Review the highlighted fields and try again."));
        setEditorMode("form");
        setLayoutMode("edit");
        return;
      }
      const result = output === "classic" ? await api.createPdf(current.invoice) : await api.createEInvoice({ invoice: current.invoice, profile });
      if (!mounted.current) return;
      saveDownload(result);
      setDownloaded(result.filename);
      addActivity({ title: "Invoice created", detail: `${current.invoice.number} · ${output === "classic" ? "Classic PDF" : PROFILES.find(item => item.value === profile)?.label ?? profile}`, type: "created" });
    } catch (cause) { if (mounted.current) setActionError(cause); }
    finally { if (mounted.current) setBusy(false); }
  };

  const current = previewDraft === draft;
  const errors = [...(current ? preview?.invoice_errors ?? [] : []), ...errorsFrom(error), ...errorsFrom(actionError)];
  const uniqueErrors = errors.filter((item, index) => errors.findIndex(other => fieldErrorPath(other) === fieldErrorPath(item) && other.msg === item.msg) === index);
  const complete = current && preview && isCompletePreview(preview) && !error;
  const profileInfo = PROFILES.find(item => item.value === profile);
  const currency = draft.currency || "EUR";
  const status = loading || !current ? "Updating preview" : error ? "Preview needs attention" : complete ? "Ready to export" : "Draft in progress";

  const pdfPanel = <div className={styles.previewPanel}>
    <div className={styles.previewHeader}><div className={styles.previewHeading}><FileText size={17} /><span>{layoutMode === "print" ? "Print preview" : "Live preview"}</span></div><button type="button" className={styles.textButton} onClick={() => void togglePrint()} disabled={busy}><Eye size={15} /> {layoutMode === "print" ? "Back to editing" : "Print layout"}</button></div>
    <div className={styles.paperArea}><PdfPreview base64={preview?.pdf_base64} fields={layoutMode === "edit" ? preview?.fields : []} preserveDuringUpdate interactiveDisabled={loading || !current || busy} selectedField={selectedField} onFieldClick={layoutMode === "edit" ? field => { setEditorMode("visual"); setSelectedField(field); requestAnimationFrame(() => focusFormField(field)); } : undefined} /></div>
    <div className={styles.previewFooter}><span className={`${styles.statusDot} ${complete ? styles.statusReady : ""}`} /><span>{status}</span>{loading && <LoaderCircle size={13} className="spinner" />}<span className={styles.previewSize}>A4 · Portrait</span></div>
  </div>;

  return <>
    <PageHeading eyebrow="01 / CREATE" title="Create an invoice" description="Enter details in the form or edit them on the invoice page. Export a PDF or an electronic invoice." actions={<button type="button" className="button button-secondary" onClick={() => void loadSample()} disabled={busy}><FileText size={16} /> Load sample</button>} />
    <div className={styles.editorToolbar}><div className={styles.modeSwitch} role="tablist" aria-label="Invoice editor"><button type="button" role="tab" aria-selected={editorMode === "form"} className={editorMode === "form" ? styles.activeMode : ""} onClick={() => switchEditor("form")}><LayoutPanelLeft size={16} /> Form editor</button><button type="button" role="tab" aria-selected={editorMode === "visual"} className={editorMode === "visual" ? styles.activeMode : ""} onClick={() => switchEditor("visual")}><FilePenLine size={16} /> Visual editor</button></div><span className={styles.sessionHint}>{sample ? <><span className={styles.sampleBadge}>SAMPLE DATA</span> Edit freely to try the workflow</> : <><span className={styles.smallDot} /> Your draft stays in this session</>}</span></div>
    {error != null && <div className={styles.errorBar}><ApiError error={error} /><button className="button button-ghost" type="button" onClick={() => setRetry(value => value + 1)}><RefreshCw size={14} /> Retry preview</button></div>}
    {actionError != null && <div className={styles.errorBar}><ApiError error={actionError} /></div>}
    <div className={`${styles.editorGrid} ${editorMode === "visual" ? styles.visualGrid : ""}`}>
      <div className={styles.editorMain}>
        {editorMode === "form" ? <div className={`card ${styles.formCard}`}><div className={styles.formCardHeader}><h2>Invoice information</h2><span className={styles.softBadge}>Draft</span></div><div className={styles.formScroll}><fieldset className={styles.editorFieldset} disabled={busy}><InvoiceForm value={draft} onChange={updateDraft} errors={uniqueErrors} /></fieldset></div></div> : pdfPanel}
      </div>
      <aside className={styles.editorAside}>
        {editorMode === "form" ? pdfPanel : <div className={`card ${styles.formCard} ${styles.visualFormCard}`}>
          <div className={styles.formCardHeader}><div><h2>Invoice form</h2><p>Click a field on the PDF to jump here, or edit any field below.</p></div></div>
          <div className={styles.formScroll}><fieldset className={styles.editorFieldset} disabled={busy}><InvoiceForm value={draft} onChange={updateDraft} errors={uniqueErrors} /></fieldset></div>
        </div>}
        <div className={`card ${styles.exportCard}`}>
          <div className={styles.exportHeading}><h2>Invoice total</h2><span className={styles.currencyTag}>{currency}</span></div>
          <dl className={styles.totals}><div><dt>Subtotal</dt><dd>{preview?.totals.net ?? "—"}</dd></div><div><dt>VAT</dt><dd>{preview?.totals.tax ?? "—"}</dd></div>{preview?.totals.prepaid !== "0.00" && preview?.totals.prepaid && <div><dt>Already paid</dt><dd>− {preview.totals.prepaid}</dd></div>}<div className={styles.totalDue}><dt>Amount due</dt><dd>{preview?.totals.payable ?? "—"}<small>{currency}</small></dd></div></dl>
          {!complete && <p className={styles.provisional}>Provisional totals · {uniqueErrors.length ? `${uniqueErrors.length} field${uniqueErrors.length === 1 ? "" : "s"} to review` : "complete the invoice to confirm"}</p>}
          <div className={styles.exportDivider} />
          <fieldset className={styles.editorFieldset} disabled={busy}>
            <Field label="Export as"><select value={output} onChange={event => setOutput(event.target.value as "electronic" | "classic")}><option value="electronic">Electronic invoice</option><option value="classic">Classic PDF</option></select></Field>
            {output === "electronic" && <div className={styles.profileField}><Field label="Invoice standard"><select value={profile} onChange={event => setProfile(event.target.value as Profile)}>{PROFILES.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}</select></Field><p>{profileInfo?.description}</p>{profile.includes("xrechnung") && <Notice tone="info">Include a buyer reference, seller contact details, payment means and electronic addresses with schemes.</Notice>}{profile === "peppol-ubl" && <Notice tone="info">Include both electronic addresses and a buyer or order reference. The file is downloaded for you to deliver.</Notice>}</div>}
          </fieldset>
          <button type="button" className={`button button-primary ${styles.exportButton}`} onClick={() => void exportInvoice()} disabled={busy}>{busy ? <LoaderCircle size={17} className="spinner" /> : <ArrowDownToLine size={17} />}{busy ? "Preparing invoice…" : output === "classic" ? "Download PDF" : "Export e-invoice"}</button>
          <p className={styles.exportHint}><CheckCheck size={13} /> {output === "electronic" ? "Checked against your selected standard" : "A clean, ready-to-share PDF"}</p>
          {downloaded && <Notice tone="success">Downloaded {downloaded}</Notice>}
        </div>
      </aside>
    </div>
  </>;
}

export default InvoiceEditor;
