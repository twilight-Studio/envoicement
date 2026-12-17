// Optional integration check. Requires Node with native TypeScript support.
// Reads only the synthetic examples shipped alongside this script.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createInvoiceApi, decodePreview, InvoiceApiError, isCompletePreview } from "./invoice-api.ts";

const api = createInvoiceApi(process.argv[2] || "http://127.0.0.1:8000");
const read = name => readFile(new URL("./examples/" + name, import.meta.url));
const file = async name => new File([await read(name)], name);
const asFile = result => new File([result.blob], result.filename, { type: result.mediaType });
const invoice = JSON.parse(await read("invoice.json"));

assert.equal((await api.health()).status, "ok");
const blank = await api.preview();
assert.equal(blank.invoice.lines.length, 1);
assert.equal(isCompletePreview(blank), false);
const edited = await api.preview(JSON.parse(await read("preview-request.json")));
assert.ok(isCompletePreview(edited));
assert.equal(edited.totals.gross, "178.50");
assert.ok(edited.fields.some(box => box.field === "/lines/0/quantity" && box.page === 1));
assert.equal(Buffer.from(decodePreview(edited.pdf_base64)).subarray(0, 5).toString(), "%PDF-");
assert.deepEqual((await api.preview({ mode: "print", invoice: edited.invoice })).fields, []);
await assert.rejects(api.preview({ mode: "print" }), error =>
  error instanceof InvoiceApiError && error.status === 422 && Array.isArray(error.detail));
console.log("Health, field editing, totals, print preview and field errors passed.");

const plain = await api.createPdf(invoice);
assert.equal(plain.mediaType, "application/pdf");
const pdf = asFile(plain);
const text = await api.inspectPdf({ pdf });
assert.equal(text.source, "pdf-text-or-ocr");
assert.equal(text.draft.buyer.city, invoice.buyer.city);
await assert.rejects(api.convertPdf({ pdf }), error =>
  error instanceof InvoiceApiError && error.status === 422 && error.detail.code === "REVIEW_REQUIRED");
const paired = await api.inspectPdf({ pdf, source_xml: await file("invoice-ubl.xml") });
assert.equal(paired.source, "supplied-xml");
assert.equal(paired.draft.number, invoice.number);
assert.equal(paired.source_totals.gross, "119.00");
const hybrid = await api.convertPdf({ pdf, invoice: paired.draft, profile: "zugferd-en16931" });
assert.equal(hybrid.mediaType, "application/pdf");
assert.equal((await api.inspectPdf({ pdf: asFile(hybrid) })).source, "embedded-xml");
const extracted = await api.convertPdf({ pdf: asFile(hybrid), profile: "en16931-cii" });
assert.equal(extracted.mediaType, "application/xml");
assert.equal(await extracted.blob.text(), (await read("invoice-cii.xml")).toString());
console.log("Classic PDF, review, supplied XML, embedded XML and conversion passed.");

const generated = await api.createEInvoice(JSON.parse(await read("einvoice-request.json")));
assert.equal(generated.mediaType, "application/pdf");
assert.equal((await api.inspect(asFile(generated))).invoice.number, invoice.number);
assert.equal((await api.validate(asFile(generated))).valid, true);
const issues = await api.validate(await file("missing-reference.xml"));
assert.equal(issues.valid, false);
assert.ok(issues.issues.some(issue => issue.code === "PEPPOL-EN16931-R003"));
const attached = await api.attachment(await file("attachment.xml"), 0);
assert.equal(await attached.blob.text(), "Example delivery note");
assert.equal((await api.toPdf(await file("invoice-ubl.xml"))).mediaType, "application/pdf");
console.log("E-invoice export, inspection, positive and negative checks, attachment and rendering passed.");

const files = [await file("batch-input.zip")];
assert.deepEqual((await api.validateBatch(files)).results.map(row => row.valid), [true, false]);
const csv = await api.validateBatchCsv(files);
assert.equal(csv.mediaType, "text/csv");
assert.match(await csv.blob.text(), /unrecognized\.xml,invalid/);
const archive = await api.toPdfBatch(files);
assert.equal(archive.mediaType, "application/zip");
assert.equal(await archive.blob.slice(0, 2).text(), "PK");
console.log("Mixed batch, CSV and ZIP passed. All 12 routes verified.");
