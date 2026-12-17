# Invoice frontend handoff

Build the visual PDF editor and the structured e-invoice form around one invoice draft. Keep a separate read-only view of each uploaded document. The distinction matters when a source invoice includes adjustments or attachments that the editor cannot reproduce.

| Start here | What you get |
| --- | --- |
| [API reference](API.md) | All 12 application routes, field requirements, request encoding, responses, profile selection, errors and limits |
| [Browser client](invoice-api.ts) | Dependency-free TypeScript types and fetch functions for every route, downloads, typed failures and cancellation |
| [Integration check](verify.mjs) | Run the included client against all 12 routes using only the example files |
| [OpenAPI snapshot](openapi.json) | Importable API description from the tested FastAPI service |
| [Example files](examples/) | Sample requests, unabridged responses, PDF and XML files, and a ZIP with mixed batch results |

The API version is 0.1.0. The examples use synthetic invoice data for integration testing. The deliverable covers API integration. Product navigation, layout, styling and interaction belong to the frontend team.

## Connect and verify

**Use the Alpha backend** at `https://invoice-api.185-209-222-223.sslip.io` for frontend development. Open [health](https://invoice-api.185-209-222-223.sslip.io/health) and expect `{"status":"ok"}`. Explore [Swagger UI](https://invoice-api.185-209-222-223.sslip.io/docs), [ReDoc](https://invoice-api.185-209-222-223.sslip.io/redoc) or [the live schema](https://invoice-api.185-209-222-223.sslip.io/openapi.json).

Alpha is public and has no authentication. **Use synthetic invoices for testing.** Its wildcard CORS policy allows requests from any origin, including local development servers on any port. Omit cookies and authorization headers. Leave `credentials: "include"` disabled. The browser can read `Content-Disposition` to get the suggested download filename.

**Local alternatives** are available if you have a backend checkout or access to the shared Mac. Run `docker compose up --build` in the checkout and use `http://127.0.0.1:8000` on the Docker host. On the same trusted Wi-Fi, the shared Mac currently serves `http://192.168.0.141:8000` while it is awake and running Docker. Its IP can change. The Mac allows browser origins on `http://localhost` and `http://127.0.0.1` at ports `5173` and `3000`. For other local origins, proxy `/v1` and `/health` unchanged or use Alpha.

Copy [invoice-api.ts](invoice-api.ts) into the frontend source tree and use a TypeScript configuration with the DOM library. Pass the server origin or proxy prefix once. The client supplies each route path and the browser supplies multipart boundaries. The API is stateless and takes no access token or cookies. The browser retains the source `File` objects and current draft for the active workflow. A refresh discards in-memory work. Avoid logging invoice contents, saving them to browser storage, or sending them to analytics.

```ts
import { createInvoiceApi, decodePreview, isCompletePreview } from "./invoice-api";

const api = createInvoiceApi("https://invoice-api.185-209-222-223.sslip.io");
// On the Docker host, use createInvoiceApi("http://127.0.0.1:8000").
// With a same-origin proxy, use createInvoiceApi().
const blank = await api.preview();
const updated = await api.preview({
  invoice: blank.invoice,
  edits: [{ field: "/seller/name", value: "Beispiel GmbH" }],
});
const pdfBytes = decodePreview(updated.pdf_base64);
```

### Run the examples

With the backend running, use the extracted directory as your working directory. The optional integration check uses Node with native TypeScript support and needs no npm install. It was tested with Node 26.5. Pass the API base URL as an argument to override the local default.

```sh
node verify.mjs https://invoice-api.185-209-222-223.sslip.io
# On the Docker host, use node verify.mjs without the URL.
```

The last line should report “All 12 routes verified.” This checks the API and client together. Test the configured browser origin separately because Node does not enforce browser CORS.

To try the main workflow with curl, use the following commands. Expect a preview JSON containing gross `178.50`, a valid PDF and a ZUGFeRD file whose validation result has `valid: true`. The preview request changes the quantity to three. The PDF and electronic invoice requests use the original two units, gross `119.00`.

```sh
API=https://invoice-api.185-209-222-223.sslip.io
# On the Docker host, use API=http://127.0.0.1:8000 instead.
curl -fsS "$API/health"
curl -fsS -H 'Content-Type: application/json' --data-binary @examples/preview-request.json "$API/v1/invoices/preview" -o preview.json
curl -fsS -H 'Content-Type: application/json' --data-binary @examples/invoice.json "$API/v1/invoices/pdf" -o sample.pdf
curl -fsS -H 'Content-Type: application/json' --data-binary @examples/einvoice-request.json "$API/v1/e-invoices" -o sample-hybrid.pdf
curl -fsS -F 'file=@sample-hybrid.pdf' "$API/v1/e-invoices/validate"
```

## Screens and data flow

The first column links to the six PDF24 workflow references. All API calls in the third column use this project’s backend. Use synthetic files if exploring the reference sites.

| Entry point | Frontend behavior | API sequence |
| --- | --- | --- |
| [Create an invoice](https://tools.pdf24.org/de/rechnung-erstellen) | Offer classic PDF or structured electronic output. Keep the draft when switching. | No request until the user opens an editor |
| [Visual PDF editor](https://tools.pdf24.org/de/rechnung-visuell-erstellen) | Render the invoice pages, open an editor on click or keyboard selection, add and remove rows, confirm the clean layout. | `preview` → `preview` with print mode → `createPdf` |
| [E-invoice form](https://tools.pdf24.org/de/elektronische-rechnung-erstellen) | Edit the same draft in sections, choose one of eight profiles, handle validation failures and download the result. | `preview` → `createEInvoice` |
| [Convert a PDF](https://tools.pdf24.org/de/pdf-in-e-rechnung-umwandeln) | Show the original on one side, editable data on the other, compare totals and confirm the export. | `inspectPdf` → `preview` for edited data → `convertPdf` |
| [Check and read an e-invoice](https://tools.pdf24.org/de/e-rechnung-pruefen) | Show validity, rule findings, issuer, amounts, line items, XML and PDF attachments. Support multiple files, ZIP and CSV. | `validate` and `inspect`, then `attachment`. For a batch, `validateBatch` or `validateBatchCsv` |
| [Render XML as PDF](https://tools.pdf24.org/de/e-rechnung-in-pdf-umwandeln) | Offer one PDF or a ZIP of readable PDFs with original XML and a per-file report. | `toPdf` or `toPdfBatch` |

The supplied client uses the method names in this table. Every method accepts an optional final `AbortSignal`. For a long conversion, show an indeterminate progress indicator. Calls return their result directly. There is no job ID, polling route or persistent file URL.

## Implement the paper editor

1. Start with `api.preview()`. It sends `{}` and returns a draft with one blank row. Supplying `{invoice:{}}` starts with zero rows. Render every page of the decoded PDF with a browser PDF renderer that exposes page dimensions, such as PDF.js.
2. Give each page its own relatively positioned container. Set the rendered surface and transparent button layer to the same CSS dimensions. Use each rectangle’s `page` to select its page. The server sends one-based page numbers, zero-based line indexes and top-left coordinates in PDF points. Clicking `/logo_base64` should open a PNG/JPEG file picker (max 2 MB) or dropzone; metadata fields (`/number`, `/issue_date`, `/supply_date`, `/due_date`, `/currency`) align over the value column so labels remain visible while editing.
3. For an unrotated page, position each button using the PDF page width and height at scale 1. Percentages survive resizing and device pixel ratio changes. A4 is approximately 595.28 × 841.89 points. The PDF renderer supplies the authoritative sizes.
4. Give each button a readable accessible name such as “Quantity, line 1”. Activate on click, Enter or Space. Place the input over or next to the field. Give it the draft value, supply a descriptive label, and return focus to that field after commit. Escape cancels a pending edit. Keep a form view available on small screens.
5. Maintain the latest draft in memory. Debounce ordinary text entry and flush pending changes before switching modes or exporting. Keep incomplete decimals and dates in local input state while typing. Send ISO dates and decimal strings on commit. Reapply the latest response's PDF and field list together. Discard earlier responses, even if they arrive last.
6. Pass `language: "de" | "en"` (or `Accept-Language: de` / `en`) on preview, PDF, e-invoice, conversion, and XML-to-PDF requests to switch PDF labels, date/currency formatting, and localized validation messages (`de` is the default). Pass `visible_columns` (a subset of `["discount", "tax", "unit"]`, defaulting to `["discount", "tax"]`) to implement column configuration (`Spalten konfigurieren`).
7. A zero-length `invoice_errors` array means the creation fields pass the base schema. The selected electronic profile can still require additional data. For a clean preview, send the latest completed invoice with `mode: "print"`. Expect an empty `fields` array. The clean layout omits empty editing slots, hides the logo placeholder when no logo is set, and can have fewer pages.

```ts
import type { FieldBox } from "./invoice-api";

function placeField(box: FieldBox, pageWidth: number, pageHeight: number) {
  return {
    position: "absolute",
    left: (100 * box.x / pageWidth) + "%",
    top: (100 * box.y / pageHeight) + "%",
    width: (100 * box.width / pageWidth) + "%",
    height: (100 * box.height / pageHeight) + "%",
  } as const;
}
```

Open the [editable preview PDF](examples/editable-preview.pdf) alongside its [52 field rectangles](examples/preview-response.json). The PDF displays the page. The frontend adds the click targets. Use the `field` string directly in an edit. For instance, the [recorded preview](examples/preview-response.json) places `/lines/0/quantity` on page 1 at `x=265, y=672`, with a 54 × 22 point box. After a line wraps, it may move to another page. Keep row identity in UI state and send only the supported fields. An edit targets an existing scalar. To append, remove or reorder lines, send a replacement `invoice.lines` array. Rebuild the overlay after each response.

```ts
const next = await api.preview({
  invoice: updated.invoice,
  edits: [{ field: "/lines/0/quantity", value: "3" }],
});
const withNewLine = await api.preview({
  invoice: { ...next.invoice, lines: [...next.invoice.lines, {}] },
});
if (isCompletePreview(next)) {
  const printable = await api.preview({ mode: "print", invoice: next.invoice });
  // Display printable.pdf_base64. On the user's download action:
  const download = await api.createPdf(next.invoice);
}
```

For closely spaced changes, send a complete snapshot containing every local edit. Assign a monotonically increasing revision to each snapshot. Abort the prior preview request, check the revision again when rendering completes, and ignore superseded results. This also avoids losing an earlier keystroke when the request carrying it gets cancelled.

### Form and export behavior

Use the same `invoice` object for the electronic form. Group document details, seller, buyer, lines, VAT, payment and notes. The country and currency fields use uppercase codes. Preserve leading zeros in postal codes, electronic address schemes and payment codes. Keep decimal input as strings throughout. The server rounds each line net, groups tax by category and rate, then calculates gross and amount due. Show provisional totals while there are incomplete fields.

Offer classic PDF separately from the [eight electronic profiles](API.md#output-profiles). Send a complete `Invoice` to `createPdf` and a wrapper containing `invoice` and `profile` to `createEInvoice`. Both return a download. The user can correct a failed export in the same draft. A successful electronic export produces a file for the user to deliver. The API does not transmit it to a buyer or to the Peppol network.

## Convert an existing PDF

Keep the source PDF visible during review. The draft preview shows the backend's own template. An exported hybrid from the original PDF uses that uploaded layout. Keep this distinction clear in the UI.

1. Call `inspectPdf({pdf})` or `inspectPdf({pdf, source_xml})`. The server prefers a supplied XML, then an embedded invoice XML, then local text extraction and German/English OCR. Display all warnings and require explicit confirmation before export.
2. For a text or scan result, use `pages` for source text and `evidence` for field provenance. A dotted evidence key such as `lines.0` points to a source row. Use its page and text to navigate in the original PDF. Evidence has no pixel coordinates. Missing candidates need manual entry.
3. For XML, use `view` for source values and `draft` for the editable fields. A null draft means the document type cannot be mapped reliably. Show the original view and explain the warning. Reuse original XML where the requested profile permits it, or let the user explicitly start a new draft.
4. For edited output, call `preview({invoice: draft})` and compare the original and proposed invoice number, document type, dates, parties, lines, currency and totals. Use decimal arithmetic for comparisons. Match source `due` to preview `payable`. Treat absent totals as unknown. Flag discrepancies even when the schema passes.
5. Offer one of two submission paths. Preserve an existing XML by submitting the original files without an `invoice` field. To generate a new XML, send the original PDF, the reviewed invoice and an explicit target profile. A profile or syntax change uses this second path. The server validates the result but cannot establish that the user's reviewed data matches the visible PDF.

| User wants | Client call after review |
| --- | --- |
| Ordinary PDF → hybrid with reviewed fields | `api.convertPdf({pdf, invoice, profile: "zugferd-en16931"})` |
| Embed the supplied EN 16931 CII in the existing layout | `api.convertPdf({pdf, source_xml: ciiFile, profile: "zugferd-en16931"})` |
| Existing matching CII hybrid → raw CII | `api.convertPdf({pdf, profile: "en16931-cii"})` |
| PDF + UBL → ZUGFeRD | Inspect both, check the returned draft and amounts, then submit `{pdf, invoice, profile: "zugferd-en16931"}` |
| Readable PDF carrying the original UBL | `api.toPdf(ublFile)` |

Regeneration supports the fields in the [creation schema](API.md#invoice-data). Review omitted adjustments, quantity bases, attachments and source extensions. If the source values cannot be represented faithfully, keep the original XML for viewing or matching-profile reuse. Ask the user to supply missing VAT rates, buyer references, dates or account details.

## Read, check and download

- To check one XML or hybrid, call `validate(file)`. To show its contents, also call `inspect(file)`. Handle those results independently. A readable document can fail validation. An unsupported document may have a useful validation report even if inspection failed.
- Each rule issue has a severity, code, message and optional location. Group errors first. Display the diagnostic text as plain text. A location can be an XML path. Link to a field when the mapping is clear and keep the rule list visible otherwise. Use browser print styles for the validation report.
- Display amounts in the read-only view exactly as reported. Use separately labelled totals for allowances, charges, rounding, prepayment and amount due. With a price basis other than one, display the basis with the unit price.
- For `view.attachments`, offer a download when `embedded` is true. For `view.pdf_attachments`, pass `"pdf"` as the third argument to `attachment`. Use the returned index in its own list. A URL-only reference is external and needs explicit user action. Keep arbitrary uploaded content out of inline HTML.
- For batch validation, show file name, invoice number, seller, currency, gross amount and outcome. Handle `true`, `false` and `null` separately. Correlate by returned order as file names may repeat. The CSV action resubmits the same files. A ZIP upload returns per-member results. To inspect one entry, the client must obtain that member as a File, for example by unpacking it locally or letting the user select it separately.
- For batch XML conversion, retain the ZIP download and inspect `report.json` for failures. A successful HTTP response can contain a mix of successful and failed entries. For a single XML-to-PDF operation use `toPdf`. Its PDF carries the exact XML bytes. A successful rendering is separate from a successful standards check.

### Browser downloads and failures

The included client separates HTTP failures from downloads. The response header provides a UTF-8 file name. A convenient save action is shown below. Release preview object URLs when the user replaces the document or leaves the screen.

```ts
import type { Download } from "./invoice-api";

function saveDownload(result: Download) {
  const url = URL.createObjectURL(result.blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = result.filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
```

Catch `InvoiceApiError` and read its `status` and `detail`. Display a list of field errors beside the associated controls, a service message beside the action, or a validation report when `detail.validation` exists. An intentional abort should return to editing. A network failure should retain the draft and selected files for retry. See the [error examples](API.md#failures-and-limits).

## Acceptance checks

| Test | Expected result |
| --- | --- |
| Start with an empty body object, change quantity, add a second row, remove it, resize the page | No stale hit targets. Focus and row order match the latest preview. |
| Upload a PNG/JPEG logo (≤ 2 MB), set `seller.website`, set `discount_percent: "10"`, toggle `visible_columns` | Logo renders top-left (placeholder hidden in `print` mode when unset), website appears in Seller header, line net and VAT recalculate with discount, and columns update dynamically. |
| Switch UI language between `de` and `en` (`Accept-Language` or `language`) | PDF headings (`Rechnung`/`Invoice`, `Gutschrift`/`Credit note`), labels, currency/date formats, and `invoice_errors` switch cleanly. |
| Post [preview-request.json](examples/preview-request.json) | Three units at 50.00, net 150.00, VAT 28.50, gross 178.50. The quantity field can be selected on page 1. |
| Change the category from S to E, then to O | Exemption controls become available. E uses zero and O omits the rate. The backend checks the selected profile on export. |
| Clear every payment value | Returned payment is null. Removing the optional section does not create a missing payment-code error. |
| Use [invoice.json](examples/invoice.json) for print preview and classic export | Both have the same page content. The print preview has zero hit targets. |
| Export the sample in each electronic profile | Download the expected file type and filename. Inspect or validate it to show the reported profile. |
| Upload [invoice.pdf](examples/invoice.pdf), then [zugferd.pdf](examples/zugferd.pdf) | First get text candidates and evidence. The hybrid returns XML, a source view and a draft. |
| Review [invoice-ubl.xml](examples/invoice-ubl.xml) together with the sample PDF | Compare the reported 119.00 with the draft. Generate CII from the reviewed draft or keep the original UBL in a readable PDF. |
| Check [missing-reference.xml](examples/missing-reference.xml) | HTTP 200, valid false, Peppol rule PEPPOL-EN16931-R003. A failed generation instead returns HTTP 422. |
| Inspect [attachment.xml](examples/attachment.xml), then download attachment 0 | Receive the text “Example delivery note” as a binary download. This fixture exercises the attachment reader. |
| Upload [batch-input.zip](examples/batch-input.zip) | One valid file, one unrecognized file, CSV available. Conversion produces one PDF plus the two-entry report. |
| Test a scan, an encrypted PDF, a broken ZIP, a timed-out request and an oversized file | Show warnings or actionable errors, retain the original input, and let the user correct or retry. |
