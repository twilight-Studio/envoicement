/**
 * Browser client for Invoice Backend v1. Requires the DOM types and fetch.
 * Use createInvoiceApi() behind a same-origin proxy, or pass a base URL
 * including any proxy prefix. The client appends /health or /v1/... itself.
 *
 * const api = createInvoiceApi();
 * const first = await api.preview();
 * const next = await api.preview({
 *   invoice: first.invoice,
 *   edits: [{ field: "/seller/name", value: "Example GmbH" }],
 * });
 * const bytes = decodePreview(next.pdf_base64);
 */

export type Profile =
  | "zugferd-en16931" | "zugferd-extended" | "zugferd-xrechnung"
  | "xrechnung-cii" | "xrechnung-ubl" | "peppol-ubl"
  | "en16931-cii" | "en16931-ubl";

/** Profile as detected from the XML guideline. EN 16931 CII reads as zugferd-en16931. */
export type DetectedProfile =
  | Exclude<Profile, "zugferd-xrechnung" | "en16931-cii">
  | "zugferd-basic" | "zugferd-basicwl" | "zugferd-minimum" | "unknown";

export type DocumentType = "380" | "381";
export type TaxCategory = "S" | "Z" | "E" | "AE" | "K" | "G" | "O" | "L" | "M";
export type Language = "de" | "en";
export type VisibleColumn = "discount" | "tax" | "unit";
export type IsoDate = string;  // YYYY-MM-DD, without a time zone
export type DecimalInput = string | number;  // Prefer "12.30". Responses use decimal strings.

export interface PartyDraft {
  name?: string | null;
  street?: string | null;
  city?: string | null;
  postal_code?: string | null;
  region?: string | null;
  country_code?: string | null;
  vat_id?: string | null;
  tax_id?: string | null;
  registration_id?: string | null;
  email?: string | null;
  website?: string | null;
  electronic_address?: string | null;
  electronic_address_scheme?: string | null;
  contact_name?: string | null;
  phone?: string | null;
}

/** Provide both electronic address fields together. */
export interface Party extends PartyDraft {
  name: string;
  country_code: string;
}

export interface PaymentDraft {
  means_code?: string | null;
  iban?: string | null;
  bic?: string | null;
  account_name?: string | null;
  reference?: string | null;
}

export interface Payment extends PaymentDraft {
  means_code: string;
}

export interface InvoiceLineDraft<Amount extends DecimalInput = DecimalInput> {
  description?: string | null;
  quantity?: Amount | null;
  unit_code?: string | null;
  unit_price?: Amount | null;
  discount_percent?: Amount | null;
  tax_category?: TaxCategory | null;
  tax_rate?: Amount | null;
  tax_exemption_reason?: string | null;
  tax_exemption_code?: string | null;
}

/** Category O omits the rate. S requires a positive rate. Z, E, AE, K and G require zero. */
export type InvoiceLine = InvoiceLineDraft & {
  description: string;
  quantity: DecimalInput;
  unit_code: string;
  unit_price: DecimalInput;
} & (
  | { tax_category: "O"; tax_rate?: null }
  | { tax_category: Exclude<TaxCategory, "O">; tax_rate: DecimalInput }
);

export interface InvoiceDraft<Amount extends DecimalInput = DecimalInput> {
  number?: string | null;
  issue_date?: IsoDate | null;
  due_date?: IsoDate | null;
  supply_date?: IsoDate | null;
  currency?: string | null;
  note?: string | null;
  buyer_reference?: string | null;
  purchase_order_reference?: string | null;
  preceding_invoice_number?: string | null;
  preceding_invoice_date?: IsoDate | null;
  payment_terms?: string | null;
  seller?: PartyDraft;
  buyer?: PartyDraft;
  lines?: InvoiceLineDraft<Amount>[];
  payment?: PaymentDraft | null;
  document_type?: DocumentType;
  prepaid_amount?: Amount | null;
  logo_base64?: string | null;
}

/** Final invoice input. The server also checks constraints and profile-specific rules. */
export interface Invoice extends InvoiceDraft {
  number: string;
  issue_date: IsoDate;
  currency: string;
  seller: Party;
  buyer: Party;
  lines: InvoiceLine[]; // 1–200 entries
  payment?: Payment | null;
}

export interface CreatePdfRequest extends Invoice {
  language?: Language | null;
  visible_columns?: VisibleColumn[] | null;
}

export interface CreateEInvoiceRequest {
  invoice: Invoice;
  profile?: Profile; // Defaults to zugferd-en16931
  language?: Language | null;
  visible_columns?: VisibleColumn[] | null;
}

export interface VisualEdit {
  /** Copy the field from a hit box, e.g. /lines/0/quantity. */
  field: string;
  value: string | number | boolean | null;
}

export interface PreviewRequest {
  invoice?: InvoiceDraft;
  edits?: VisualEdit[];
  /** Print mode requires a complete invoice after edits. */
  mode?: "edit" | "print";
  language?: Language | null;
  visible_columns?: VisibleColumn[] | null;
}

export interface FieldBox {
  page: number; // 1-based
  field: string;
  x: number; // PDF points from the left
  y: number; // PDF points from the top
  width: number;
  height: number;
}

export interface FieldError {
  loc: (string | number)[];
  type: string;
  msg: string;
}

export interface PreviewTotals {
  net: string;
  tax: string;
  gross: string;
  prepaid: string;
  payable: string;
  line_nets: string[];
  taxes: {
    category: TaxCategory;
    rate: string | null;
    taxable: string;
    amount: string;
    exemption_reason: string | null;
    exemption_code: string | null;
  }[];
}

export interface PreviewResponse {
  invoice: Required<InvoiceDraft<string>> & {
    seller: Required<PartyDraft>;
    buyer: Required<PartyDraft>;
    lines: Required<InvoiceLineDraft<string>>[];
    payment: Required<PaymentDraft> | null;
  };
  totals: PreviewTotals;
  fields: FieldBox[];
  pdf_base64: string;
  invoice_errors: FieldError[];
}

/** Call on the latest unmodified server response. Export still checks profile rules. */
export function isCompletePreview(result: PreviewResponse): result is PreviewResponse & { invoice: Invoice } {
  return result.invoice_errors.length === 0;
}

// Sparse XML projections retain the values reported by the issuer. Map selected
// fields into a reviewed draft before creating an invoice from a projection.
export interface SourceParty extends PartyDraft {
  trading_name?: string;
  address_line_2?: string;
  address_line_3?: string;
}

export interface SourceLine extends Omit<InvoiceLineDraft<string>, "tax_category"> {
  id?: string;
  name?: string;
  item_id?: string;
  base_quantity?: string;
  net_amount?: string;
  tax_category?: string;
}

export interface AllowanceCharge {
  kind?: "allowance" | "charge";
  amount?: string;
  base?: string;
  rate?: string;
  reason?: string;
  reason_code?: string;
  category?: string;
  tax_rate?: string;
}

export interface SourceInvoice extends Omit<InvoiceDraft<string>, "document_type" | "lines"> {
  document_type?: string;
  notes?: string[];
  billing_period_start?: string;
  billing_period_end?: string;
  accounting_reference?: string;
  seller?: SourceParty;
  buyer?: SourceParty;
  lines: SourceLine[];
  allowances_charges: AllowanceCharge[];
}

export interface SourceTotals {
  line_net?: string;
  net?: string;
  tax?: string;
  gross?: string;
  prepaid?: string;
  due?: string;
  allowance?: string;
  charge?: string;
  rounding?: string;
}

export interface SourceTax {
  category?: string;
  rate?: string;
  taxable?: string;
  tax?: string;
  reason?: string;
  reason_code?: string;
}

export interface XmlAttachment {
  index: number;
  filename?: string;
  media_type?: string;
  document_id?: string;
  description?: string;
  embedded: boolean;
  url?: string;
}

export interface PdfAttachment {
  index: number;
  filename: string;
  media_type: string;
}

export interface InvoiceView {
  syntax: "cii" | "ubl";
  document_kind?: "credit-note" | "invoice";
  profile: DetectedProfile;
  guideline_id: string | null;
  invoice: SourceInvoice;
  totals: SourceTotals;
  taxes: SourceTax[];
  attachments: XmlAttachment[];
  pdf_attachments?: PdfAttachment[];
}

export interface InspectPdfRequest {
  pdf: File;
  source_xml?: File;
}

export interface PdfTextInspection {
  source: "pdf-text-or-ocr";
  review_required: true;
  draft: InvoiceDraft<string>;
  pages: { page: number; text: string; method: "text" | "ocr" | "none" }[];
  /** Dotted keys such as seller.name, lines.0 and totals.gross. */
  evidence: Record<string, { page: number; text: string }>;
  warnings: string[];
  source_totals: Pick<SourceTotals, "net" | "tax" | "gross" | "due" | "prepaid">;
  source_line_nets: string[];
}

export interface PdfXmlInspection {
  source: "embedded-xml" | "supplied-xml";
  review_required: true;
  view: InvoiceView;
  draft: InvoiceDraft<string> | null;
  warnings: string[];
  source_totals: SourceTotals;
  source_line_nets: (string | null)[];
}

export type PdfInspection = PdfTextInspection | PdfXmlInspection;

/** Omitting both input variants requests the PDF's existing invoice XML. */
export type ConvertPdfRequest = { pdf: File; profile?: Profile; language?: Language } & (
  | { invoice: Invoice; source_xml?: never }
  | { invoice?: never; source_xml?: File }
);

export interface RuleIssue {
  severity: "error" | "warning" | "notice";
  code: string;
  message: string;
  location: string | null;
}

export interface ValidationResult {
  valid: boolean;
  issues: RuleIssue[];
  profile?: DetectedProfile;
  syntax?: "cii" | "ubl";
  guideline_id?: string | null;
  checks?: string[];
  invoice?: {
    number: string | null;
    seller: string | null;
    currency: string | null;
    gross: string | null;
  };
}

export interface ServiceError {
  code: string;
  message: string;
  validation?: ValidationResult;
}

export type ErrorDetail = FieldError[] | ServiceError | string;
export interface ErrorResponse { detail: ErrorDetail }

export interface BatchValidation {
  results: (
    | ({ file: string } & ValidationResult)
    | { file: string; valid: null; error: ServiceError }
  )[];
}

/** Shape of report.json inside the ZIP returned by toPdfBatch(). */
export type ConversionReport = (
  | { file: string; output: string }
  | { file: string; error: ServiceError }
  | { file: string; validation: ValidationResult }
)[];

export interface Download {
  blob: Blob;
  filename: string;
  mediaType: string;
}

export class InvoiceApiError extends Error {
  readonly status: number;
  readonly detail: ErrorDetail;

  constructor(status: number, detail: ErrorDetail) {
    const fallback = `Invoice API HTTP ${status}`;
    let message;
    if (typeof detail === "string") message = detail;
    else if (Array.isArray(detail)) message = detail[0]?.msg;
    else message = detail.message;
    super(message || fallback);
    this.name = "InvoiceApiError";
    this.status = status;
    this.detail = detail;
  }
}

export function decodePreview(base64: string): Uint8Array {
  return Uint8Array.from(atob(base64), character => character.charCodeAt(0));
}

function singleFile(file: File, language?: Language): FormData {
  const form = new FormData();
  form.append("file", file);
  if (language) form.append("language", language);
  return form;
}

function batchFiles(files: readonly File[], language?: Language): FormData {
  const form = new FormData();
  for (const file of files) form.append("files", file);
  if (language) form.append("language", language);
  return form;
}

function pdfForm(input: InspectPdfRequest | ConvertPdfRequest): FormData {
  const form = new FormData();
  form.append("pdf", input.pdf);
  if (input.source_xml) form.append("source_xml", input.source_xml);
  if ("invoice" in input && input.invoice) form.append("invoice", JSON.stringify(input.invoice));
  if ("profile" in input && input.profile) form.append("profile", input.profile);
  if ("language" in input && input.language) form.append("language", input.language);
  return form;
}

function filenameFrom(response: Response, fallback: string): string {
  const header = response.headers.get("Content-Disposition") ?? "";
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1];
  if (!encoded) return fallback;
  try {
    const decoded = decodeURIComponent(encoded.trim());
    const name = decoded.split(/[\\/]/).pop()?.replace(/[\u0000-\u001f\u007f]/g, "").trim();
    return name && name !== "." && name !== ".." ? name : fallback;
  } catch {
    return fallback;
  }
}

/** Abort and network errors propagate as native fetch errors. HTTP failures
 * throw InvoiceApiError. A successful validator response can have valid=false.
 */
export function createInvoiceApi(baseUrl = "", getLocale?: () => string) {
  const base = baseUrl.replace(/\/+$/, "");

  async function request(path: string, body: object | undefined, signal?: AbortSignal): Promise<Response> {
    const headers: Record<string, string> = {};
    const locale = getLocale?.();
    if (locale) headers["Accept-Language"] = locale;
    const options: RequestInit = { signal: signal ?? null, headers };
    if (body !== undefined) {
      options.method = "POST";
      if (body instanceof FormData) {
        options.body = body; // The browser supplies the multipart boundary.
      } else {
        headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
      }
    }
    const response = await fetch(base + path, options);
    if (!response.ok) {
      let detail: ErrorDetail = response.statusText;
      if (response.headers.get("Content-Type")?.includes("application/json")) {
        const error = await response.json() as Partial<ErrorResponse>;
        detail = error?.detail ?? detail;
      }
      throw new InvoiceApiError(response.status, detail);
    }
    return response;
  }

  async function json<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
    const response = await request(path, body, signal);
    return response.json() as Promise<T>;
  }

  async function download(path: string, body: object, signal?: AbortSignal): Promise<Download> {
    const response = await request(path, body, signal);
    const mediaType = response.headers.get("Content-Type")?.split(";")[0]?.trim() ?? "";
    const names: Record<string, string> = {
      "application/pdf": "invoice.pdf",
      "application/xml": "invoice.xml",
      "application/zip": "invoices.zip",
      "application/octet-stream": "attachment",
      "text/csv": "validation.csv",
    };
    const fallback = names[mediaType];
    if (!fallback) throw new Error(`Unexpected invoice download type: ${mediaType}`);
    return { blob: await response.blob(), filename: filenameFrom(response, fallback), mediaType };
  }

  return {
    health: (signal?: AbortSignal) => json<{ status: "ok" }>("/health", undefined, signal),
    preview: (input: PreviewRequest = {}, signal?: AbortSignal) =>
      json<PreviewResponse>("/v1/invoices/preview", input, signal),
    createPdf: (invoice: CreatePdfRequest, signal?: AbortSignal) =>
      download("/v1/invoices/pdf", invoice, signal),
    createEInvoice: (input: CreateEInvoiceRequest, signal?: AbortSignal) =>
      download("/v1/e-invoices", input, signal),
    inspectPdf: (input: InspectPdfRequest, signal?: AbortSignal) =>
      json<PdfInspection>("/v1/pdf-inspections", pdfForm(input), signal),
    convertPdf: (input: ConvertPdfRequest, signal?: AbortSignal) =>
      download("/v1/pdf-conversions", pdfForm(input), signal),
    inspect: (file: File, signal?: AbortSignal) =>
      json<InvoiceView>("/v1/e-invoices/inspect", singleFile(file), signal),
    attachment: (file: File, index: number, source: "xml" | "pdf" = "xml", signal?: AbortSignal) =>
      download(`/v1/e-invoices/attachments/${index}?source=${source}`, singleFile(file), signal),
    toPdf: (file: File, signal?: AbortSignal, language?: Language) =>
      download("/v1/e-invoices/to-pdf", singleFile(file, language), signal),
    toPdfBatch: (files: readonly File[], signal?: AbortSignal, language?: Language) =>
      download("/v1/e-invoices/to-pdf/batch", batchFiles(files, language), signal),
    validate: (file: File, signal?: AbortSignal) =>
      json<ValidationResult>("/v1/e-invoices/validate", singleFile(file), signal),
    validateBatch: (files: readonly File[], signal?: AbortSignal) =>
      json<BatchValidation>("/v1/e-invoices/validate/batch?output=json", batchFiles(files), signal),
    validateBatchCsv: (files: readonly File[], signal?: AbortSignal) =>
      download("/v1/e-invoices/validate/batch?output=csv", batchFiles(files), signal),
  };
}
