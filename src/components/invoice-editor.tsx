"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownToLine, CheckCheck, Columns3, Eye, FilePenLine, FileText, LayoutPanelLeft, LoaderCircle, Plus, RefreshCw, Trash2 } from "lucide-react";
import type { FieldError, InvoiceDraft, PreviewResponse, Profile, VisibleColumn } from "@/lib/invoice-api";
import { InvoiceApiError, isCompletePreview } from "@/lib/invoice-api";
import { api, getLocalizedProfiles, saveDownload } from "@/lib/api";
import { useWorkspace } from "@/components/workspace-provider";
import { ApiError, DisabledTooltip, Field, Notice, PageHeading } from "@/components/ui";
import { InvoiceForm, fieldErrorPath } from "./invoice-form";
import { InvoiceSheet } from "./invoice-sheet";
import styles from "./editor.module.css";

function errorsFrom(error: unknown): FieldError[] {
  return error instanceof InvoiceApiError && Array.isArray(error.detail) ? error.detail : [];
}

export function InvoiceEditor() {
  const { draft, setDraft, addActivity, locale, connection } = useWorkspace();
  const isDe = locale === "de";
  const [editorMode, setEditorMode] = useState<"form" | "visual">("form");
  const [layoutMode, setLayoutMode] = useState<"edit" | "print">("edit");
  const [profile, setProfile] = useState<Profile>("zugferd-en16931");
  const [output, setOutput] = useState<"electronic" | "classic">("electronic");
  const [visibleColumns, setVisibleColumns] = useState<VisibleColumn[]>(["discount", "tax"]);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [clientLogo, setClientLogo] = useState<string | null>(null);
  const [clientWebsite, setClientWebsite] = useState("");
  const [clientDiscounts, setClientDiscounts] = useState<Record<number, string>>({});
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
  const supportsNewLayoutRef = useRef(false);
  const visibleColumnsRef = useRef(visibleColumns);
  useEffect(() => { visibleColumnsRef.current = visibleColumns; }, [visibleColumns]);
  const localeRef = useRef(locale);
  useEffect(() => { localeRef.current = locale; }, [locale]);

  const requestPreview = useCallback(async (snapshot: InvoiceDraft, mode: "edit" | "print") => {
    const requestRevision = ++revision.current;
    controller.current?.abort();
    const requestController = new AbortController();
    controller.current = requestController;
    setLoading(true);
    setError(undefined);
    try {
      const extras = supportsNewLayoutRef.current
        ? { language: localeRef.current, visible_columns: visibleColumnsRef.current }
        : {};
      const result = await api.preview(
        Object.keys(snapshot).length ? { invoice: snapshot, mode, ...extras } : extras,
        requestController.signal
      );
      if (!mounted.current || requestRevision !== revision.current || snapshot !== draftRef.current) return undefined;
      const detectedNew = Boolean(
        result.invoice?.logo_base64 !== undefined ||
        result.invoice?.seller?.website !== undefined ||
        result.fields.some(f => f.field === "/logo_base64" || f.field === "/seller/website" || /\/discount_percent$/.test(f.field))
      );
      supportsNewLayoutRef.current = detectedNew;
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
  }, [draft, layoutMode, visibleColumns, retry, requestPreview, busy]);

  const initialLocaleRef = useRef(locale);
  useEffect(() => {
    if (initialLocaleRef.current === locale) return;
    initialLocaleRef.current = locale;
    if (connection === "online" && !busy) {
      void requestPreview(draftRef.current, layoutMode);
    }
  }, [locale, connection, busy, layoutMode, requestPreview]);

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
      if (!response.ok) throw new Error(isDe ? "Die Beispielrechnung konnte nicht geladen werden." : "The sample invoice could not be loaded.");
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
      setActionError(new Error(isDe ? "Bitte füllen Sie die markierten Pflichtfelder aus, bevor Sie das Drucklayout öffnen." : "Complete the highlighted invoice fields before opening the print layout."));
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
        setActionError(new Error(isDe ? "Einige Rechnungsfelder erfordern noch Aufmerksamkeit. Prüfen Sie die markierten Felder und versuchen Sie es erneut." : "A few invoice fields still need attention. Review the highlighted fields and try again."));
        setLayoutMode("edit");
        return;
      }
      const extras = supportsNewLayoutRef.current ? { language: locale, visible_columns: visibleColumns } : {};
      const result = output === "classic"
        ? await api.createPdf({ ...current.invoice, ...extras })
        : await api.createEInvoice({ invoice: current.invoice, profile, ...extras });
      if (!mounted.current) return;
      saveDownload(result);
      setDownloaded(result.filename);
      addActivity({ title: isDe ? "Rechnung erstellt" : "Invoice created", detail: `${current.invoice.number} · ${output === "classic" ? (isDe ? "Klassisches PDF" : "Classic PDF") : profiles.find(item => item.value === profile)?.label ?? profile}`, type: "created" });
    } catch (cause) { if (mounted.current) setActionError(cause); }
    finally { if (mounted.current) setBusy(false); }
  };

  const profiles = getLocalizedProfiles(locale);
  const current = previewDraft === draft;
  const errors = [...(current ? preview?.invoice_errors ?? [] : []), ...errorsFrom(error), ...errorsFrom(actionError)];
  const uniqueErrors = errors.filter((item, index) => errors.findIndex(other => fieldErrorPath(other) === fieldErrorPath(item) && other.msg === item.msg) === index);
  const complete = current && preview && isCompletePreview(preview) && !error;
  const profileInfo = profiles.find(item => item.value === profile);
  const currency = draft.currency || "EUR";
  const status = loading || !current
    ? (isDe ? "Vorschau wird aktualisiert" : "Updating preview")
    : error
      ? (isDe ? "Vorschau prüfen" : "Preview needs attention")
      : complete
        ? (isDe ? "Bereit für den Export" : "Ready to export")
        : (isDe ? "Entwurf in Arbeit" : "Draft in progress");
  const selectedLineIndex = selectedField?.match(/^\/lines\/(\d+)\//)?.[1];

  const schemaExtras = {
    logo: preview?.invoice?.logo_base64 !== undefined || Boolean(preview?.fields.some(f => f.field === "/logo_base64")),
    website: preview?.invoice?.seller?.website !== undefined || Boolean(preview?.fields.some(f => f.field === "/seller/website")),
    discount: preview?.invoice?.lines?.[0]?.discount_percent !== undefined || Boolean(preview?.fields.some(f => /\/discount_percent$/.test(f.field))),
  };
  const supportsNewLayout = schemaExtras.logo || schemaExtras.website || schemaExtras.discount;
  const toggleColumn = (column: VisibleColumn) => {
    setVisibleColumns(currentCols =>
      currentCols.includes(column) ? currentCols.filter(item => item !== column) : [...currentCols, column]
    );
  };
  const effectiveDraft: InvoiceDraft = supportsNewLayout
    ? draft
    : {
        ...draft,
        logo_base64: clientLogo ?? draft.logo_base64 ?? null,
        seller: {
          ...draft.seller,
          website: clientWebsite || draft.seller?.website || undefined,
        },
        lines: (draft.lines ?? []).map((line, index) => ({
          ...line,
          discount_percent: clientDiscounts[index] ?? line.discount_percent ?? undefined,
        })),
      };
  const handleDraftChange = (next: InvoiceDraft) => {
    if (supportsNewLayout) {
      updateDraft(next);
      return;
    }
    setClientLogo(next.logo_base64 ?? null);
    setClientWebsite(next.seller?.website ?? "");
    const nextDiscounts: Record<number, string> = {};
    (next.lines ?? []).forEach((line, index) => {
      if (line.discount_percent !== undefined && line.discount_percent !== null && String(line.discount_percent) !== "") {
        nextDiscounts[index] = String(line.discount_percent);
      }
    });
    setClientDiscounts(nextDiscounts);

    const { logo_base64: removedLogo, ...restTop } = next;
    void removedLogo;
    const restSeller = next.seller
      ? (({ website: removedWebsite, ...sellerRest }) => {
          void removedWebsite;
          return sellerRest;
        })(next.seller)
      : next.seller;
    const restLines = (next.lines ?? []).map(({ discount_percent: removedDiscount, ...lineRest }) => {
      void removedDiscount;
      return lineRest;
    });
    updateDraft({ ...restTop, seller: restSeller, lines: restLines });
  };

  const pdfPanel = <div className={styles.previewPanel}>
    <div className={styles.previewHeader}>
      <div className={styles.previewHeading}><FileText size={17} /><span>{layoutMode === "print" ? (isDe ? "Druckvorschau" : "Print preview") : editorMode === "visual" ? (isDe ? "Direkt auf der Rechnung bearbeiten" : "Edit on the invoice") : (isDe ? "Live-Vorschau" : "Live preview")}</span></div>
      <div className={styles.previewActions}>
        {editorMode === "visual" && layoutMode === "edit" && <>
          <button type="button" className={styles.textButton} onClick={() => { const snapshot = draftRef.current; updateDraft({ ...snapshot, lines: [...(snapshot.lines ?? []), { quantity: "1", unit_code: "C62", tax_category: "S" }] }); setSelectedField(null); }} disabled={busy || (draft.lines?.length ?? 0) >= 200}><Plus size={15} /> {isDe ? "Zeile zufügen" : "Add line"}</button>
          {selectedLineIndex !== undefined && <button type="button" className={styles.textButton} onClick={() => { const index = Number(selectedLineIndex); const snapshot = draftRef.current; updateDraft({ ...snapshot, lines: (snapshot.lines ?? []).filter((_, lineIndex) => lineIndex !== index) }); setSelectedField(null); }} disabled={busy}><Trash2 size={14} /> {isDe ? "Position entfernen" : "Remove line"}</button>}
        </>}
        {supportsNewLayout && layoutMode === "edit" && (
          <div className={styles.columnsWrap}>
            <button type="button" className={styles.textButton} aria-expanded={columnsOpen} onClick={() => setColumnsOpen(open => !open)}>
              <Columns3 size={14} /> {isDe ? "Spalten konfigurieren" : "Configure columns"}
            </button>
            {columnsOpen && (
              <div className={styles.columnsPopover} role="group" aria-label={isDe ? "Tabellenspalten" : "Table columns"}>
                {([
                  ["discount", isDe ? "Rabatt" : "Discount"],
                  ["tax", isDe ? "Steuer" : "Tax"],
                  ["unit", isDe ? "Einheit" : "Unit"],
                ] as [VisibleColumn, string][]).map(([col, label]) => (
                  <label key={col}>
                    <input type="checkbox" checked={visibleColumns.includes(col)} onChange={() => toggleColumn(col)} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
        <button type="button" className={styles.textButton} onClick={() => void togglePrint()} disabled={busy}><Eye size={15} /> {layoutMode === "print" ? (isDe ? "Zurück zum Bearbeiten" : "Back to editing") : (isDe ? "Drucklayout" : "Print layout")}</button>
      </div>
    </div>
    <div className={styles.paperArea}>
      <InvoiceSheet
        draft={effectiveDraft}
        totals={current ? preview?.totals : undefined}
        errors={uniqueErrors}
        mode={layoutMode}
        selectedField={selectedField}
        onSelectField={setSelectedField}
        onChange={handleDraftChange}
        visibleColumns={visibleColumns}
        onToggleColumn={toggleColumn}
        canAddLine={(effectiveDraft.lines?.length ?? 0) < 200}
        onAddLine={() => {
          handleDraftChange({
            ...effectiveDraft,
            lines: [...(effectiveDraft.lines ?? []), { quantity: "1", unit_code: "C62", tax_category: "S" }],
          });
          setSelectedField(null);
        }}
        onRemoveLine={index => {
          const nextLines = (effectiveDraft.lines ?? []).filter((_, idx) => idx !== index);
          handleDraftChange({
            ...effectiveDraft,
            lines: nextLines.length > 0 ? nextLines : [{ quantity: "1", unit_code: "C62", tax_category: "S" }],
          });
          setSelectedField(null);
        }}
        interactiveDisabled={busy}
        compact={editorMode === "form"}
      />
    </div>
    <div className={styles.previewFooter}><span className={`${styles.statusDot} ${complete ? styles.statusReady : ""}`} /><span>{status}</span>{loading && <LoaderCircle size={13} className="spinner" />}<span className={styles.previewSize}>{isDe ? "A4 · Hochformat" : "A4 · Portrait"}</span></div>
  </div>;

  return <>
    <PageHeading eyebrow={isDe ? "01 / ERSTELLEN" : "01 / CREATE"} title={isDe ? "Rechnung erstellen" : "Create an invoice"} description={isDe ? "Klicken Sie direkt auf ein Feld in der Rechnung oder nutzen Sie das Formular. Exportieren Sie ein PDF oder eine E-Rechnung." : "Click a field on the invoice to type there, or use the structured form. Export a PDF or an electronic invoice."} actions={<button type="button" className="button button-secondary" onClick={() => void loadSample()} disabled={busy}><FileText size={16} /> {isDe ? "Beispiel laden" : "Load sample"}</button>} />
    <div className={styles.editorToolbar}><div className={styles.modeSwitch} role="tablist" aria-label={isDe ? "Rechnungseditor" : "Invoice editor"}><button type="button" role="tab" aria-selected={editorMode === "form"} className={editorMode === "form" ? styles.activeMode : ""} onClick={() => switchEditor("form")}><LayoutPanelLeft size={16} /> {isDe ? "Formular-Editor" : "Form editor"}</button><button type="button" role="tab" aria-selected={editorMode === "visual"} className={editorMode === "visual" ? styles.activeMode : ""} onClick={() => switchEditor("visual")}><FilePenLine size={16} /> {isDe ? "Visueller Editor" : "Visual editor"}</button></div><span className={styles.sessionHint}>{sample ? <><span className={styles.sampleBadge}>{isDe ? "BEISPIELDATEN" : "SAMPLE DATA"}</span> {isDe ? "Frei bearbeiten zum Ausprobieren" : "Edit freely to try the workflow"}</> : <><span className={styles.smallDot} /> {isDe ? "Ihr Entwurf bleibt in dieser Sitzung gespeichert" : "Your draft stays in this session"}</>}</span></div>
    {error != null && <div className={styles.errorBar}><ApiError error={error} /><button className="button button-ghost" type="button" onClick={() => setRetry(value => value + 1)}><RefreshCw size={14} /> {isDe ? "Vorschau erneut laden" : "Retry preview"}</button></div>}
    {actionError != null && <div className={styles.errorBar}><ApiError error={actionError} /></div>}
    <div className={`${styles.editorGrid} ${editorMode === "visual" ? styles.visualGrid : ""}`}>
      <div className={styles.editorMain}>
        {editorMode === "form" ? <div className={`card ${styles.formCard}`}><div className={styles.formCardHeader}><h2>{isDe ? "Rechnungsangaben" : "Invoice information"}</h2><span className={styles.softBadge}>{isDe ? "Entwurf" : "Draft"}</span></div><div className={styles.formScroll}><fieldset className={styles.editorFieldset} disabled={busy}><InvoiceForm value={effectiveDraft} onChange={handleDraftChange} errors={uniqueErrors} extras={{ logo: true, website: true, discount: true }} /></fieldset></div></div> : pdfPanel}
      </div>
      <aside className={styles.editorAside}>
        {editorMode === "form" && pdfPanel}
        <div className={`card ${styles.exportCard}`}>
          <div className={styles.exportHeading}><h2>{isDe ? "Gesamtsumme" : "Invoice total"}</h2><span className={styles.currencyTag}>{currency}</span></div>
          <dl className={styles.totals}>
            <div><dt>{isDe ? "Nettobetrag" : "Subtotal"}</dt><dd>{preview?.totals.net ?? "—"}</dd></div>
            {preview?.totals.taxes?.length
              ? preview.totals.taxes.map((group, idx) => (
                <div key={`${group.category}-${group.rate ?? "none"}-${idx}`}>
                  <dt>{isDe ? "Steuer" : "VAT"}{group.rate != null ? ` ${group.rate}%` : ` (${group.category})`}</dt>
                  <dd>{group.amount}</dd>
                </div>
              ))
              : <div><dt>{isDe ? "Umsatzsteuer" : "VAT"}</dt><dd>{preview?.totals.tax ?? "—"}</dd></div>}
            {preview?.totals.prepaid !== "0.00" && preview?.totals.prepaid && <div><dt>{isDe ? "Bereits bezahlt" : "Already paid"}</dt><dd>− {preview.totals.prepaid}</dd></div>}
            <div className={styles.totalDue}><dt>{isDe ? "Zahlbetrag" : "Amount due"}</dt><dd>{preview?.totals.payable ?? "—"}<small>{currency}</small></dd></div>
          </dl>
          {!complete && <p className={styles.provisional}>{isDe ? "Vorläufige Summen" : "Provisional totals"} · {uniqueErrors.length ? (isDe ? `${uniqueErrors.length} ${uniqueErrors.length === 1 ? "Feld" : "Felder"} prüfen` : `${uniqueErrors.length} field${uniqueErrors.length === 1 ? "" : "s"} to review`) : (isDe ? "Rechnung zur Bestätigung vervollständigen" : "complete the invoice to confirm")}</p>}
          <div className={styles.exportDivider} />
          <fieldset className={styles.editorFieldset} disabled={busy}>
            <Field label={isDe ? "Exportieren als" : "Export as"}><select value={output} onChange={event => setOutput(event.target.value as "electronic" | "classic")}><option value="electronic">{isDe ? "E-Rechnung" : "Electronic invoice"}</option><option value="classic">{isDe ? "Klassisches PDF" : "Classic PDF"}</option></select></Field>
            {output === "electronic" && <div className={styles.profileField}><Field label={isDe ? "Rechnungsstandard" : "Invoice standard"}><select value={profile} onChange={event => setProfile(event.target.value as Profile)}>{profiles.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}</select></Field><p>{profileInfo?.description}</p>{profile.includes("xrechnung") && <Notice tone="info">{isDe ? "Käuferreferenz, Kontaktdaten des Verkäufers, Zahlungsmittel und elektronische Adressen mit Schema angeben." : "Include a buyer reference, seller contact details, payment means and electronic addresses with schemes."}</Notice>}{profile === "peppol-ubl" && <Notice tone="info">{isDe ? "Beide elektronischen Adressen sowie Käufer- oder Bestellreferenz angeben. Die Datei wird direkt heruntergeladen." : "Include both electronic addresses and a buyer or order reference. The file is downloaded for you to deliver."}</Notice>}</div>}
          </fieldset>
          <DisabledTooltip reason={busy ? (isDe ? "Bitte warten, die Rechnung wird gerade erstellt." : "Please wait while the invoice is being prepared.") : undefined} block>
            <button type="button" className={`button button-primary ${styles.exportButton}`} onClick={() => void exportInvoice()} disabled={busy}>{busy ? <LoaderCircle size={17} className="spinner" /> : <ArrowDownToLine size={17} />}{busy ? (isDe ? "Rechnung wird erstellt…" : "Preparing invoice…") : output === "classic" ? (isDe ? "PDF herunterladen" : "Download PDF") : (isDe ? "E-Rechnung exportieren" : "Export e-invoice")}</button>
          </DisabledTooltip>
          <p className={styles.exportHint}><CheckCheck size={13} /> {output === "electronic" ? (isDe ? "Gegen den gewählten Standard geprüft" : "Checked against your selected standard") : (isDe ? "Ein sauberes, versandfertiges PDF" : "A clean, ready-to-share PDF")}</p>
          {downloaded && <Notice tone="success">{isDe ? `${downloaded} heruntergeladen` : `Downloaded ${downloaded}`}</Notice>}
        </div>
      </aside>
    </div>
  </>;
}

export default InvoiceEditor;
