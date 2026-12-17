"use client";

import { useId, useState } from "react";
import { Plus, Trash2, ChevronDown, Upload, X } from "lucide-react";
import type { FieldError, InvoiceDraft, TaxCategory } from "@/lib/invoice-api";
import { DEFAULT_LOCALE, FIELD_LABELS, TAX_CATEGORY_LABELS, translateFieldError, type Locale } from "@/lib/i18n";
import { logoPreviewSrc, readLogoFile } from "@/lib/logo";
import { Field } from "@/components/ui";
import { useLocale } from "@/components/workspace-provider";
import styles from "./editor.module.css";

const TAX_CATEGORY_CODES: TaxCategory[] = ["S", "Z", "E", "AE", "K", "G", "O", "L", "M"];

export const TAX_CATEGORIES: { value: TaxCategory; label: string }[] = TAX_CATEGORY_CODES.map(code => ({
  value: code,
  label: TAX_CATEGORY_LABELS[DEFAULT_LOCALE][code],
}));

const decimalFields = new Set(["quantity", "unit_price", "discount_percent", "tax_rate", "prepaid_amount"]);
const dateFields = new Set(["issue_date", "due_date", "supply_date", "preceding_invoice_date"]);

export function getFieldLabel(path: string, locale: Locale = DEFAULT_LOCALE): string {
  const parts = path.split("/").filter(Boolean);
  const key = parts.at(-1) ?? "";
  const label = FIELD_LABELS[locale][key] ?? (key ? key.replaceAll("_", " ") : locale === "de" ? "Rechnungsfeld" : "Invoice field");
  if (parts[0] === "lines") return locale === "de" ? `${label}, Position ${Number(parts[1]) + 1}` : `${label}, line ${Number(parts[1]) + 1}`;
  if (parts[0] === "seller" || parts[0] === "buyer") {
    const partyLabel = parts[0] === "seller" ? (locale === "de" ? "Verkäufer" : "Seller") : (locale === "de" ? "Käufer" : "Buyer");
    return `${partyLabel}: ${label}`;
  }
  return label;
}

export function fieldErrorPath(error: FieldError) {
  const loc = [...error.loc];
  while (loc[0] === "body" || loc[0] === "invoice") loc.shift();
  return "/" + loc.join("/");
}

export function getDraftField(draft: InvoiceDraft, path: string): string {
  let value: unknown = draft;
  for (const part of path.split("/").filter(Boolean)) value = value && typeof value === "object" ? (value as Record<string, unknown>)[part] : undefined;
  return value == null ? "" : String(value);
}

export function setDraftField(draft: InvoiceDraft, path: string, raw: string): InvoiceDraft {
  const next = structuredClone(draft);
  const parts = path.split("/").filter(Boolean);
  let target = next as Record<string, unknown>;
  for (const part of parts.slice(0, -1)) {
    if (!target[part]) target[part] = {};
    target = target[part] as Record<string, unknown>;
  }
  const key = parts.at(-1)!;
  const value = ["country_code", "currency", "unit_code"].includes(key) ? raw.toUpperCase() : raw;
  target[key] = value === "" ? null : value;
  if (key === "tax_category") {
    if (value === "O") target.tax_rate = null;
    else if (["Z", "E", "AE", "K", "G"].includes(value)) target.tax_rate = "0";
    else if (value === "S" && Number(target.tax_rate ?? 0) <= 0) target.tax_rate = null;
  }
  if (next.payment && Object.values(next.payment).every(value => value == null || value === "")) next.payment = null;
  return next;
}

export function InvoiceFieldInput({ path, value, onChange, error, autoFocus = false, id }: {
  path: string; value: string; onChange: (value: string) => void; error?: string; autoFocus?: boolean; id?: string;
}) {
  const locale = useLocale();
  const isDe = locale === "de";
  const key = path.split("/").at(-1)!;
  const props = {
    id, value, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => onChange(event.target.value),
    "aria-label": getFieldLabel(path, locale), "aria-invalid": !!error, autoFocus,
    "data-invoice-field": path,
    autoComplete: "off", maxLength: key === "note" ? 2000 : 500,
  };
  if (key === "document_type") return <select {...props}><option value="380">{isDe ? "Rechnung" : "Invoice"}</option><option value="381">{isDe ? "Gutschrift" : "Credit note"}</option></select>;
  if (key === "tax_category") return <select {...props}><option value="">{isDe ? "Kategorie wählen" : "Select category"}</option>{TAX_CATEGORY_CODES.map(code => <option key={code} value={code}>{TAX_CATEGORY_LABELS[locale][code]}</option>)}</select>;
  if (key === "logo_base64") return <input id={id} type="file" accept="image/png,image/jpeg" aria-label={getFieldLabel(path, locale)} onChange={event => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || file.size > 2 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => { if (typeof reader.result === "string") onChange(reader.result); };
    reader.readAsDataURL(file);
  }} />;
  if (key === "note" || key === "description") return <textarea {...props} rows={key === "note" ? 3 : 2} placeholder={key === "note" ? (isDe ? "Hinweis für Ihren Kunden" : "A note for your customer") : (isDe ? "Produkt- oder Leistungsbeschreibung" : "Product or service description")} />;
  if (dateFields.has(key)) return <input {...props} type="date" className={styles.dateInput} onClick={event => {
    // Open the native calendar from anywhere in the field, while keeping keyboard date entry available.
    try { event.currentTarget.showPicker(); } catch { /* The browser can still open its picker from the indicator. */ }
  }} />;
  const placeholder = ({ currency: "EUR", country_code: "DE", unit_code: "HUR", means_code: "58", electronic_address_scheme: "0088", website: "https://www.musterfirma.de", quantity: "1", unit_price: "0.00", discount_percent: "0", tax_rate: "19", prepaid_amount: "0.00" } as Record<string, string>)[key];
  return <input {...props} type="text" inputMode={decimalFields.has(key) ? "decimal" : key === "means_code" ? "numeric" : key === "email" ? "email" : key === "website" ? "url" : "text"} placeholder={placeholder} spellCheck={!decimalFields.has(key) && key !== "website"} />;
}

export interface SupportedSchemaExtras {
  logo?: boolean;
  website?: boolean;
  discount?: boolean;
}

export function InvoiceForm({ value, onChange, errors = [], extras }: {
  value: InvoiceDraft; onChange: (draft: InvoiceDraft) => void; errors?: FieldError[]; extras?: SupportedSchemaExtras;
}) {
  const locale = useLocale();
  const isDe = locale === "de";
  const formId = useId();
  const [logoError, setLogoError] = useState<string | null>(null);
  const [logoDragging, setLogoDragging] = useState(false);
  const lines = value.lines ?? [];
  const supportsLogo = Boolean(extras?.logo || value.logo_base64 !== undefined);
  const supportsWebsite = Boolean(extras?.website || value.seller?.website !== undefined);
  const supportsDiscount = Boolean(extras?.discount || lines[0]?.discount_percent !== undefined);
  const logoSrc = logoPreviewSrc(value.logo_base64);

  async function selectLogoFile(file: File) {
    setLogoError(null);
    try {
      const encoded = await readLogoFile(file, locale);
      onChange(setDraftField(value, "/logo_base64", encoded));
    } catch (cause) {
      setLogoError(cause instanceof Error ? cause.message : String(cause));
    }
  }
  const renderField = (path: string, options?: { label?: string; hint?: string; wide?: boolean; disabled?: boolean }) => {
    const rawError = errors.find(item => fieldErrorPath(item) === path)?.msg;
    const error = rawError ? translateFieldError(rawError, locale) : undefined;
    const key = path.split("/").at(-1)!;
    const label = options?.label ?? FIELD_LABELS[locale][key] ?? getFieldLabel(path, locale);
    const id = `${formId}-${path.replaceAll("/", "-")}`;
    return <Field key={path} label={label} error={error} hint={options?.hint} className={options?.wide ? styles.fullWidth : undefined}>
      {options?.disabled ? <input id={id} data-invoice-field={path} aria-label={getFieldLabel(path, locale)} value={getDraftField(value, path)} readOnly disabled placeholder={isDe ? "Nicht zutreffend" : "Not applicable"} /> : <InvoiceFieldInput id={id} path={path} value={getDraftField(value, path)} error={error} onChange={raw => onChange(setDraftField(value, path, raw))} />}
    </Field>;
  };
  const party = (kind: "seller" | "buyer") => <section className={styles.formSection}>
    <div className={styles.sectionHeader}><span className={styles.sectionNumber}>{kind === "seller" ? "02" : "03"}</span><div><h3>{kind === "seller" ? (isDe ? "Rechnungssteller" : "From") : (isDe ? "Rechnungsempfänger" : "Bill to")}</h3><p>{kind === "seller" ? (isDe ? "Ihre Unternehmensdaten" : "Your business details") : (isDe ? "Daten Ihres Kunden" : "Your customer’s details")}</p></div></div>
    <div className="field-grid">
      {renderField(`/${kind}/name`, { wide: true })}
      {renderField(`/${kind}/street`, { wide: true })}
      {renderField(`/${kind}/postal_code`)}{renderField(`/${kind}/city`)}
      {renderField(`/${kind}/region`)}{renderField(`/${kind}/country_code`, { hint: isDe ? "Zweistelliger Ländercode (z. B. DE)" : "Two-letter country code" })}
      {renderField(`/${kind}/vat_id`)}{renderField(`/${kind}/email`)}
      {kind === "seller" && supportsWebsite && renderField(`/${kind}/website`, { wide: true })}
    </div>
    <details className={styles.details}><summary>{isDe ? "Kennungen, Kontakt & elektronische Adresse" : "Identifiers, contact & electronic address"} <ChevronDown size={15} /></summary><div className="field-grid">
      {["tax_id", "registration_id", "contact_name", "phone", "electronic_address", "electronic_address_scheme"].map(key => renderField(`/${kind}/${key}`, key === "electronic_address_scheme" ? { hint: isDe ? "Schema zur elektronischen Adresse angeben; führende Nullen behalten." : "Supply a scheme with the electronic address; keep leading zeros." } : undefined))}
    </div></details>
  </section>;

  return <div className={styles.invoiceForm}>
    <section className={styles.formSection}>
      <div className={styles.sectionHeader}><span className={styles.sectionNumber}>01</span><div><h3>{isDe ? "Rechnungsdaten" : "Invoice details"}</h3><p>{isDe ? "Die wichtigsten Angaben für diese Rechnung" : "The essentials for this invoice"}</p></div></div>
      <div className="field-grid">
        {renderField("/number")}{renderField("/document_type")}{renderField("/issue_date")}{renderField("/due_date")}{renderField("/currency")}{renderField("/supply_date")}
      </div>
      {supportsLogo && (
        <div style={{ marginTop: "16px" }}>
          <Field label={FIELD_LABELS[locale].logo_base64} error={logoError ?? undefined} hint={isDe ? "PNG oder JPEG, max. 2 MB (kein SVG)" : "PNG or JPEG, max 2 MB (no SVG)"}>
            <div
              className={`${styles.logoDropzone} ${logoDragging ? styles.logoDropzoneActive : ""}`}
              onDragOver={event => { event.preventDefault(); setLogoDragging(true); }}
              onDragLeave={() => setLogoDragging(false)}
              onDrop={event => {
                event.preventDefault();
                setLogoDragging(false);
                const dropped = event.dataTransfer.files?.[0];
                if (dropped) void selectLogoFile(dropped);
              }}
            >
              {logoSrc ? (
                <div className={styles.logoPreviewRow}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={logoSrc} alt={FIELD_LABELS[locale].logo_base64} className={styles.logoThumb} />
                  <div className={styles.logoActions}>
                    <label className="button button-secondary" style={{ cursor: "pointer", minHeight: "36px", padding: "0 12px" }}>
                      <Upload size={14} /> {isDe ? "Ersetzen" : "Replace"}
                      <input type="file" className="sr-only" accept="image/png,image/jpeg" onChange={event => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (file) void selectLogoFile(file);
                      }} />
                    </label>
                    <button type="button" className="button button-ghost" style={{ minHeight: "36px", padding: "0 10px" }} onClick={() => { setLogoError(null); onChange(setDraftField(value, "/logo_base64", "")); }}>
                      <X size={14} /> {isDe ? "Entfernen" : "Remove"}
                    </button>
                  </div>
                </div>
              ) : (
                <label className={styles.logoPickLabel}>
                  <Upload size={16} />
                  <span>{isDe ? "Logo ablegen oder PNG/JPEG wählen" : "Drop logo or choose PNG/JPEG"}</span>
                  <input type="file" className="sr-only" accept="image/png,image/jpeg" onChange={event => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void selectLogoFile(file);
                  }} />
                </label>
              )}
            </div>
          </Field>
        </div>
      )}
      <details className={styles.details}><summary>{isDe ? "Referenzen & vorherige Rechnung" : "References & related invoice"} <ChevronDown size={15} /></summary><div className="field-grid">
        {["buyer_reference", "purchase_order_reference", "preceding_invoice_number", "preceding_invoice_date"].map(key => renderField(`/${key}`))}
      </div></details>
    </section>
    {party("seller")}{party("buyer")}
    <section className={styles.formSection}>
      <div className={styles.sectionHeader}><span className={styles.sectionNumber}>04</span><div><h3>{isDe ? "Positionen" : "Line items"}</h3><p>{isDe ? "Produkte, Leistungen und Umsatzsteuer" : "Products, services and applicable VAT"}</p></div><span className={styles.rowCount}>{lines.length} / 200</span></div>
      {errors.filter(error => fieldErrorPath(error) === "/lines").map((error, index) => <p role="alert" className={styles.fieldError} key={index}>{translateFieldError(error.msg, locale)}</p>)}
      {lines.map((line, index) => <div className={styles.lineCard} key={index}>
        <div className={styles.lineHeader}><span>{isDe ? "Position" : "Item"} {String(index + 1).padStart(2, "0")}</span><button className={styles.iconButton} type="button" aria-label={isDe ? `Position ${index + 1} entfernen` : `Remove line ${index + 1}`} onClick={() => { onChange({ ...value, lines: lines.filter((_, i) => i !== index) }); }}><Trash2 size={16} /></button></div>
        <div className="field-grid">
          {renderField(`/lines/${index}/description`, { wide: true })}
          {renderField(`/lines/${index}/quantity`)}{renderField(`/lines/${index}/unit_code`, { hint: isDe ? "Zum Beispiel HUR, C62 oder KGM" : "For example HUR, C62 or KGM" })}
          {renderField(`/lines/${index}/unit_price`)}{supportsDiscount && renderField(`/lines/${index}/discount_percent`)}{renderField(`/lines/${index}/tax_category`)}
          {renderField(`/lines/${index}/tax_rate`, { disabled: line.tax_category === "O" || ["Z", "E", "AE", "K", "G"].includes(line.tax_category ?? ""), hint: line.tax_category === "O" ? (isDe ? "Für diese Kategorie gibt es keinen Steuersatz." : "No VAT rate for this category.") : ["Z", "E", "AE", "K", "G"].includes(line.tax_category ?? "") ? (isDe ? "Diese Kategorie verwendet einen Nullsatz." : "This category uses a zero rate.") : undefined })}
        </div>
        <details className={styles.details}><summary>{isDe ? "Angaben zur Steuerbefreiung" : "VAT exemption details"} <ChevronDown size={15} /></summary><div className="field-grid">{renderField(`/lines/${index}/tax_exemption_reason`)}{renderField(`/lines/${index}/tax_exemption_code`)}</div></details>
      </div>)}
      <button className={`button button-secondary ${styles.addLine}`} type="button" disabled={lines.length >= 200} onClick={() => onChange({ ...value, lines: [...lines, { quantity: "1", unit_code: "C62", tax_category: "S" }] })}><Plus size={16} /> {isDe ? "Position hinzufügen" : "Add line item"}</button>
    </section>
    <section className={styles.formSection}>
      <div className={styles.sectionHeader}><span className={styles.sectionNumber}>05</span><div><h3>{isDe ? "Zahlung & Hinweise" : "Payment & notes"}</h3><p>{isDe ? "Zahlungsinformationen klar für Ihren Kunden angeben" : "Make the next step clear for your customer"}</p></div></div>
      <div className="field-grid">{renderField("/payment_terms")}{renderField("/prepaid_amount")}{renderField("/note", { wide: true })}</div>
      <details className={styles.details}><summary>{isDe ? "Bank- & Zahlungsdaten" : "Bank & payment details"} <ChevronDown size={15} /></summary><div className="field-grid">
        {["means_code", "iban", "bic", "account_name", "reference"].map(key => renderField(`/payment/${key}`, key === "means_code" ? { hint: isDe ? "Zum Beispiel 58 für SEPA-Überweisung" : "For example 58 for SEPA credit transfer" } : undefined))}
      </div>{value.payment && <button className="button button-ghost" type="button" onClick={() => onChange({ ...value, payment: null })}>{isDe ? "Zahlungsdaten löschen" : "Clear payment details"}</button>}</details>
    </section>
  </div>;
}
