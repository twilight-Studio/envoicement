"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, ExternalLink, FileText, Paperclip } from "lucide-react";
import type { InvoiceView, SourceParty } from "@/lib/invoice-api";
import { api, saveDownload } from "@/lib/api";
import { ApiError } from "@/components/ui";
import { useLocale } from "@/components/workspace-provider";
import styles from "./document-tools.module.css";

function display(value: unknown): string {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

function amount(value: unknown, currency?: string | null) {
  return value === null || value === undefined || value === "" ? "—" : `${String(value)}${currency ? ` ${currency}` : ""}`;
}

function Details({ values }: { values: [string, unknown][] }) {
  return <dl className={styles.detailGrid}>{values.filter(([, value]) => value !== null && value !== undefined && value !== "").map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{display(value)}</dd></div>)}</dl>;
}

function Party({ label, party }: { label: string; party?: SourceParty }) {
  const isDe = useLocale() === "de";
  return <section className={styles.party}><p className="eyebrow">{label}</p><h3>{party?.name || (isDe ? "Nicht angegeben" : "Not provided")}</h3>
    {party && <><p className={styles.address}>{[party.trading_name, party.street, party.address_line_2, party.address_line_3, [party.postal_code, party.city].filter(Boolean).join(" "), party.region, party.country_code].filter(Boolean).join("\n")}</p>
      <Details values={[[isDe ? "USt-IdNr." : "VAT ID", party.vat_id], [isDe ? "Steuernummer" : "Tax ID", party.tax_id], [isDe ? "Registernummer" : "Registration", party.registration_id], [isDe ? "Kontakt" : "Contact", party.contact_name], [isDe ? "E-Mail" : "Email", party.email], [isDe ? "Telefon" : "Phone", party.phone], [isDe ? "Elektronische Adresse" : "Electronic address", party.electronic_address], [isDe ? "Adressschema" : "Address scheme", party.electronic_address_scheme]]} /></>}
  </section>;
}

function externalUrl(value?: string): string | null {
  if (!value) return null;
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) ? url.href : null; } catch { return null; }
}

export function SourceView({ view, file }: { view: InvoiceView; file?: File }) {
  const isDe = useLocale() === "de";
  const [attachmentError, setAttachmentError] = useState<unknown>(null);
  const [pending, setPending] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => { setAttachmentError(null); setPending(null); return () => controller.current?.abort(); }, [file, view]);
  const invoice = view.invoice;
  const currency = invoice.currency;

  async function download(index: number, source: "xml" | "pdf") {
    if (!file) return;
    controller.current?.abort();
    const next = new AbortController(); controller.current = next;
    setPending(`${source}-${index}`); setAttachmentError(null);
    try { const result = await api.attachment(file, index, source, next.signal); if (!next.signal.aborted) saveDownload(result); }
    catch (error) { if (!next.signal.aborted) setAttachmentError(error); }
    finally { if (!next.signal.aborted) setPending(null); }
  }

  return <div className={styles.sourceView}>
    <div className={styles.sourceHeading}><div><p className="eyebrow">{isDe ? "Originaldokument" : "Original document"}</p><h2>{invoice.number || (isDe ? "Rechnungsdetails" : "Invoice details")}</h2></div><span className="badge">{isDe ? "Schreibgeschützt" : "Read only"}</span></div>
    <div className={styles.sourceMeta}><span>{view.syntax.toUpperCase()}</span><span>{view.profile}</span><span>{view.document_kind === "credit-note" || invoice.document_type === "381" ? (isDe ? "Gutschrift" : "Credit note") : (isDe ? "Rechnung" : "Invoice")}</span></div>
    <Details values={[[isDe ? "Rechnungsdatum" : "Issued", invoice.issue_date], [isDe ? "Fällig am" : "Due", invoice.due_date], [isDe ? "Leistungsdatum" : "Supply date", invoice.supply_date], [isDe ? "Währung" : "Currency", currency], [isDe ? "Dokumentcode" : "Document code", invoice.document_type], [isDe ? "Käuferreferenz" : "Buyer reference", invoice.buyer_reference], [isDe ? "Bestellnummer" : "Purchase order", invoice.purchase_order_reference], [isDe ? "Vorherige Rechnung" : "Preceding invoice", invoice.preceding_invoice_number], [isDe ? "Vorheriges Rechnungsdatum" : "Preceding invoice date", invoice.preceding_invoice_date], [isDe ? "Abrechnungszeitraum von" : "Billing period from", invoice.billing_period_start], [isDe ? "Abrechnungszeitraum bis" : "Billing period to", invoice.billing_period_end], [isDe ? "Kontierungsreferenz" : "Accounting reference", invoice.accounting_reference]]} />
    <div className={styles.parties}><Party label={isDe ? "Rechnungssteller" : "From"} party={invoice.seller} /><Party label={isDe ? "Rechnungsempfänger" : "Bill to"} party={invoice.buyer} /></div>
    <section><h3 className="section-title">{isDe ? "Rechnungspositionen" : "Invoice items"} <span className="muted">({invoice.lines.length})</span></h3>
      <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{isDe ? "Position" : "Item"}</th><th>{isDe ? "Menge" : "Quantity"}</th><th>{isDe ? "Einzelpreis" : "Unit price"}</th><th>{isDe ? "Preisbasis" : "Price basis"}</th><th>{isDe ? "USt." : "VAT"}</th><th className={styles.numeric}>{isDe ? "Netto" : "Line net"}</th></tr></thead><tbody>{invoice.lines.map((line, index) => <tr key={index}><td><strong>{line.name || line.description || (isDe ? `Position ${index + 1}` : `Line ${index + 1}`)}</strong>{line.name && line.description && line.name !== line.description && <small>{line.description}</small>}{line.item_id && <small>{isDe ? "Artikel" : "Item"}: {line.item_id}</small>}{line.id && <small>{isDe ? "Pos." : "Line"} {line.id}</small>}{(line.tax_exemption_reason || line.tax_exemption_code) && <small>{[line.tax_exemption_code, line.tax_exemption_reason].filter(Boolean).join(" · ")}</small>}</td><td>{display(line.quantity)} <small>{line.unit_code}</small></td><td>{amount(line.unit_price, currency)}</td><td>{line.base_quantity === undefined ? (isDe ? "Nicht angegeben" : "Not provided") : `${line.base_quantity} ${line.unit_code || ""}`}</td><td>{display(line.tax_category)}{line.tax_rate != null ? ` · ${line.tax_rate}%` : ""}</td><td className={styles.numeric}>{amount(line.net_amount, currency)}</td></tr>)}</tbody></table></div>
      {invoice.lines.length === 0 && <p className="muted">{isDe ? "Dieses Dokument enthält keine projizierten Positionen." : "This source contains no projected line items."}</p>}
    </section>
    {invoice.allowances_charges.length > 0 && <section><h3 className="section-title">{isDe ? "Zu- und Abschläge" : "Allowances & charges"}</h3><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{isDe ? "Typ / Grund" : "Type / reason"}</th><th>{isDe ? "Basis" : "Base"}</th><th>{isDe ? "Satz" : "Rate"}</th><th>{isDe ? "Steuer" : "Tax"}</th><th className={styles.numeric}>{isDe ? "Betrag" : "Amount"}</th></tr></thead><tbody>{invoice.allowances_charges.map((item, index) => <tr key={index}><td><strong>{display(item.kind)}</strong><small>{[item.reason_code, item.reason].filter(Boolean).join(" · ")}</small></td><td>{amount(item.base, currency)}</td><td>{item.rate == null ? "—" : `${item.rate}%`}</td><td>{[item.category, item.tax_rate == null ? null : `${item.tax_rate}%`].filter(Boolean).join(" · ") || "—"}</td><td className={styles.numeric}>{amount(item.amount, currency)}</td></tr>)}</tbody></table></div></section>}
    <div className={styles.totalsLayout}><section><h3 className="section-title">{isDe ? "Steuerübersicht" : "Tax breakdown"}</h3>{view.taxes.length ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{isDe ? "Kategorie" : "Category"}</th><th>{isDe ? "Satz" : "Rate"}</th><th>{isDe ? "Bemessungsgrundlage" : "Taxable"}</th><th>{isDe ? "Steuerbetrag" : "Tax"}</th></tr></thead><tbody>{view.taxes.map((tax, index) => <tr key={index}><td>{display(tax.category)}{(tax.reason || tax.reason_code) && <small>{[tax.reason_code, tax.reason].filter(Boolean).join(" · ")}</small>}</td><td>{tax.rate == null ? "—" : `${tax.rate}%`}</td><td>{amount(tax.taxable, currency)}</td><td>{amount(tax.tax, currency)}</td></tr>)}</tbody></table></div> : <p className="muted">{isDe ? "Keine Steueraufschlüsselung vorhanden." : "No tax breakdown provided."}</p>}</section>
      <dl className={styles.totals}>{([ [isDe ? "Positionssumme" : "Line subtotal", view.totals.line_net], [isDe ? "Abschläge" : "Allowances", view.totals.allowance], [isDe ? "Zuschläge" : "Charges", view.totals.charge], [isDe ? "Nettobetrag" : "Net amount", view.totals.net], [isDe ? "Umsatzsteuer" : "VAT", view.totals.tax], [isDe ? "Gesamtbetrag" : "Gross amount", view.totals.gross], [isDe ? "Bereits bezahlt" : "Prepaid", view.totals.prepaid], [isDe ? "Rundung" : "Rounding", view.totals.rounding], [isDe ? "Zahlbetrag" : "Amount due", view.totals.due] ] as [string, string | undefined][]).filter(([, value]) => value !== undefined).map(([label, value]) => <div key={label} className={label === "Amount due" || label === "Zahlbetrag" ? styles.totalDue : ""}><dt>{label}</dt><dd>{amount(value, currency)}</dd></div>)}</dl>
    </div>
    {(invoice.payment || invoice.payment_terms) && <section><h3 className="section-title">{isDe ? "Zahlung" : "Payment"}</h3><Details values={[[isDe ? "Zahlungsmittelcode" : "Means code", invoice.payment?.means_code], ["IBAN", invoice.payment?.iban], ["BIC", invoice.payment?.bic], [isDe ? "Kontoinhaber" : "Account name", invoice.payment?.account_name], [isDe ? "Verwendungszweck" : "Reference", invoice.payment?.reference], [isDe ? "Zahlungsbedingungen" : "Terms", invoice.payment_terms]]} /></section>}
    {(invoice.note || invoice.notes?.length) && <section><h3 className="section-title">{isDe ? "Hinweise" : "Notes"}</h3>{[invoice.note, ...(invoice.notes || [])].filter(Boolean).map((note, index) => <p key={index} className={styles.address}>{note}</p>)}</section>}
    {(view.attachments.length > 0 || (view.pdf_attachments?.length || 0) > 0) && <section><h3 className="section-title">{isDe ? "Anhänge" : "Supporting attachments"}</h3><div className={styles.attachmentList}>{view.attachments.map((attachment, position) => { const url = externalUrl(attachment.url); const key = `xml-${attachment.index}`; return <div className={styles.attachment} key={`xml-${position}`}><Paperclip size={18} /><div><strong>{attachment.filename || attachment.document_id || (isDe ? `XML-Anhang ${attachment.index + 1}` : `XML attachment ${attachment.index + 1}`)}</strong><small>{[isDe ? "Rechnungs-XML" : "Invoice XML", attachment.media_type, attachment.description].filter(Boolean).join(" · ")}</small>{attachment.url && !url && <small>{isDe ? "Externer Link verwendet ein nicht unterstütztes URL-Format." : "External link uses an unsupported URL format."}</small>}</div>{attachment.embedded && file && <button type="button" className="button button-secondary" disabled={pending !== null} onClick={() => download(attachment.index, "xml")}><ArrowDownToLine size={15} />{pending === key ? (isDe ? "Lädt…" : "Downloading…") : (isDe ? "Herunterladen" : "Download")}</button>}{url && <a className="button button-ghost" href={url} target="_blank" rel="noopener noreferrer">{isDe ? "Externen Link öffnen" : "Open external link"} <ExternalLink size={14} /></a>}</div>; })}{view.pdf_attachments?.map((attachment, position) => <div className={styles.attachment} key={`pdf-${position}`}><FileText size={18} /><div><strong>{attachment.filename}</strong><small>{isDe ? "PDF-Anhang" : "PDF attachment"} · {attachment.media_type}</small></div>{file && <button type="button" className="button button-secondary" disabled={pending !== null} onClick={() => download(attachment.index, "pdf")}><ArrowDownToLine size={15} />{pending === `pdf-${attachment.index}` ? (isDe ? "Lädt…" : "Downloading…") : (isDe ? "Herunterladen" : "Download")}</button>}</div>)}</div>{!file && <p className="muted">{isDe ? "Originaldatei geöffnet lassen, um eingebettete Anhänge herunterzuladen." : "Keep the original file available to download its embedded attachments."}</p>}<ApiError error={attachmentError} /></section>}
    {view.guideline_id && <details className={styles.guideline}><summary>{isDe ? "Deklarierte Richtlinie" : "Declared guideline"}</summary><code>{view.guideline_id}</code></details>}
  </div>;
}
