# Invoice test files

These are downloaded public sample invoices. The three `RE-2026-0042` files describe the same fictional invoice: Muster GmbH bills Kunde AG for web development and hosting, with **EUR 2,771.51** due. The other XML deliberately has an incorrect amount due.

| File | Use in the app | Expected result |
| --- | --- | --- |
| `RE-2026-0042.pdf` | **Convert** or **Check** | A ZUGFeRD/Factur-X PDF with embedded CII; validation passes. Convert it without adding a separate XML file to export PDF or CII XML. |
| `RE-2026-0042-xrechnung-cii.xml` | **Check** or **XML to PDF** | XRechnung CII; validation passes and PDF generation works. |
| `RE-2026-0042-xrechnung-ubl.xml` | **Check** or **XML to PDF** | XRechnung UBL; validation passes and PDF generation works. |
| `invalid-amount-due.xml` | **Check** | Validation fails with `BR-CO-16` because the amount due does not match the invoice totals. |
| `valid-xml-batch.zip` | **XML to PDF** | Returns a ZIP containing two PDFs and `report.json`. |
| `mixed-validation-batch.zip` | **Check** | Shows two valid invoices and one invalid invoice. |

For **Create**, use the form to make an invoice; that screen does not upload a source file. The `RE-2026-0042` files give you values to compare against your export.

## Sources

- The matching [ZUGFeRD PDF](https://quittio.dev/samples/RE-2026-0042.pdf), [XRechnung CII](https://quittio.dev/samples/RE-2026-0042-xrechnung-cii.xml), and [XRechnung UBL](https://quittio.dev/samples/RE-2026-0042-xrechnung-ubl.xml) are published by [Quittio](https://github.com/Quittio/quittio#sample-files).
- The [incorrect amount due XML](https://github.com/eukittoh22/einvoice-examples/blob/master/invalid/br-co-16-amount-due-incorrect.xml) is from `einvoice-examples`, whose synthetic samples are [CC0](https://github.com/eukittoh22/einvoice-examples/blob/master/LICENSE).
- The ZIPs in this folder package the downloaded XML files without altering them.

The running backend at `192.168.0.141:8000` accepted the PDF and the two matching XML invoices as valid, rejected the deliberately incorrect XML with `BR-CO-16`, rendered the CII invoice to PDF, rendered both valid XML files as a batch, and converted the ZUGFeRD PDF to CII XML and PDF.
