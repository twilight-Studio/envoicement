import type { PDFPageProxy } from "pdfjs-dist";

const PDF_LABELS_DE_TO_EN: Record<string, string> = {
  Rechnung: "Invoice",
  Gutschrift: "Credit note",
  Rechnungsnummer: "Invoice number",
  "Rechnungs-Nr.": "Invoice No.",
  "Rechnungs-Nr.:": "Invoice No.:",
  Rechnungsdatum: "Issue date",
  "Rechnungsdatum:": "Issue date:",
  "Fällig am": "Due date",
  "Fälligkeitsdatum": "Due date",
  "Fälligkeitsdatum:": "Due date:",
  Leistungsdatum: "Supply date",
  "Leistungsdatum:": "Supply date:",
  "Währung": "Currency",
  "Käuferreferenz": "Buyer reference",
  Bestellnummer: "Purchase order",
  Vorherige: "Previous",
  "Vorherige Rechnungsnummer": "Previous invoice number",
  "Datum der vorherigen Rechnung": "Previous invoice date",
  Abrechnungszeitraum: "Billing period",
  "Abrechnungszeitraum von": "Billing period from",
  "Abrechnungszeitraum bis": "Billing period to",
  Kontierungsreferenz: "Accounting reference",
  Rechnungssteller: "Seller",
  "Rechnungsempfänger": "Buyer",
  "Empfänger:": "Bill to:",
  "Straße": "Street",
  Postleitzahl: "Postal code",
  Ort: "City",
  Land: "Country",
  "USt-IdNr.": "VAT ID",
  "USt.-ID:": "VAT ID:",
  "Ust.-ID:": "VAT ID:",
  "USt.-ID": "VAT ID",
  "Ust.-ID": "VAT ID",
  Steuernummer: "Tax ID",
  Registernummer: "Registration ID",
  Kontakt: "Contact",
  "E-Mail": "Email",
  Webseite: "Website",
  Telefon: "Phone",
  "Elektronische Adresse": "Electronic address",
  Adressschema: "Address scheme",
  Positionen: "Line items",
  Position: "Item",
  Beschreibung: "Description",
  Menge: "Qty",
  Anzahl: "Qty",
  Einheit: "Unit",
  Einzelpreis: "Unit price",
  Preis: "Price",
  Rabatt: "Discount",
  Steuer: "Tax",
  "USt. %": "VAT %",
  Netto: "Net",
  Gesamt: "Total",
  "USt.-Kategorie": "VAT category",
  Befreiungsgrund: "Exemption reason",
  Befreiungscode: "Exemption code",
  "Summe der Positionen": "Line subtotal",
  "Abschläge": "Allowances",
  "Zuschläge": "Charges",
  Nettobetrag: "Net amount",
  "Nettobetrag:": "Net amount:",
  Umsatzsteuer: "VAT",
  Gesamtbetrag: "Gross amount",
  Rechnungsbetrag: "Total amount",
  "Rechnungsbetrag:": "Total amount:",
  Zahlbetrag: "Amount due",
  "Steuerübersicht": "Tax breakdown",
  Kategorie: "Category",
  Bemessungsgrundlage: "Taxable amount",
  Steuerbetrag: "Tax amount",
  Rundung: "Rounding",
  Zahlung: "Payment",
  "Zahlungsdetails:": "Payment details:",
  "Zahlungsart (Code)": "Payment means (code)",
  Zahlungsart: "Payment means",
  Kontoinhaber: "Account holder",
  "Kontoinhaber:": "Account holder:",
  Verwendungszweck: "Payment reference",
  Zahlungsbedingungen: "Payment terms",
  "Bereits bezahlt": "Already paid",
  Anmerkungen: "Notes",
  "Hinweise und Anmerkungen": "Notes and remarks",
  Hinweis: "Note",
  "Bild hier ablegen oder klicken, um ein Logo zu wählen": "Drop image here or click to choose a logo",
};

const RIGHT_ALIGNED_LABELS = new Set(["Menge", "Anzahl", "Einheit", "Einzelpreis", "Preis", "Rabatt", "Steuer", "USt. %", "Netto", "Gesamt"]);
const REGULAR_WEIGHT_LABELS = new Set(["Nettobetrag", "Nettobetrag:", "Umsatzsteuer"]);

function translateLabelText(raw: string): { text: string; rightAlign: boolean; regular: boolean } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const pageMatch = trimmed.match(/^Seite\s+(\d+)$/);
  if (pageMatch) {
    return { text: `Page ${pageMatch[1]}`, rightAlign: true, regular: true };
  }
  const taxRateMatch = trimmed.match(/^Steuer\s+(\d+(?:[.,]\d+)?\s*%):?$/);
  if (taxRateMatch) {
    const colon = trimmed.endsWith(":") ? ":" : "";
    return { text: `VAT ${taxRateMatch[1]}${colon}`, rightAlign: false, regular: true };
  }
  const translated = PDF_LABELS_DE_TO_EN[trimmed];
  if (!translated) return null;
  return {
    text: translated,
    rightAlign: RIGHT_ALIGNED_LABELS.has(trimmed),
    regular: REGULAR_WEIGHT_LABELS.has(trimmed),
  };
}

function sampleBoxColors(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): { bg: string; fg: string } {
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  const sx = Math.max(0, Math.floor(x));
  const sy = Math.max(0, Math.floor(y));
  const sw = Math.min(cw - sx, Math.max(1, Math.ceil(w)));
  const sh = Math.min(ch - sy, Math.max(1, Math.ceil(h)));
  if (sw <= 0 || sh <= 0) return { bg: "rgb(255,255,255)", fg: "rgb(38,79,84)" };

  const data = ctx.getImageData(sx, sy, sw, sh).data;
  let maxLum = -1;
  let minLum = 999;
  let bg = [255, 255, 255];
  let fg = [38, 79, 84];

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lum > maxLum) {
      maxLum = lum;
      bg = [r, g, b];
    }
    if (lum < minLum) {
      minLum = lum;
      fg = [r, g, b];
    }
  }
  return {
    bg: `rgb(${bg[0]}, ${bg[1]}, ${bg[2]})`,
    fg: `rgb(${fg[0]}, ${fg[1]}, ${fg[2]})`,
  };
}

export async function translatePdfCanvasToEnglish(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  scale: number
): Promise<void> {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const viewport = page.getViewport({ scale });
  const textContent = await page.getTextContent();

  for (const item of textContent.items) {
    if (!("str" in item) || !item.str.trim()) continue;
    const mapped = translateLabelText(item.str);
    if (!mapped) continue;

    const [a, b, , , tx, ty] = item.transform;
    const [cx, cy] = viewport.convertToViewportPoint(tx, ty);
    const fontPts = item.height || Math.hypot(a, b);
    const fontPx = fontPts * scale;
    const widthPx = item.width * scale;
    if (fontPx <= 0 || widthPx <= 0) continue;

    const style = textContent.styles[item.fontName];
    const ascentPx = fontPx * (style?.ascent ?? 0.88);
    const isTitle = item.str.trim() === "Rechnung" || item.str.trim() === "Gutschrift";
    const descentPx = fontPx * (isTitle ? 0.2 : Math.abs(style?.descent ?? 0.24));

    const boxX = cx - 1;
    const boxY = cy - ascentPx - 1;
    const boxW = widthPx + 3;
    const boxH = ascentPx + descentPx + 1;

    const { bg, fg } = sampleBoxColors(ctx, boxX, boxY, boxW, boxH);

    ctx.save();
    ctx.fillStyle = bg;
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const weight = mapped.regular ? "400" : "700";
    ctx.font = `${weight} ${fontPx}px "DejaVu Sans", system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = fg;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = mapped.rightAlign ? "right" : "left";

    const drawX = mapped.rightAlign ? cx + widthPx : cx;
    ctx.fillText(mapped.text, drawX, cy);
    ctx.restore();
  }
}
