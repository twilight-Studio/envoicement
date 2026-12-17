"use client";

import Decimal from "decimal.js";
import { useEffect, useRef, useState } from "react";
import { formatMoney } from "@/lib/api";
import { TAX_CATEGORY_LABELS, translateFieldError, type Locale } from "@/lib/i18n";
import type { FieldError, InvoiceDraft, PreviewTotals, VisibleColumn } from "@/lib/invoice-api";
import { logoPreviewSrc, readLogoFile } from "@/lib/logo";
import { fieldErrorPath, getDraftField, getFieldLabel, setDraftField } from "./invoice-form";
import styles from "./invoice-sheet.module.css";
import { useLocale } from "./workspace-provider";

const SHEET_COPY = {
  de: {
    logoPrompt: "Bild hier ablegen oder klicken, um ein Logo zu wählen",
    logoAlt: "Firmenlogo",
    removeLogo: "Logo entfernen",
    paymentDetails: "Zahlungsdetails:",
    accountHolder: "Kontoinhaber:",
    iban: "IBAN:",
    bic: "BIC:",
    vatPrefix: "Ust.-ID:",
    recipient: "Empfänger:",
    invoiceNumber: "Rechnungs-Nr.",
    issueDate: "Rechnungsdatum:",
    supplyDate: "Leistungsdatum:",
    dueDate: "Fälligkeitsdatum:",
    currency: "Währung:",
    buyerRef: "Käuferreferenz:",
    orderRef: "Bestellnummer:",
    invoiceTitle: "Rechnung",
    creditTitle: "Gutschrift",
    colPosition: "Position",
    colQty: "Anzahl",
    colUnit: "Einheit",
    colPrice: "Preis",
    colDiscount: "Rabatt",
    colTax: "Steuer",
    colTotal: "Gesamt",
    addLine: "Zeile zufügen",
    configureColumns: "Spalten konfigurieren",
    colOptDiscount: "Rabatt",
    colOptTax: "Steuer",
    colOptUnit: "Einheit",
    removeLine: "Position entfernen",
    netAmount: "Nettobetrag:",
    taxPrefix: "Steuer",
    prepaidAmount: "Bereits bezahlt:",
    grandTotal: "Rechnungsbetrag:",
    notesHeading: "Hinweise und Anmerkungen",
    notesPlaceholder: "Hinweise oder Zahlungsbedingungen hinzufügen...",
    paymentTermsPrefix: "Zahlungsbedingungen:",
    secondaryToggleShow: "Weitere Pflichtangaben einblenden",
    secondaryToggleHide: "Weitere Angaben ausblenden",
    companyPlaceholder: "Musterfirma",
    streetPlaceholder: "Straße & Hausnr.",
    zipPlaceholder: "PLZ",
    cityPlaceholder: "Ort",
    countryPlaceholder: "DE",
    websitePlaceholder: "www.beispiel.de",
    emailPlaceholder: "kontakt@beispiel.de",
    vatPlaceholder: "DE...",
    holderPlaceholder: "Kontoinhaber",
    ibanPlaceholder: "DE00 ...",
    bicPlaceholder: "BIC",
    buyerNamePlaceholder: "Empfängername",
    datePlaceholder: "TT.MM.JJJJ",
    numberPlaceholder: "RE-001",
    itemPlaceholder: "Leistungsbeschreibung",
  },
  en: {
    logoPrompt: "Drop image here or click to choose a logo",
    logoAlt: "Company logo",
    removeLogo: "Remove logo",
    paymentDetails: "Payment details:",
    accountHolder: "Account holder:",
    iban: "IBAN:",
    bic: "BIC:",
    vatPrefix: "VAT ID:",
    recipient: "Bill to:",
    invoiceNumber: "Invoice no.",
    issueDate: "Issue date:",
    supplyDate: "Supply date:",
    dueDate: "Due date:",
    currency: "Currency:",
    buyerRef: "Buyer reference:",
    orderRef: "Order reference:",
    invoiceTitle: "Invoice",
    creditTitle: "Credit note",
    colPosition: "Item",
    colQty: "Qty",
    colUnit: "Unit",
    colPrice: "Price",
    colDiscount: "Discount",
    colTax: "Tax",
    colTotal: "Total",
    addLine: "Add line",
    configureColumns: "Configure columns",
    colOptDiscount: "Discount",
    colOptTax: "Tax",
    colOptUnit: "Unit",
    removeLine: "Remove line",
    netAmount: "Subtotal:",
    taxPrefix: "Tax",
    prepaidAmount: "Already paid:",
    grandTotal: "Total amount:",
    notesHeading: "Notes and remarks",
    notesPlaceholder: "Add notes or payment terms...",
    paymentTermsPrefix: "Payment terms:",
    secondaryToggleShow: "Show additional e-invoice fields",
    secondaryToggleHide: "Hide additional fields",
    companyPlaceholder: "Company name",
    streetPlaceholder: "Street address",
    zipPlaceholder: "Postal code",
    cityPlaceholder: "City",
    countryPlaceholder: "DE",
    websitePlaceholder: "www.example.com",
    emailPlaceholder: "billing@example.com",
    vatPlaceholder: "DE...",
    holderPlaceholder: "Account holder",
    ibanPlaceholder: "DE00 ...",
    bicPlaceholder: "BIC",
    buyerNamePlaceholder: "Recipient name",
    datePlaceholder: "DD.MM.YYYY",
    numberPlaceholder: "INV-001",
    itemPlaceholder: "Line item description",
  },
} as const;

type ComputedLine = {
  net: Decimal;
  discountPercent: Decimal;
  taxRate: Decimal;
  taxCategory: string;
};

type ComputedSummary = {
  lineNets: string[];
  net: string;
  taxes: Array<{ rate: string | null; category: string; amount: string }>;
  prepaid: string;
  payable: string;
  hasClientDiscount: boolean;
};

function parseDecimal(raw: string | number | undefined | null, fallback = "0"): Decimal {
  const cleaned = String(raw ?? "").trim().replace(",", ".");
  if (!cleaned) return new Decimal(fallback);
  try {
    return new Decimal(cleaned);
  } catch {
    return new Decimal(fallback);
  }
}

function computeSummary(draft: InvoiceDraft, totals?: PreviewTotals | null): ComputedSummary {
  const lines = draft.lines ?? [];
  let hasClientDiscount = false;
  const computedLines: ComputedLine[] = lines.map(line => {
    const qty = parseDecimal(line.quantity, "0");
    const price = parseDecimal(line.unit_price, "0");
    const rawDiscount = parseDecimal(line.discount_percent, "0");
    const clampedDiscount = rawDiscount.lt(0) ? new Decimal(0) : rawDiscount.gt(100) ? new Decimal(100) : rawDiscount;
    if (clampedDiscount.gt(0)) hasClientDiscount = true;
    const rawRate = parseDecimal(line.tax_rate, "0");
    const net = qty
      .times(price)
      .times(new Decimal(1).minus(clampedDiscount.div(100)))
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    return {
      net,
      discountPercent: clampedDiscount,
      taxRate: rawRate,
      taxCategory: line.tax_category || "S",
    };
  });

  if (!hasClientDiscount && totals && totals.line_nets.length === lines.length) {
    return {
      lineNets: totals.line_nets,
      net: totals.net,
      taxes: totals.taxes,
      prepaid: totals.prepaid,
      payable: totals.payable || totals.gross,
      hasClientDiscount: false,
    };
  }

  const netSum = computedLines.reduce((acc, item) => acc.plus(item.net), new Decimal(0)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const taxGroups = new Map<string, { rate: Decimal; category: string; taxable: Decimal }>();
  for (const item of computedLines) {
    const key = `${item.taxCategory}::${item.taxRate.toFixed()}`;
    const existing = taxGroups.get(key) ?? { rate: item.taxRate, category: item.taxCategory, taxable: new Decimal(0) };
    existing.taxable = existing.taxable.plus(item.net);
    taxGroups.set(key, existing);
  }

  const taxes: Array<{ rate: string; category: string; amount: string }> = [];
  let totalTax = new Decimal(0);
  for (const group of taxGroups.values()) {
    const taxAmount = group.taxable.times(group.rate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    totalTax = totalTax.plus(taxAmount);
    if (group.rate.gt(0) || group.category === "S") {
      taxes.push({
        rate: group.rate.toFixed(),
        category: group.category,
        amount: taxAmount.toFixed(2),
      });
    }
  }

  const prepaid = parseDecimal(draft.prepaid_amount, "0").toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const gross = netSum.plus(totalTax).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const payable = gross.minus(prepaid).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return {
    lineNets: computedLines.map(item => item.net.toFixed(2)),
    net: netSum.toFixed(2),
    taxes,
    prepaid: prepaid.toFixed(2),
    payable: payable.toFixed(2),
    hasClientDiscount,
  };
}

function formatDisplayDate(raw: string, locale: Locale): string {
  const value = raw.trim();
  if (!value) return "";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return value;
  const [, year, month, day] = match;
  return locale === "de" ? `${day}.${month}.${year}` : `${day}/${month}/${year}`;
}

function formatRateLabel(rate: string | number | null | undefined): string {
  const trimmed = String(rate ?? "").trim();
  if (!trimmed) return "0%";
  const num = Number(trimmed.replace(",", "."));
  if (!Number.isNaN(num)) {
    return `${Number.isInteger(num) ? num : trimmed}%`;
  }
  return `${trimmed}%`;
}

export function InvoiceSheet({
  draft,
  totals,
  errors,
  mode,
  selectedField,
  onSelectField,
  onChange,
  visibleColumns,
  onToggleColumn,
  canAddLine,
  onAddLine,
  onRemoveLine,
  interactiveDisabled = false,
  compact = false,
}: {
  draft: InvoiceDraft;
  totals?: PreviewTotals | null;
  errors: FieldError[];
  mode: "edit" | "print";
  selectedField: string | null;
  onSelectField: (field: string | null) => void;
  onChange: (next: InvoiceDraft) => void;
  visibleColumns: VisibleColumn[];
  onToggleColumn: (col: VisibleColumn) => void;
  canAddLine: boolean;
  onAddLine: () => void;
  onRemoveLine: (index: number) => void;
  interactiveDisabled?: boolean;
  compact?: boolean;
}) {
  const locale = useLocale();
  const copy = SHEET_COPY[locale];
  const isPrint = mode === "print";
  const currency = draft.currency || "EUR";
  const summary = computeSummary(draft, totals);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const columnsWrapRef = useRef<HTMLDivElement>(null);
  const [logoDrag, setLogoDrag] = useState(false);
  const [logoError, setLogoError] = useState<string | undefined>();
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [showExtraMeta, setShowExtraMeta] = useState(false);

  const logoSrc = logoPreviewSrc(draft.logo_base64);
  const lines = draft.lines ?? [];
  const showDiscountCol = visibleColumns.includes("discount");
  const showTaxCol = visibleColumns.includes("tax");
  const showUnitCol = visibleColumns.includes("unit");

  useEffect(() => {
    if (!columnsOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (columnsWrapRef.current && !columnsWrapRef.current.contains(event.target as Node)) {
        setColumnsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [columnsOpen]);

  const errorMap = new Map<string, string>();
  for (const item of errors) {
    const path = fieldErrorPath(item);
    if (path && !errorMap.has(path)) {
      errorMap.set(path, translateFieldError(item.msg, locale));
    }
  }

  const updateField = (path: string, value: string) => {
    onChange(setDraftField(draft, path, value));
  };

  const handleLogoPick = async (file?: File) => {
    if (!file || isPrint || interactiveDisabled) return;
    setLogoError(undefined);
    try {
      const encoded = await readLogoFile(file, locale);
      onChange(setDraftField(draft, "/logo_base64", encoded));
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : copy.logoPrompt);
    }
  };

  const renderEditable = (
    path: string,
    options?: {
      placeholder?: string;
      display?: string;
      type?: "text" | "date" | "number" | "textarea" | "select";
      selectOptions?: Array<{ value: string; label: string }>;
      multiline?: boolean;
      block?: boolean;
      prefix?: string;
      className?: string;
    }
  ) => {
    const rawValue = getDraftField(draft, path);
    const displayValue = options?.display ?? rawValue;
    const err = errorMap.get(path);
    const active = !isPrint && !interactiveDisabled && selectedField === path;

    if (active) {
      const inputType = options?.type ?? (path.endsWith("_date") ? "date" : "text");
      return (
        <span className={`${styles.inlineEditorAnchor} ${options?.block ? styles.editableBlock : ""}`}>
          <span className={styles.inlinePopover}>
            {inputType === "select" && options?.selectOptions ? (
              <select
                autoFocus
                aria-label={getFieldLabel(path, locale)}
                value={rawValue}
                onChange={event => {
                  updateField(path, event.target.value);
                  onSelectField(null);
                }}
                onBlur={() => onSelectField(null)}
                onKeyDown={event => {
                  if (event.key === "Escape") onSelectField(null);
                }}
              >
                {options.selectOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            ) : inputType === "textarea" ? (
              <textarea
                autoFocus
                rows={3}
                aria-label={getFieldLabel(path, locale)}
                value={rawValue}
                placeholder={options?.placeholder}
                onChange={event => updateField(path, event.target.value)}
                onBlur={() => onSelectField(null)}
                onKeyDown={event => {
                  if (event.key === "Escape") onSelectField(null);
                }}
              />
            ) : (
              <input
                autoFocus
                type={inputType === "number" ? "text" : inputType}
                inputMode={inputType === "number" ? "decimal" : undefined}
                aria-label={getFieldLabel(path, locale)}
                value={rawValue}
                placeholder={options?.placeholder}
                onChange={event => updateField(path, event.target.value)}
                onBlur={() => onSelectField(null)}
                onKeyDown={event => {
                  if (event.key === "Enter" || event.key === "Escape") {
                    onSelectField(null);
                  }
                }}
              />
            )}
          </span>
          {err && <span className={styles.inlineErrorTip}>{err}</span>}
        </span>
      );
    }

    if (isPrint || interactiveDisabled) {
      if (!displayValue) return null;
      return (
        <span className={`${styles.printStatic} ${options?.className ?? ""}`}>
          {options?.prefix ? `${options.prefix} ` : ""}{displayValue}
        </span>
      );
    }

    const placeholder = options?.placeholder ?? "—";
    return (
      <button
        type="button"
        title={err || getFieldLabel(path, locale)}
        className={`${styles.editable} ${options?.block ? styles.editableBlock : ""} ${err ? styles.editableError : ""} ${options?.className ?? ""}`}
        onClick={() => onSelectField(path)}
      >
        {options?.prefix && displayValue ? <span>{options.prefix}&nbsp;</span> : null}
        {displayValue ? (
          <span>{displayValue}</span>
        ) : (
          <span className={styles.placeholderText}>
            {options?.prefix ? `${options.prefix} ${placeholder}` : placeholder}
          </span>
        )}
      </button>
    );
  };

  const sellerZipCity = [draft.seller?.postal_code, draft.seller?.city].filter(Boolean).join(" ");
  const buyerZipCity = [draft.buyer?.postal_code, draft.buyer?.city].filter(Boolean).join(" ");
  const hasSecondaryValues = Boolean(
    draft.buyer_reference ||
      draft.purchase_order_reference ||
      draft.preceding_invoice_number ||
      draft.preceding_invoice_date ||
      draft.seller?.electronic_address ||
      draft.buyer?.electronic_address ||
      draft.seller?.tax_id ||
      draft.buyer?.vat_id ||
      draft.payment?.means_code ||
      draft.payment?.reference
  );

  return (
    <div className={styles.sheetWrap} onClick={event => {
      if (event.target === event.currentTarget) onSelectField(null);
    }}>
      <article className={`${styles.sheetPaper} ${compact ? styles.sheetCompact : ""}`}>
        {/* Section 1: Own Address + Logo (Left) and Bank Details (Right) */}
        <section className={styles.headerGrid}>
          <div className={styles.sellerCluster}>
            {(!isPrint || logoSrc) && (
              <div>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg"
                  hidden
                  onChange={event => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    void handleLogoPick(file);
                  }}
                />
                <div
                  role={isPrint || interactiveDisabled ? undefined : "button"}
                  tabIndex={isPrint || interactiveDisabled ? -1 : 0}
                  aria-label={copy.logoPrompt}
                  className={`${styles.logoBox} ${logoSrc ? styles.logoBoxFilled : ""} ${logoDrag ? styles.logoBoxDrag : ""} ${isPrint && !logoSrc ? styles.logoBoxPrintEmpty : ""}`}
                  onClick={() => {
                    if (!isPrint && !interactiveDisabled) logoInputRef.current?.click();
                  }}
                  onKeyDown={event => {
                    if (!isPrint && !interactiveDisabled && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      logoInputRef.current?.click();
                    }
                  }}
                  onDragOver={event => {
                    if (isPrint || interactiveDisabled) return;
                    event.preventDefault();
                    setLogoDrag(true);
                  }}
                  onDragLeave={() => setLogoDrag(false)}
                  onDrop={event => {
                    event.preventDefault();
                    setLogoDrag(false);
                    void handleLogoPick(event.dataTransfer.files?.[0]);
                  }}
                >
                  {logoSrc ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={logoSrc} alt={copy.logoAlt} className={styles.logoImg} />
                      {!isPrint && !interactiveDisabled && (
                        <span className={styles.logoActions}>
                          <button
                            type="button"
                            className={styles.logoRemoveBtn}
                            title={copy.removeLogo}
                            aria-label={copy.removeLogo}
                            onClick={event => {
                              event.stopPropagation();
                              onChange(setDraftField(draft, "/logo_base64", ""));
                            }}
                          >
                            ×
                          </button>
                        </span>
                      )}
                    </>
                  ) : (
                    <span>{copy.logoPrompt}</span>
                  )}
                </div>
                {logoError && <p className={styles.logoError}>{logoError}</p>}
              </div>
            )}

            <div className={styles.sellerInfo}>
              <div className={styles.sellerTitleRow}>
                {renderEditable("/seller/name", { placeholder: copy.companyPlaceholder, block: true })}
              </div>
              <div>
                {isPrint ? (
                  [draft.seller?.street, sellerZipCity, draft.seller?.country_code].filter(Boolean).join(", ")
                ) : (
                  <span style={{ display: "inline-flex", flexWrap: "wrap", gap: "0 4px" }}>
                    {renderEditable("/seller/street", { placeholder: copy.streetPlaceholder })}
                    <span>,</span>
                    {renderEditable("/seller/postal_code", { placeholder: copy.zipPlaceholder })}
                    {renderEditable("/seller/city", { placeholder: copy.cityPlaceholder })}
                    {renderEditable("/seller/country_code", { placeholder: copy.countryPlaceholder })}
                  </span>
                )}
              </div>
              {(draft.seller?.website || !isPrint) && (
                <div>{renderEditable("/seller/website", { placeholder: copy.websitePlaceholder })}</div>
              )}
              {(draft.seller?.email || !isPrint) && (
                <div>{renderEditable("/seller/email", { placeholder: copy.emailPlaceholder })}</div>
              )}
              {(draft.seller?.vat_id || !isPrint) && (
                <div>
                  {renderEditable("/seller/vat_id", {
                    prefix: copy.vatPrefix,
                    placeholder: copy.vatPlaceholder,
                  })}
                </div>
              )}
            </div>
          </div>

          <div className={styles.paymentBlock}>
            <div className={styles.paymentHeading}>{copy.paymentDetails}</div>
            {(draft.payment?.account_name || !isPrint) && (
              <div>
                {renderEditable("/payment/account_name", {
                  prefix: copy.accountHolder,
                  placeholder: copy.holderPlaceholder,
                })}
              </div>
            )}
            {(draft.payment?.iban || !isPrint) && (
              <div>
                {renderEditable("/payment/iban", {
                  prefix: copy.iban,
                  placeholder: copy.ibanPlaceholder,
                })}
              </div>
            )}
            {(draft.payment?.bic || !isPrint) && (
              <div>
                {renderEditable("/payment/bic", {
                  prefix: copy.bic,
                  placeholder: copy.bicPlaceholder,
                })}
              </div>
            )}
          </div>
        </section>

        {/* Section 2: Receiver Address (Left) + Invoice Details (Right) */}
        <section className={styles.metaGrid}>
          <div className={styles.buyerBlock}>
            <div className={styles.blockHeading}>{copy.recipient}</div>
            <div>{renderEditable("/buyer/name", { placeholder: copy.buyerNamePlaceholder })}</div>
            <div>{renderEditable("/buyer/street", { placeholder: copy.streetPlaceholder })}</div>
            <div>
              {isPrint ? (
                [buyerZipCity, draft.buyer?.country_code].filter(Boolean).join(", ")
              ) : (
                <span style={{ display: "inline-flex", flexWrap: "wrap", gap: "0 4px" }}>
                  {renderEditable("/buyer/postal_code", { placeholder: copy.zipPlaceholder })}
                  {renderEditable("/buyer/city", { placeholder: copy.cityPlaceholder })}
                  {draft.buyer?.country_code || !isPrint ? <span>,</span> : null}
                  {renderEditable("/buyer/country_code", { placeholder: copy.countryPlaceholder })}
                </span>
              )}
            </div>
          </div>

          <div className={styles.metaRows}>
            <div className={styles.metaRow}>
              <span className={styles.metaLabel}>{copy.invoiceNumber}</span>
              <span className={styles.metaValue}>
                {renderEditable("/number", { placeholder: copy.numberPlaceholder })}
              </span>
            </div>
            <div className={styles.metaRow}>
              <span className={styles.metaLabel}>{copy.issueDate}</span>
              <span className={styles.metaValue}>
                {renderEditable("/issue_date", {
                  type: "date",
                  display: formatDisplayDate(draft.issue_date ?? "", locale),
                  placeholder: copy.datePlaceholder,
                })}
              </span>
            </div>
            {(draft.supply_date || !isPrint) && (
              <div className={styles.metaRow}>
                <span className={styles.metaLabel}>{copy.supplyDate}</span>
                <span className={styles.metaValue}>
                  {renderEditable("/supply_date", {
                    type: "date",
                    display: formatDisplayDate(draft.supply_date ?? "", locale),
                    placeholder: copy.datePlaceholder,
                  })}
                </span>
              </div>
            )}
            {(draft.due_date || !isPrint) && (
              <div className={styles.metaRow}>
                <span className={styles.metaLabel}>{copy.dueDate}</span>
                <span className={styles.metaValue}>
                  {renderEditable("/due_date", {
                    type: "date",
                    display: formatDisplayDate(draft.due_date ?? "", locale),
                    placeholder: copy.datePlaceholder,
                  })}
                </span>
              </div>
            )}
            {(!isPrint || (draft.currency && draft.currency !== "EUR")) && (
              <div className={styles.metaRow}>
                <span className={styles.metaLabel}>{copy.currency}</span>
                <span className={styles.metaValue}>
                  {renderEditable("/currency", { placeholder: "EUR" })}
                </span>
              </div>
            )}
          </div>
        </section>

        {/* Secondary EN 16931 references when populated or toggled in edit mode */}
        {(hasSecondaryValues || (!isPrint && showExtraMeta)) && (
          <div className={styles.extraMetaBar}>
            {(draft.buyer_reference || (!isPrint && showExtraMeta)) && (
              <span className={styles.extraChip}>
                <span>{copy.buyerRef}</span>
                {renderEditable("/buyer_reference")}
              </span>
            )}
            {(draft.purchase_order_reference || (!isPrint && showExtraMeta)) && (
              <span className={styles.extraChip}>
                <span>{copy.orderRef}</span>
                {renderEditable("/purchase_order_reference")}
              </span>
            )}
            {(draft.seller?.electronic_address || (!isPrint && showExtraMeta)) && (
              <span className={styles.extraChip}>
                <span>{getFieldLabel("/seller/electronic_address", locale)}:</span>
                {renderEditable("/seller/electronic_address")}
              </span>
            )}
            {(draft.buyer?.electronic_address || (!isPrint && showExtraMeta)) && (
              <span className={styles.extraChip}>
                <span>{getFieldLabel("/buyer/electronic_address", locale)}:</span>
                {renderEditable("/buyer/electronic_address")}
              </span>
            )}
            {(draft.payment?.means_code || (!isPrint && showExtraMeta)) && (
              <span className={styles.extraChip}>
                <span>{getFieldLabel("/payment/means_code", locale)}:</span>
                {renderEditable("/payment/means_code", { placeholder: "58" })}
              </span>
            )}
          </div>
        )}

        {/* Section 3: Title, Line Items Table, Inline Actions & Totals */}
        <section className={styles.positionsSection}>
          <div className={styles.docTitleRow}>
            <h2 className={styles.docTitle}>
              {renderEditable("/document_type", {
                type: "select",
                display: draft.document_type === "381" ? copy.creditTitle : copy.invoiceTitle,
                selectOptions: [
                  { value: "380", label: copy.invoiceTitle },
                  { value: "381", label: copy.creditTitle },
                ],
              })}
            </h2>
            {!isPrint && !interactiveDisabled && (
              <button
                type="button"
                className={styles.tableLinkBtn}
                onClick={() => setShowExtraMeta(prev => !prev)}
              >
                {showExtraMeta ? copy.secondaryToggleHide : copy.secondaryToggleShow}
              </button>
            )}
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.itemsTable}>
              <thead>
                <tr>
                  <th className={styles.idxCol}>#</th>
                  <th>{copy.colPosition}</th>
                  <th className={styles.numCol}>{copy.colQty}</th>
                  {showUnitCol && <th className={styles.numCol}>{copy.colUnit}</th>}
                  <th className={styles.numCol}>{copy.colPrice}</th>
                  {showDiscountCol && <th className={styles.numCol}>{copy.colDiscount}</th>}
                  {showTaxCol && <th className={styles.numCol}>{copy.colTax}</th>}
                  <th className={styles.numCol}>{copy.colTotal}</th>
                  {!isPrint && !interactiveDisabled && lines.length > 1 && <th className={styles.lineActionCell} aria-label={copy.removeLine} />}
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => {
                  const lineNet = summary.lineNets[index] ?? "0.00";
                  const unitPriceNum = parseDecimal(line.unit_price, "0");
                  const formattedPrice = line.unit_price
                    ? formatMoney(unitPriceNum.toFixed(2), currency, locale)
                    : "";
                  const formattedDiscount = `${parseDecimal(line.discount_percent, "0").toFixed()}%`;
                  const formattedTax = line.tax_rate
                    ? formatRateLabel(line.tax_rate)
                    : line.tax_category && line.tax_category !== "S"
                      ? TAX_CATEGORY_LABELS[locale][line.tax_category] ?? line.tax_category
                      : "0%";

                  return (
                    <tr key={index}>
                      <td className={styles.idxCol}>{index + 1}</td>
                      <td>
                        {renderEditable(`/lines/${index}/description`, {
                          placeholder: copy.itemPlaceholder,
                        })}
                      </td>
                      <td className={styles.numCol}>
                        {renderEditable(`/lines/${index}/quantity`, {
                          type: "number",
                          placeholder: "1",
                        })}
                      </td>
                      {showUnitCol && (
                        <td className={styles.numCol}>
                          {renderEditable(`/lines/${index}/unit_code`, {
                            placeholder: "C62",
                          })}
                        </td>
                      )}
                      <td className={styles.numCol}>
                        {renderEditable(`/lines/${index}/unit_price`, {
                          type: "number",
                          display: formattedPrice,
                          placeholder: formatMoney("0", currency, locale),
                        })}
                      </td>
                      {showDiscountCol && (
                        <td className={styles.numCol}>
                          {renderEditable(`/lines/${index}/discount_percent`, {
                            type: "number",
                            display: formattedDiscount,
                            placeholder: "0%",
                          })}
                        </td>
                      )}
                      {showTaxCol && (
                        <td className={styles.numCol}>
                          {renderEditable(`/lines/${index}/tax_rate`, {
                            type: "number",
                            display: formattedTax,
                            placeholder: "19%",
                          })}
                        </td>
                      )}
                      <td className={styles.numCol}>{formatMoney(lineNet, currency, locale)}</td>
                      {!isPrint && !interactiveDisabled && lines.length > 1 && (
                        <td className={styles.lineActionCell}>
                          <button
                            type="button"
                            className={styles.removeLineBtn}
                            title={copy.removeLine}
                            aria-label={`${copy.removeLine} ${index + 1}`}
                            onClick={() => onRemoveLine(index)}
                          >
                            ×
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!isPrint && !interactiveDisabled && (
            <div className={styles.tableLinksRow}>
              <button
                type="button"
                className={styles.tableLinkBtn}
                disabled={!canAddLine}
                onClick={onAddLine}
              >
                {copy.addLine}
              </button>

              <div className={styles.columnsPopoverWrap} ref={columnsWrapRef}>
                <button
                  type="button"
                  className={styles.tableLinkBtn}
                  onClick={() => setColumnsOpen(prev => !prev)}
                >
                  {copy.configureColumns}
                </button>
                {columnsOpen && (
                  <div className={styles.columnsPopover} role="dialog" aria-label={copy.configureColumns}>
                    <label className={styles.columnsOption}>
                      <input
                        type="checkbox"
                        checked={showDiscountCol}
                        onChange={() => onToggleColumn("discount")}
                      />
                      <span>{copy.colOptDiscount}</span>
                    </label>
                    <label className={styles.columnsOption}>
                      <input
                        type="checkbox"
                        checked={showTaxCol}
                        onChange={() => onToggleColumn("tax")}
                      />
                      <span>{copy.colOptTax}</span>
                    </label>
                    <label className={styles.columnsOption}>
                      <input
                        type="checkbox"
                        checked={showUnitCol}
                        onChange={() => onToggleColumn("unit")}
                      />
                      <span>{copy.colOptUnit}</span>
                    </label>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className={styles.totalsBox}>
            <div className={styles.totalRow}>
              <span>{copy.netAmount}</span>
              <span>{formatMoney(summary.net, currency, locale)}</span>
            </div>
            {summary.taxes.length > 0 ? (
              summary.taxes.map((tax, idx) => (
                <div className={styles.totalRow} key={`${tax.category}-${tax.rate}-${idx}`}>
                  <span>{copy.taxPrefix} {formatRateLabel(tax.rate)}:</span>
                  <span>{formatMoney(tax.amount, currency, locale)}</span>
                </div>
              ))
            ) : (
              <div className={styles.totalRow}>
                <span>{copy.taxPrefix} 0%:</span>
                <span>{formatMoney("0", currency, locale)}</span>
              </div>
            )}
            {(parseDecimal(summary.prepaid).gt(0) || (!isPrint && showExtraMeta)) && (
              <div className={styles.totalRow}>
                <span>{copy.prepaidAmount}</span>
                <span>
                  {isPrint
                    ? formatMoney(summary.prepaid, currency, locale)
                    : renderEditable("/prepaid_amount", {
                        type: "number",
                        display: formatMoney(summary.prepaid, currency, locale),
                        placeholder: formatMoney("0", currency, locale),
                      })}
                </span>
              </div>
            )}
            <div className={`${styles.totalRow} ${styles.totalGrandRow}`}>
              <span>{copy.grandTotal}</span>
              <span>{formatMoney(summary.payable, currency, locale)}</span>
            </div>
          </div>
        </section>

        {/* Section 4: Custom Messages */}
        {(draft.note || draft.payment_terms || !isPrint) && (
          <section className={styles.notesSection}>
            <h3 className={styles.notesHeading}>{copy.notesHeading}</h3>
            <div className={styles.notesText}>
              {renderEditable("/note", {
                type: "textarea",
                block: true,
                placeholder: copy.notesPlaceholder,
              })}
            </div>
            {(draft.payment_terms || !isPrint) && (
              <div className={styles.notesText}>
                {renderEditable("/payment_terms", {
                  prefix: copy.paymentTermsPrefix,
                  placeholder: getFieldLabel("/payment_terms", locale),
                })}
              </div>
            )}
          </section>
        )}
      </article>
    </div>
  );
}
