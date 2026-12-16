"use client";

import { useId } from "react";
import { Plus, Trash2, ChevronDown } from "lucide-react";
import type { FieldError, InvoiceDraft, TaxCategory } from "@/lib/invoice-api";
import { Field } from "@/components/ui";
import styles from "./editor.module.css";

const labels: Record<string, string> = {
  number: "Invoice number", document_type: "Document type", issue_date: "Issue date", due_date: "Due date",
  supply_date: "Supply date", currency: "Currency", buyer_reference: "Buyer reference", purchase_order_reference: "Purchase order reference",
  preceding_invoice_number: "Previous invoice number", preceding_invoice_date: "Previous invoice date", payment_terms: "Payment terms",
  prepaid_amount: "Amount already paid", note: "Invoice note", name: "Business or full name", street: "Street address", city: "City",
  postal_code: "Postal code", region: "State / region", country_code: "Country code", vat_id: "VAT ID", tax_id: "Tax ID",
  registration_id: "Registration ID", email: "Email", electronic_address: "Electronic address", electronic_address_scheme: "Address scheme",
  contact_name: "Contact name", phone: "Phone", description: "Description", quantity: "Quantity", unit_code: "Unit",
  unit_price: "Unit price", tax_category: "VAT category", tax_rate: "VAT rate (%)", tax_exemption_reason: "Exemption reason",
  tax_exemption_code: "Exemption code", means_code: "Payment means code", iban: "IBAN", bic: "BIC", account_name: "Account holder", reference: "Payment reference",
};

export const TAX_CATEGORIES: { value: TaxCategory; label: string }[] = [
  { value: "S", label: "S · Standard rate" }, { value: "Z", label: "Z · Zero rated" },
  { value: "E", label: "E · Exempt" }, { value: "AE", label: "AE · Reverse charge" },
  { value: "K", label: "K · Intra-community supply" }, { value: "G", label: "G · Export" },
  { value: "O", label: "O · Outside VAT scope" }, { value: "L", label: "L · Canary Islands IGIC" },
  { value: "M", label: "M · Ceuta / Melilla IPSI" },
];

const decimalFields = new Set(["quantity", "unit_price", "tax_rate", "prepaid_amount"]);
const dateFields = new Set(["issue_date", "due_date", "supply_date", "preceding_invoice_date"]);

export function getFieldLabel(path: string): string {
  const parts = path.split("/").filter(Boolean);
  const label = labels[parts.at(-1) ?? ""] ?? parts.at(-1)?.replaceAll("_", " ") ?? "Invoice field";
  if (parts[0] === "lines") return `${label}, line ${Number(parts[1]) + 1}`;
  if (parts[0] === "seller" || parts[0] === "buyer") return `${parts[0] === "seller" ? "Seller" : "Buyer"}: ${label}`;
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
  const key = path.split("/").at(-1)!;
  const props = {
    id, value, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => onChange(event.target.value),
    "aria-label": getFieldLabel(path), "aria-invalid": !!error, autoFocus,
    "data-invoice-field": path,
    autoComplete: "off", maxLength: key === "note" ? 2000 : 500,
  };
  if (key === "document_type") return <select {...props}><option value="380">Invoice</option><option value="381">Credit note</option></select>;
  if (key === "tax_category") return <select {...props}><option value="">Select category</option>{TAX_CATEGORIES.map(category => <option key={category.value} value={category.value}>{category.label}</option>)}</select>;
  if (key === "note" || key === "description") return <textarea {...props} rows={key === "note" ? 3 : 2} placeholder={key === "note" ? "A note for your customer" : "Product or service description"} />;
  if (dateFields.has(key)) return <input {...props} type="date" className={styles.dateInput} onClick={event => {
    // Open the native calendar from anywhere in the field, while keeping keyboard date entry available.
    try { event.currentTarget.showPicker(); } catch { /* The browser can still open its picker from the indicator. */ }
  }} />;
  const placeholder = ({ currency: "EUR", country_code: "DE", unit_code: "HUR", means_code: "58", electronic_address_scheme: "0088", quantity: "1", unit_price: "0.00", tax_rate: "19", prepaid_amount: "0.00" } as Record<string, string>)[key];
  return <input {...props} type="text" inputMode={decimalFields.has(key) ? "decimal" : key === "means_code" ? "numeric" : key === "email" ? "email" : "text"} placeholder={placeholder} spellCheck={!decimalFields.has(key)} />;
}

export function InvoiceForm({ value, onChange, errors = [] }: {
  value: InvoiceDraft; onChange: (draft: InvoiceDraft) => void; errors?: FieldError[];
}) {
  const formId = useId();
  const lines = value.lines ?? [];
  const renderField = (path: string, options?: { label?: string; hint?: string; wide?: boolean; disabled?: boolean }) => {
    const error = errors.find(item => fieldErrorPath(item) === path)?.msg;
    const label = options?.label ?? labels[path.split("/").at(-1)!] ?? getFieldLabel(path);
    const id = `${formId}-${path.replaceAll("/", "-")}`;
    return <Field key={path} label={label} error={error} hint={options?.hint} className={options?.wide ? styles.fullWidth : undefined}>
      {options?.disabled ? <input id={id} data-invoice-field={path} aria-label={getFieldLabel(path)} value={getDraftField(value, path)} readOnly disabled placeholder="Not applicable" /> : <InvoiceFieldInput id={id} path={path} value={getDraftField(value, path)} error={error} onChange={raw => onChange(setDraftField(value, path, raw))} />}
    </Field>;
  };
  const party = (kind: "seller" | "buyer") => <section className={styles.formSection}>
    <div className={styles.sectionHeader}><span className={styles.sectionNumber}>{kind === "seller" ? "02" : "03"}</span><div><h3>{kind === "seller" ? "From" : "Bill to"}</h3><p>{kind === "seller" ? "Your business details" : "Your customer’s details"}</p></div></div>
    <div className="field-grid">
      {renderField(`/${kind}/name`, { wide: true })}
      {renderField(`/${kind}/street`, { wide: true })}
      {renderField(`/${kind}/postal_code`)}{renderField(`/${kind}/city`)}
      {renderField(`/${kind}/region`)}{renderField(`/${kind}/country_code`, { hint: "Two-letter country code" })}
      {renderField(`/${kind}/vat_id`)}{renderField(`/${kind}/email`)}
    </div>
    <details className={styles.details}><summary>Identifiers, contact & electronic address <ChevronDown size={15} /></summary><div className="field-grid">
      {["tax_id", "registration_id", "contact_name", "phone", "electronic_address", "electronic_address_scheme"].map(key => renderField(`/${kind}/${key}`, key === "electronic_address_scheme" ? { hint: "Supply a scheme with the electronic address; keep leading zeros." } : undefined))}
    </div></details>
  </section>;

  return <div className={styles.invoiceForm}>
    <section className={styles.formSection}>
      <div className={styles.sectionHeader}><span className={styles.sectionNumber}>01</span><div><h3>Invoice details</h3><p>The essentials for this invoice</p></div></div>
      <div className="field-grid">
        {renderField("/number")}{renderField("/document_type")}{renderField("/issue_date")}{renderField("/due_date")}{renderField("/currency")}{renderField("/supply_date")}
      </div>
      <details className={styles.details}><summary>References & related invoice <ChevronDown size={15} /></summary><div className="field-grid">
        {["buyer_reference", "purchase_order_reference", "preceding_invoice_number", "preceding_invoice_date"].map(key => renderField(`/${key}`))}
      </div></details>
    </section>
    {party("seller")}{party("buyer")}
    <section className={styles.formSection}>
      <div className={styles.sectionHeader}><span className={styles.sectionNumber}>04</span><div><h3>Line items</h3><p>Products, services and applicable VAT</p></div><span className={styles.rowCount}>{lines.length} / 200</span></div>
      {errors.filter(error => fieldErrorPath(error) === "/lines").map((error, index) => <p role="alert" className={styles.fieldError} key={index}>{error.msg}</p>)}
      {lines.map((line, index) => <div className={styles.lineCard} key={index}>
        <div className={styles.lineHeader}><span>Item {String(index + 1).padStart(2, "0")}</span><button className={styles.iconButton} type="button" aria-label={`Remove line ${index + 1}`} onClick={() => { onChange({ ...value, lines: lines.filter((_, i) => i !== index) }); }}><Trash2 size={16} /></button></div>
        <div className="field-grid">
          {renderField(`/lines/${index}/description`, { wide: true })}
          {renderField(`/lines/${index}/quantity`)}{renderField(`/lines/${index}/unit_code`, { hint: "For example HUR, C62 or KGM" })}
          {renderField(`/lines/${index}/unit_price`)}{renderField(`/lines/${index}/tax_category`)}
          {renderField(`/lines/${index}/tax_rate`, { disabled: line.tax_category === "O" || ["Z", "E", "AE", "K", "G"].includes(line.tax_category ?? ""), hint: line.tax_category === "O" ? "No VAT rate for this category." : ["Z", "E", "AE", "K", "G"].includes(line.tax_category ?? "") ? "This category uses a zero rate." : undefined })}
        </div>
        <details className={styles.details}><summary>VAT exemption details <ChevronDown size={15} /></summary><div className="field-grid">{renderField(`/lines/${index}/tax_exemption_reason`)}{renderField(`/lines/${index}/tax_exemption_code`)}</div></details>
      </div>)}
      <button className={`button button-secondary ${styles.addLine}`} type="button" disabled={lines.length >= 200} onClick={() => onChange({ ...value, lines: [...lines, { quantity: "1", unit_code: "C62", tax_category: "S" }] })}><Plus size={16} /> Add line item</button>
    </section>
    <section className={styles.formSection}>
      <div className={styles.sectionHeader}><span className={styles.sectionNumber}>05</span><div><h3>Payment & notes</h3><p>Make the next step clear for your customer</p></div></div>
      <div className="field-grid">{renderField("/payment_terms")}{renderField("/prepaid_amount")}{renderField("/note", { wide: true })}</div>
      <details className={styles.details}><summary>Bank & payment details <ChevronDown size={15} /></summary><div className="field-grid">
        {["means_code", "iban", "bic", "account_name", "reference"].map(key => renderField(`/payment/${key}`, key === "means_code" ? { hint: "For example 58 for SEPA credit transfer" } : undefined))}
      </div>{value.payment && <button className="button button-ghost" type="button" onClick={() => onChange({ ...value, payment: null })}>Clear payment details</button>}</details>
    </section>
  </div>;
}
