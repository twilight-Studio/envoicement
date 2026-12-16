"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, ExternalLink, FileText, Paperclip } from "lucide-react";
import type { InvoiceView, SourceParty } from "@/lib/invoice-api";
import { api, saveDownload } from "@/lib/api";
import { ApiError } from "@/components/ui";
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
  return <section className={styles.party}><p className="eyebrow">{label}</p><h3>{party?.name || "Not provided"}</h3>
    {party && <><p className={styles.address}>{[party.trading_name, party.street, party.address_line_2, party.address_line_3, [party.postal_code, party.city].filter(Boolean).join(" "), party.region, party.country_code].filter(Boolean).join("\n")}</p>
      <Details values={[["VAT ID", party.vat_id], ["Tax ID", party.tax_id], ["Registration", party.registration_id], ["Contact", party.contact_name], ["Email", party.email], ["Phone", party.phone], ["Electronic address", party.electronic_address], ["Address scheme", party.electronic_address_scheme]]} /></>}
  </section>;
}

function externalUrl(value?: string): string | null {
  if (!value) return null;
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) ? url.href : null; } catch { return null; }
}

export function SourceView({ view, file }: { view: InvoiceView; file?: File }) {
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
    <div className={styles.sourceHeading}><div><p className="eyebrow">Original document</p><h2>{invoice.number || "Invoice details"}</h2></div><span className="badge">Read only</span></div>
    <div className={styles.sourceMeta}><span>{view.syntax.toUpperCase()}</span><span>{view.profile}</span><span>{view.document_kind === "credit-note" || invoice.document_type === "381" ? "Credit note" : "Invoice"}</span></div>
    <Details values={[["Issued", invoice.issue_date], ["Due", invoice.due_date], ["Supply date", invoice.supply_date], ["Currency", currency], ["Document code", invoice.document_type], ["Buyer reference", invoice.buyer_reference], ["Purchase order", invoice.purchase_order_reference], ["Preceding invoice", invoice.preceding_invoice_number], ["Preceding invoice date", invoice.preceding_invoice_date], ["Billing period from", invoice.billing_period_start], ["Billing period to", invoice.billing_period_end], ["Accounting reference", invoice.accounting_reference]]} />
    <div className={styles.parties}><Party label="From" party={invoice.seller} /><Party label="Bill to" party={invoice.buyer} /></div>
    <section><h3 className="section-title">Invoice items <span className="muted">({invoice.lines.length})</span></h3>
      <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Item</th><th>Quantity</th><th>Unit price</th><th>Price basis</th><th>VAT</th><th className={styles.numeric}>Line net</th></tr></thead><tbody>{invoice.lines.map((line, index) => <tr key={index}><td><strong>{line.name || line.description || `Line ${index + 1}`}</strong>{line.name && line.description && line.name !== line.description && <small>{line.description}</small>}{line.item_id && <small>Item: {line.item_id}</small>}{line.id && <small>Line {line.id}</small>}{(line.tax_exemption_reason || line.tax_exemption_code) && <small>{[line.tax_exemption_code, line.tax_exemption_reason].filter(Boolean).join(" · ")}</small>}</td><td>{display(line.quantity)} <small>{line.unit_code}</small></td><td>{amount(line.unit_price, currency)}</td><td>{line.base_quantity === undefined ? "Not provided" : `${line.base_quantity} ${line.unit_code || ""}`}</td><td>{display(line.tax_category)}{line.tax_rate != null ? ` · ${line.tax_rate}%` : ""}</td><td className={styles.numeric}>{amount(line.net_amount, currency)}</td></tr>)}</tbody></table></div>
      {invoice.lines.length === 0 && <p className="muted">This source contains no projected line items.</p>}
    </section>
    {invoice.allowances_charges.length > 0 && <section><h3 className="section-title">Allowances & charges</h3><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Type / reason</th><th>Base</th><th>Rate</th><th>Tax</th><th className={styles.numeric}>Amount</th></tr></thead><tbody>{invoice.allowances_charges.map((item, index) => <tr key={index}><td><strong>{display(item.kind)}</strong><small>{[item.reason_code, item.reason].filter(Boolean).join(" · ")}</small></td><td>{amount(item.base, currency)}</td><td>{item.rate == null ? "—" : `${item.rate}%`}</td><td>{[item.category, item.tax_rate == null ? null : `${item.tax_rate}%`].filter(Boolean).join(" · ") || "—"}</td><td className={styles.numeric}>{amount(item.amount, currency)}</td></tr>)}</tbody></table></div></section>}
    <div className={styles.totalsLayout}><section><h3 className="section-title">Tax breakdown</h3>{view.taxes.length ? <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Category</th><th>Rate</th><th>Taxable</th><th>Tax</th></tr></thead><tbody>{view.taxes.map((tax, index) => <tr key={index}><td>{display(tax.category)}{(tax.reason || tax.reason_code) && <small>{[tax.reason_code, tax.reason].filter(Boolean).join(" · ")}</small>}</td><td>{tax.rate == null ? "—" : `${tax.rate}%`}</td><td>{amount(tax.taxable, currency)}</td><td>{amount(tax.tax, currency)}</td></tr>)}</tbody></table></div> : <p className="muted">No tax breakdown provided.</p>}</section>
      <dl className={styles.totals}>{([ ["Line subtotal", view.totals.line_net], ["Allowances", view.totals.allowance], ["Charges", view.totals.charge], ["Net amount", view.totals.net], ["VAT", view.totals.tax], ["Gross amount", view.totals.gross], ["Prepaid", view.totals.prepaid], ["Rounding", view.totals.rounding], ["Amount due", view.totals.due] ] as [string, string | undefined][]).filter(([, value]) => value !== undefined).map(([label, value]) => <div key={label} className={label === "Amount due" ? styles.totalDue : ""}><dt>{label}</dt><dd>{amount(value, currency)}</dd></div>)}</dl>
    </div>
    {(invoice.payment || invoice.payment_terms) && <section><h3 className="section-title">Payment</h3><Details values={[["Means code", invoice.payment?.means_code], ["IBAN", invoice.payment?.iban], ["BIC", invoice.payment?.bic], ["Account name", invoice.payment?.account_name], ["Reference", invoice.payment?.reference], ["Terms", invoice.payment_terms]]} /></section>}
    {(invoice.note || invoice.notes?.length) && <section><h3 className="section-title">Notes</h3>{[invoice.note, ...(invoice.notes || [])].filter(Boolean).map((note, index) => <p key={index} className={styles.address}>{note}</p>)}</section>}
    {(view.attachments.length > 0 || (view.pdf_attachments?.length || 0) > 0) && <section><h3 className="section-title">Supporting attachments</h3><div className={styles.attachmentList}>{view.attachments.map((attachment, position) => { const url = externalUrl(attachment.url); const key = `xml-${attachment.index}`; return <div className={styles.attachment} key={`xml-${position}`}><Paperclip size={18} /><div><strong>{attachment.filename || attachment.document_id || `XML attachment ${attachment.index + 1}`}</strong><small>{["Invoice XML", attachment.media_type, attachment.description].filter(Boolean).join(" · ")}</small>{attachment.url && !url && <small>External link uses an unsupported URL format.</small>}</div>{attachment.embedded && file && <button type="button" className="button button-secondary" disabled={pending !== null} onClick={() => download(attachment.index, "xml")}><ArrowDownToLine size={15} />{pending === key ? "Downloading…" : "Download"}</button>}{url && <a className="button button-ghost" href={url} target="_blank" rel="noopener noreferrer">Open external link <ExternalLink size={14} /></a>}</div>; })}{view.pdf_attachments?.map((attachment, position) => <div className={styles.attachment} key={`pdf-${position}`}><FileText size={18} /><div><strong>{attachment.filename}</strong><small>PDF attachment · {attachment.media_type}</small></div>{file && <button type="button" className="button button-secondary" disabled={pending !== null} onClick={() => download(attachment.index, "pdf")}><ArrowDownToLine size={15} />{pending === `pdf-${attachment.index}` ? "Downloading…" : "Download"}</button>}</div>)}</div>{!file && <p className="muted">Keep the original file available to download its embedded attachments.</p>}<ApiError error={attachmentError} /></section>}
    {view.guideline_id && <details className={styles.guideline}><summary>Declared guideline</summary><code>{view.guideline_id}</code></details>}
  </div>;
}
