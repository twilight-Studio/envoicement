# Invoice API reference

Run the examples in this directory with `API=https://invoice-api.185-209-222-223.sslip.io` set in your shell. Check [health](https://invoice-api.185-209-222-223.sslip.io/health) and [Swagger UI](https://invoice-api.185-209-222-223.sslip.io/docs) first. Alpha is public and requires no authentication. Its wildcard CORS policy supports credential-free requests from any browser origin. Use synthetic test data and omit cookies and authorization headers.

For local testing, substitute `API=http://127.0.0.1:8000` on the Docker host or `API=http://192.168.0.141:8000` on the shared Mac’s trusted Wi-Fi if that address is still current. See [the integration guide](README.md) for connection settings and screen flows, [the TypeScript client](invoice-api.ts) for browser method signatures and [OpenAPI](openapi.json) for a machine-readable snapshot.

## Route map

| Method and path | Body | HTTP 200 |
| --- | --- | --- |
| `GET /health` | None | JSON status |
| `POST /v1/invoices/preview` | JSON PreviewRequest | JSON draft, totals, PDF, fields and errors |
| `POST /v1/invoices/pdf` | JSON CreatePdf (Invoice + optional `language`, `visible_columns`) | PDF |
| `POST /v1/e-invoices` | JSON CreateEInvoiceRequest | PDF or XML |
| `POST /v1/pdf-inspections` | Form with `pdf` and optional `source_xml` | JSON review candidates and evidence or XML view |
| `POST /v1/pdf-conversions` | Form with `pdf`, optional `profile`, optional `language`, either `invoice` or `source_xml` or existing embedded XML | PDF or XML |
| `POST /v1/e-invoices/inspect` | Form with `file` | JSON read-only source view |
| `POST /v1/e-invoices/attachments/{index}` | Form with `file`. Query `source` | Binary file |
| `POST /v1/e-invoices/to-pdf` | Form with XML `file` and optional `language` | PDF/A-3 |
| `POST /v1/e-invoices/to-pdf/batch` | Form with repeated `files` or ZIP and optional `language` | ZIP of PDFs and report |
| `POST /v1/e-invoices/validate` | Form with `file` | JSON validity and rule issues |
| `POST /v1/e-invoices/validate/batch` | Form with repeated `files` or ZIP. Query `output` | JSON results or CSV |

**Transport.** JSON requests use `Content-Type: application/json`. Form requests use `multipart/form-data`. Append each file as a browser File. Use the exact part name in the table. Send optional strings as text parts. Omit unused parts entirely. Let fetch create the multipart boundary. Binary endpoints return the file bytes directly with `Content-Disposition: attachment; filename*=UTF-8''...`. UTF-8 percent-decode the filename, strip path components and use the actual media type. Inspect HTTP status before consuming the body. All `/v1` responses request `Cache-Control: no-store`.

**Language (`de` / `en`).** PDF labels, dates, currency formatting, PDF `/Title` metadata, and validation messages support German (`de`, default) and English (`en`). Pass an explicit `language` (`"de"` or `"en"`) in the JSON body or multipart form, or send `Accept-Language: de` / `Accept-Language: en`. Explicit `language` overrides `Accept-Language`; omitted or unsupported values default to `"de"`.

**Service pages.** FastAPI serves `GET /openapi.json` as JSON and `GET /docs`, `GET /redoc` as HTML. `GET /docs/oauth2-redirect` is a built-in Swagger helper. These pages need no inputs. All application calls in the route map are synchronous HTTP request/response operations. The server retains no invoice ID for later retrieval.

## Invoice data

`InvoiceDraft` and `Invoice` use the same field names. A draft can omit values while the user types. Supplied codes, dates, lengths, numbers and array limits are validated even in edit mode. Unknown JSON fields are rejected. Submit the complete current draft on each call, or include edits relative to the submitted draft. Text fields are trimmed. Plain text defaults to a 500-character maximum. Required text must contain at least one non-whitespace character. Use actual calendar dates formatted `YYYY-MM-DD` without a time.

### Invoice and InvoiceDraft

The requirement column applies when printing or exporting. Optional scalar fields accept null unless a default or different rule is shown.

| Field | Type and requirement | Purpose |
| --- | --- | --- |
| `number` | Required text | Issuer's invoice number |
| `issue_date` | Required date | Date issued |
| `currency` | Required, three uppercase letters | Invoice currency, for example `EUR` |
| `seller`, `buyer` | Both required Party objects | Drafts default to empty objects. Send objects even when incomplete. |
| `lines` | Required array of 1–200 InvoiceLine objects | Drafts allow 0–200. Array order determines displayed row order. |
| `document_type` | String `380` or `381`. Defaults to `380` when omitted | Invoice or credit note. Confirm the type on import. |
| `due_date`, `supply_date` | Optional dates | Payment due and date of supply |
| `payment_terms` | Optional text | Terms displayed on the invoice |
| `payment` | Optional Payment object or null | An entirely blank payment object is treated as null. |
| `prepaid_amount` | Optional decimal, 14 total digits with up to 12 integer and 2 fractional | Amount already paid. Missing values count as zero for totals. |
| `buyer_reference` | Optional text in the base model | Buyer routing or department reference, including a Leitweg-ID where applicable |
| `purchase_order_reference` | Optional text | Order identifier |
| `preceding_invoice_number` | Optional text, required when a preceding date is set | Related original invoice |
| `preceding_invoice_date` | Optional date | Date of related invoice |
| `note` | Optional text, maximum 2,000 characters | Invoice note |
| `logo_base64` | Optional PNG or JPEG base64 string (max 2 MB decoded; SVG and other formats rejected) | Rendered in the top-left header box; not embedded in e-invoice XML |

### Party and PartyDraft

| Fields | Type and requirement |
| --- | --- |
| `name` | Required text on both parties |
| `country_code` | Required, two uppercase letters such as `DE` |
| `street`, `postal_code`, `city`, `region` | Optional text. Preserve any leading zeros in postal codes. |
| `vat_id`, `tax_id`, `registration_id` | Optional separate text fields for VAT, tax and registration identifiers |
| `contact_name`, `phone`, `email`, `website` | Optional contact text fields (`website` is rendered in the Seller header block and omitted from XML) |
| `electronic_address`, `electronic_address_scheme` | Optional pair. Supply both or neither. The scheme is a string, for example `0088` for a GLN. An email field alone does not set an electronic endpoint. |

### InvoiceLine and InvoiceLineDraft

| Field | Type and requirement |
| --- | --- |
| `description` | Required text |
| `quantity` | Required decimal, 12 total digits with up to 7 integer and 5 fractional |
| `unit_code` | Required, 1–3 uppercase letters or digits, for example `HUR`, `C62` or `KGM` |
| `unit_price` | Required nonnegative net price per single unit, 12 total digits with up to 6 integer and 6 fractional |
| `discount_percent` | Optional percentage from 0 to 100 (up to 4 fractional digits). Applied to `line_nets` and `totals`, and mapped to EN 16931 line-level `AllowanceCharge` in CII/UBL XML. |
| `tax_category` | Required string from the table below |
| `tax_rate` | Conditional percentage from 0 to 100. Up to 4 fractional digits. Use `"19"` for 19%. |
| `tax_exemption_reason`, `tax_exemption_code` | Optional text. The selected profile can require a reason or code. Use consistent details within each category and rate group. |

| VAT category | Rate accepted by the final invoice model |
| --- | --- |
| `S` | Greater than zero |
| `Z`, `E`, `AE`, `K`, `G` | Exactly zero |
| `O` | Omit or send null |
| `L`, `M` | Provide a rate from zero to 100 |

**Payment.** For a nonempty `payment`, `means_code` is a required string of one to three digits. `iban`, `bic`, `account_name` and `reference` are optional text fields. Include the IBAN when specifying bank details. For example, the fixture uses code `58` with an IBAN. For a UBL credit note carrying a due date, supply payment means. The server returns `payment_means_required` when those details are missing.

**Amounts.** Send decimal strings with a dot, no grouping and no currency symbols. JSON numbers are accepted. Decimal output values use strings. For each row, the server rounds `quantity × unit_price` to cents with `ROUND_HALF_UP`, subtracts `round(basis × discount_percent / 100)` when `discount_percent` is set, sums these line nets per VAT category and rate, applies the percentage to each group and rounds each group to cents. Gross equals net plus tax. Payable equals gross less prepayment. Incomplete lines can contribute zero or have no VAT group. Keep those totals visibly provisional. The server derives totals from inputs. Omit computed line amounts, summaries and UI identifiers from editable requests.

A complete sample accepted by the tested exports is in [invoice.json](examples/invoice.json). A minimal classic invoice is shown here.

```json
{
  "number": "R-001",
  "issue_date": "2026-12-16",
  "currency": "EUR",
  "seller": {"name": "Beispiel GmbH", "country_code": "DE"},
  "buyer": {"name": "Testkunde GmbH", "country_code": "DE"},
  "lines": [{
    "description": "Beratung", "quantity": "2", "unit_code": "HUR",
    "unit_price": "50.00", "tax_category": "S", "tax_rate": "19"
  }]
}
```

## Output profiles

Use these exact values in the JSON or form field `profile`. The first row is the default for new electronic invoices and reviewed invoice JSON submitted with a PDF.

| Profile | Response | XML syntax | Profile shown on inspection |
| --- | --- | --- | --- |
| `zugferd-en16931` | Hybrid PDF | CII | `zugferd-en16931` |
| `zugferd-extended` | Hybrid PDF | CII | `zugferd-extended` |
| `zugferd-xrechnung` | Hybrid PDF | CII | `xrechnung-cii` |
| `xrechnung-cii` | XML | CII | `xrechnung-cii` |
| `xrechnung-ubl` | XML | UBL | `xrechnung-ubl` |
| `peppol-ubl` | XML | UBL | `peppol-ubl` |
| `en16931-cii` | XML | CII | `zugferd-en16931` |
| `en16931-ubl` | XML | UBL | `en16931-ubl` |

Inspection identifies the guideline in the XML. A raw EN 16931 CII file and the CII in a ZUGFeRD EN 16931 PDF carry the same guideline. Look at the returned media type to choose the download behavior.

**Profile-specific prompts.** The final invoice schema is a shared minimum. Prompt for full postal addresses, seller identifiers, payment terms or a due date, and suitable bank information. For XRechnung, expose the buyer reference, seller contact name, telephone and email, payment means and both electronic endpoints with schemes. For Peppol, collect both endpoints and buyer or order references. The German domestic test case also needs the buyer reference. Let the actual validator’s issue list drive any remaining prompts. The Extended option uses the same editor fields. Imported XML can contain additional data.

## Endpoint contracts

The examples use the `API` variable set above. All success cases below use HTTP 200. JSON responses use `application/json`. See [failure handling](#failures-and-limits) for every operation.

### GET /health

No parameters or body. Returns JSON `{"status":"ok"}` when the process responds. Use this for connectivity. It does not run document conversion or an invoice validation.

```sh
curl -fsS "$API/health"
```

### POST /v1/invoices/preview

Send a JSON object. Every top-level key is optional.

| Input | Behavior |
| --- | --- |
| `invoice` | InvoiceDraft. When omitted, the server creates one blank line. |
| `edits` | Up to 200 edits in order. Each requires a `field` and a `value`. |
| `mode` | `edit` by default, or `print` for the clean final layout |
| `language` | Optional `"de"` or `"en"`; overrides `Accept-Language` (defaults to `"de"`) |
| `visible_columns` | Optional subset of `["discount", "tax", "unit"]` controlling optional table columns. Defaults to `["discount", "tax"]` when omitted or null. |

A field is a slash-delimited pointer to an existing scalar, with up to three segments and 120 characters. Use names from the latest preview, for example `/buyer/city`, `/payment/iban`, `/lines/0/unit_price`. The server creates an empty payment object for a nested payment edit. A value is a string, number, boolean or null, subject to the destination field’s validation. An empty string in an edit clears the field. Missing row indexes cause `UNKNOWN_VISUAL_FIELD`. Change the array itself to create or remove rows.

| JSON output | Meaning |
| --- | --- |
| `invoice` | Normalized current draft with nullable fields populated. Send this object back for the next edit. |
| `totals` | Decimal strings `net`, `tax`, `gross`, `prepaid`, `payable`, plus `line_nets[]` and `taxes[]`. Each group has `category`, nullable `rate`, `taxable`, `amount`, nullable `exemption_reason` and `exemption_code`. |
| `fields[]` | Rectangles with integer `page`, string `field`, and numeric `x`, `y`, `width`, `height` in PDF points from the top left |
| `pdf_base64` | Base64 PDF bytes, with no data URL prefix |
| `invoice_errors[]` | Each entry has `loc`, `type`, `msg`. An empty list means the base invoice schema passes. |

In edit mode, an incomplete but well-formed draft returns HTTP 200 and lists missing fields. Malformed values return 422. In print mode an incomplete invoice returns 422. A complete invoice returns the clean layout with `fields: []`.

```sh
curl -fsS -H 'Content-Type: application/json' --data-binary @examples/preview-request.json "$API/v1/invoices/preview" -o preview.json
```

[Edit request](examples/preview-request.json) · [Full preview response](examples/preview-response.json)

### POST /v1/invoices/pdf

Send the complete Invoice object directly as JSON (`CreatePdf`), with optional `language` (`"de" | "en"`) and `visible_columns` (`("discount" | "tax" | "unit")[]`) properties. Returns `application/pdf` with a suggested invoice-number filename. The PDF contains the rendered invoice. This endpoint applies the base model checks. Select the electronic endpoint for a file with invoice XML.

```sh
curl -fsS -H 'Content-Type: application/json' --data-binary @examples/invoice.json "$API/v1/invoices/pdf" -o ordinary.pdf
```

[Input](examples/invoice.json) · [Classic PDF](examples/invoice.pdf) · [Missing fields response](examples/error-fields.json)

### POST /v1/e-invoices

JSON body requires `invoice` as a complete Invoice object. Optional `profile` is one of the eight output choices above; optional `language` (`"de" | "en"`) and `visible_columns` control hybrid PDF rendering. Returns `application/pdf` for hybrid profiles and `application/xml` for raw XML. The backend checks generated XML and validates generated hybrid files. A failed rules check returns 422 with `detail.validation`.

```sh
curl -fsS -H 'Content-Type: application/json' --data-binary @examples/einvoice-request.json "$API/v1/e-invoices" -o hybrid.pdf
```

[Request](examples/einvoice-request.json) · [ZUGFeRD output](examples/zugferd.pdf) · [CII output](examples/invoice-cii.xml) · [UBL output](examples/invoice-ubl.xml) · [Failed export](examples/error-export.json)

### POST /v1/pdf-inspections

Multipart input requires `pdf` as a single PDF File. Optional `source_xml` is a CII or UBL File. Selection order is supplied XML, embedded XML, then extracted PDF text with OCR on image-only pages. A malformed supplied XML produces an error. It takes precedence over any embedded XML.

The JSON response always includes `review_required: true`, `source`, `draft`, `warnings[]`, `source_totals` and `source_line_nets[]`. The draft can be partial. An absent field means the server could not supply a reliable editable value.

| Source | Other returned fields |
| --- | --- |
| `pdf-text-or-ocr` | `pages[]` contains `page`, `text`, `method` (`text`, `ocr`, `none`). `evidence` maps dotted keys such as `seller.name`, `totals.gross` and `lines.0` to `{page,text}`. The reported totals may include `net`, `tax`, `gross`, `due`, `prepaid`. |
| `supplied-xml` or `embedded-xml` | `view` contains the structured source view described below. `draft` is a projection onto editor fields, or null if the type is missing, unsupported or inconsistent. Source line nets may contain null. Warnings identify omitted values, adjustments and differences. |

```sh
curl -fsS -F 'pdf=@examples/invoice.pdf' "$API/v1/pdf-inspections"
curl -fsS -F 'pdf=@examples/invoice.pdf' -F 'source_xml=@examples/invoice-ubl.xml' "$API/v1/pdf-inspections"
```

[Text result](examples/inspection-text.json) · [Embedded XML result](examples/inspection-embedded.json) · [Supplied XML result](examples/inspection-supplied.json)

### POST /v1/pdf-conversions

Multipart input always requires the original `pdf`. Optional `profile` is a text part. Choose one source for the invoice data.

| Form fields in addition to pdf | Result |
| --- | --- |
| `invoice` as a JSON **string** | Rebuild XML from the complete reviewed Invoice. The default profile is `zugferd-en16931`. Any output profile can be selected. |
| `source_xml` as a File | Reuse the supplied XML after validation. Only compatible output profiles can preserve the source bytes. |
| Neither | Reuse the invoice XML already in the PDF. A plain PDF returns 422 `REVIEW_REQUIRED`. |

Supplying both `invoice` and `source_xml` returns 422 `MULTIPLE_INVOICE_SOURCES`. In JavaScript use `form.append("invoice", JSON.stringify(invoice))`. In curl, the less-than sign in the example reads the JSON as a text part.

**Exact XML reuse.** If the profile is omitted, XRechnung CII becomes a `zugferd-xrechnung` PDF, other recognized Factur-X CII inputs produce matching hybrid PDFs and recognized UBL returns the original XML. Existing Basic, Basic WL and Minimum CII files are accepted for matching-profile reuse with the output profile omitted. These are import-only options. Explicit `en16931-cii` or `xrechnung-cii` returns the matching original CII. A different profile, an unknown guideline or a change of syntax requires reviewed invoice JSON. Expect `PROFILE_REVIEW_REQUIRED` for incompatible reuse.

Returns `application/pdf` with the uploaded pages and validated CII, or `application/xml` for a raw XML selection. PDF/A normalization can change rendering. Digitally signed source PDFs cannot be normalized while preserving their signatures. The caller is responsible for comparing the visible invoice and structured values.

```sh
curl -fsS -F 'pdf=@examples/invoice.pdf' -F 'invoice=<examples/invoice.json' -F 'profile=zugferd-en16931' "$API/v1/pdf-conversions" -o converted.pdf
curl -fsS -F 'pdf=@examples/invoice.pdf' -F 'source_xml=@examples/invoice-cii.xml' "$API/v1/pdf-conversions" -o paired.pdf
curl -fsS -F 'pdf=@examples/zugferd.pdf' -F 'profile=en16931-cii' "$API/v1/pdf-conversions" -o extracted.xml
```

[Converted PDF](examples/converted.pdf) · [Review required](examples/error-review.json)

### POST /v1/e-invoices/inspect

Multipart field `file` is required. Supply one CII XML, UBL Invoice or CreditNote XML, or a PDF with an embedded e-invoice. A plain PDF belongs in the PDF inspection flow. This read-only operation projects what is present in the source, including amounts as strings. A viewer can open a file that later fails validation.

| JSON property | Contents |
| --- | --- |
| `syntax`, `profile`, `guideline_id` | Lowercase `cii` or `ubl`, detected profile or `unknown`, and the source guideline string or null |
| `document_kind` | UBL only. `invoice` or `credit-note` from its root element |
| `invoice` | Sparse source fields corresponding to Invoice, plus `notes[]`, `billing_period_start`, `billing_period_end`, `accounting_reference` when present |
| `invoice.seller`, `invoice.buyer` | Available Party data. May include `trading_name`, `address_line_2`, `address_line_3`. |
| `invoice.lines[]` | Source line fields including optional `id`, `name`, `item_id`, `base_quantity` and `net_amount`. Some profiles have no line data. |
| `invoice.allowances_charges[]` | Optional fields on each row are `kind` (`allowance` or `charge`), `amount`, `base`, `rate`, `reason`, `reason_code`, `category`, `tax_rate`. |
| `totals` | Available decimal strings from `line_net`, `allowance`, `charge`, `net`, `tax`, `gross`, `prepaid`, `rounding`, `due` |
| `taxes[]` | Source group fields `category`, `rate`, `taxable`, `tax`, `reason`, `reason_code` when present |
| `attachments[]` | XML references. Each has `index`, `embedded` and optional `filename`, `media_type`, `document_id`, `description`, `url`. |
| `pdf_attachments[]` | PDF input only. Supporting files have `index`, `filename` and `media_type`. The primary invoice XML is excluded. |

```sh
curl -fsS -F 'file=@examples/zugferd.pdf' "$API/v1/e-invoices/inspect"
```

[Complete source view](examples/view.json)

### POST /v1/e-invoices/attachments/{index}

Supply the original document in multipart field `file`. The integer path parameter `index` is a zero-based index from the appropriate source list. Query parameter `source` is `xml` by default, or `pdf` for supporting files attached to a PDF. The two namespaces are independent. Select a PDF as the input for `source=pdf`.

Returns `application/octet-stream` with a suggested filename. A missing index or external-only XML reference yields 404. The service never fetches remote URLs. For the [XML attachment fixture](examples/attachment.xml), index 0 returns 21 UTF-8 bytes with filename `delivery-note.txt`.

```sh
curl -fsS -F 'file=@examples/attachment.xml' "$API/v1/e-invoices/attachments/0?source=xml" -o delivery-note.txt
```

### POST /v1/e-invoices/to-pdf

Required multipart field `file` contains one XML invoice. Optional text part `language` (`"de"` or `"en"`) overrides `Accept-Language`. Returns `application/pdf`. The visible pages use the source amounts. The PDF/A-3 document includes the uploaded XML bytes unchanged. A recognized CII profile that passes validation is embedded with its profile metadata. UBL and other readable XML use a generic archival attachment. A separately requested validity report is the basis for any “validated” status.

```sh
curl -fsS -F 'file=@examples/invoice-ubl.xml' "$API/v1/e-invoices/to-pdf" -o readable.pdf
```

[Input XML](examples/invoice-ubl.xml) · [Readable PDF](examples/readable.pdf)

### POST /v1/e-invoices/to-pdf/batch

Repeat the required multipart field `files` for one or more XML files or an unencrypted ZIP containing XML. Repeating the same part name is required for separate files. The form key is exactly `files`. Optional text part `language` (`"de"` or `"en"`) overrides `Accept-Language`.

Returns `application/zip` with suggested name `invoices.zip`. Output names include a one-based sequence and original stem. Open `report.json` inside the ZIP. Each entry has `file` and exactly one of `output` (the generated PDF name), `error` (code and message) or `validation` (a failed validation report). A valid request can return a ZIP containing only a report when all inputs fail.

```sh
curl -fsS -F 'files=@examples/batch-input.zip' "$API/v1/e-invoices/to-pdf/batch" -o results.zip
curl -fsS -F 'files=@examples/invoice-cii.xml' -F 'files=@examples/invoice-ubl.xml' "$API/v1/e-invoices/to-pdf/batch" -o pair.zip
```

[Mixed batch input](examples/batch-input.zip) · [Result archive](examples/batch-output.zip)

### POST /v1/e-invoices/validate

Required multipart field `file` contains one XML or hybrid PDF. A completed check returns JSON and HTTP 200 even for invalid input. Read `valid` to determine the result.

| JSON property | Contents |
| --- | --- |
| `valid` | Boolean. A false result includes a rule or processing finding. |
| `issues[]` | Each issue has `severity` (`error`, `warning` or `notice`), `code`, `message` and nullable `location`. A location is supplied by the validator. It may identify an XML node. |
| `profile`, `syntax`, `guideline_id` | Detected XML information when available. Unknown profiles are reported as invalid. |
| `checks[]` | Applied checks when available. Possible entries include `xml-schema`, `en16931-or-declared-profile`, `factur-x-pdf-container`, `peppol-bis-billing`. |
| `invoice` | Optional summary containing nullable `number`, `seller` as a string, `currency` and `gross` as a decimal string |

For CII hybrids, the service checks the Factur-X container and invoice. For UBL inside an archival PDF, the service checks the embedded UBL and adds a `generic_pdf_wrapper` notice. Use `checks` to describe the scope to the user. A failure to run the validator returns an HTTP error for a single check.

```sh
curl -fsS -F 'file=@examples/zugferd.pdf' "$API/v1/e-invoices/validate"
curl -fsS -F 'file=@examples/missing-reference.xml' "$API/v1/e-invoices/validate"
```

[Valid response](examples/validation.json) · [Invalid Peppol response](examples/validation-invalid.json)

### POST /v1/e-invoices/validate/batch

Repeat required multipart field `files` for XML, hybrid PDF or ZIP inputs. Query parameter `output` is `json` by default or `csv`. Both variants require the inputs in the request.

- JSON returns `{"results":[...]}` in input order. Each item includes the original base filename as `file`. A completed check has the same keys as single validation. A failed attempt to run a check returns `valid: null` and `error: {code,message}`. Distinguish “could not check” from an invalid invoice.
- CSV returns UTF-8 `text/csv` with filename `validation.csv`. Columns are `file,status,profile,number,seller,currency,gross,issues`. Status is `valid`, `invalid` or `error`. The CSV issue column summarizes rule codes. Use JSON for full messages.

```sh
curl -fsS -F 'files=@examples/batch-input.zip' "$API/v1/e-invoices/validate/batch?output=json"
curl -fsS -F 'files=@examples/batch-input.zip' "$API/v1/e-invoices/validate/batch?output=csv" -o checks.csv
```

[JSON results](examples/batch-validation.json) · [CSV output](examples/validation.csv)

## Failures and limits

Check the response status first. The API's normal error body is JSON with a `detail` key. It can contain a list, an object or a plain string. An upstream proxy or an overloaded server may return plain text. The included fetch client supplies an HTTP status fallback.

| Status | Representative cause | UI handling |
| --- | --- | --- |
| 400 | Malformed multipart data or a form parser limit | Check encoding, part names and part sizes. Let the browser supply its boundary. |
| 404 | Attachment index absent or no binary at that index | Refresh inspection, confirm source and index. |
| 413 | Request, input file, expanded archive or attachment too large | Show the relevant limit and allow a smaller selection. |
| 415 | `PDF_REQUIRED` | Ask for a PDF in the `pdf` field or use the XML endpoint. |
| 422, field list | Missing, invalid or unknown request property | Associate each `loc` with the field and show `msg`. Preserve the current form. |
| 422, service error | Missing review, unsupported profile, unreadable PDF, invalid ZIP or XML, encrypted or signed source, unavailable edit field | Show `code` and `message`, keep the source file, and let the user fix the indicated problem. |
| 422, `EXPORT_VALIDATION_FAILED` | Generated or supplied invoice failed checks | Read `detail.validation.issues` and show the individual rules. File generation stopped. |
| 503 | Validator, renderer or extraction service unavailable, timeout or capacity limit | Preserve inputs and provide a retry action. |

A field error such as `{"loc":["body","invoice","lines",0,"unit_price"],"type":"decimal_parsing","msg":"..."}` points to `/lines/0/unit_price` after removing the transport prefix. Direct model errors from edits and multipart JSON can start at `lines` without those prefixes. Whole-invoice errors can have an empty location. A service error looks like `{"detail":{"code":"REVIEW_REQUIRED","message":"..."}}`. Error codes are case-sensitive and include both upper- and lowercase identifiers. Handle unknown codes using the supplied message.

[Field error body](examples/error-fields.json) · [Service error body](examples/error-review.json) · [Rule failure body](examples/error-export.json)

| Limit | Behavior |
| --- | --- |
| Upload | Up to 20 MiB per file, including a ZIP as uploaded. The complete HTTP request including multipart overhead is capped at 41 MiB. |
| Batch | Up to 20 uploaded files and up to 20 combined entries after expansion, with 40 MiB of total content. Use a single level of archives. Every non-directory member counts. |
| Attachments | Individual supporting attachment downloads up to 10 MiB. PDF inspection limits combined invoice XML candidates to 20 MiB. PDF conversion limits combined supporting files to 20 MiB. |
| PDF extraction | First 50 pages, up to 200,000 text characters and up to five image-only pages processed with local German/English OCR. Review warnings cover unreadable or truncated content. |
| Editor | Up to 200 line items and 200 edits per request. A single field too tall for a page returns 422 `PDF_FIELD_TOO_LONG`. |
| Processing | Validation and conversions can take several seconds per document. Batches process sequentially. Allow longer request timeouts for batches. A client abort stops waiting for the result. |

The examples and the [TypeScript definitions](invoice-api.ts) use decimal strings, zero-based row and attachment indexes, and one-based PDF page numbers. Keep those distinctions when building field navigation and error handling.
