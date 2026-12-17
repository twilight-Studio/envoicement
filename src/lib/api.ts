import { createInvoiceApi, type Download, type Profile } from './invoice-api';
import { DEFAULT_LOCALE, PROFILE_DESCRIPTIONS, type Locale } from './i18n';

let currentLocale: Locale = DEFAULT_LOCALE;
export function setApiLocale(locale: Locale) {
  currentLocale = locale;
}

export const api = createInvoiceApi('/api/backend', () => currentLocale);
export const PROFILES: {value: Profile; label: string; description: string; format: 'PDF' | 'XML'}[] = [
  {value:'zugferd-en16931', label:'ZUGFeRD · EN 16931', description:'A readable PDF with structured invoice data', format:'PDF'},
  {value:'zugferd-extended', label:'ZUGFeRD · Extended', description:'Hybrid PDF using the Extended profile', format:'PDF'},
  {value:'zugferd-xrechnung', label:'ZUGFeRD · XRechnung', description:'XRechnung CII inside a hybrid PDF', format:'PDF'},
  {value:'xrechnung-cii', label:'XRechnung · CII', description:'Structured CII XML', format:'XML'},
  {value:'xrechnung-ubl', label:'XRechnung · UBL', description:'Structured UBL XML', format:'XML'},
  {value:'peppol-ubl', label:'Peppol BIS · UBL', description:'Peppol billing XML for download', format:'XML'},
  {value:'en16931-cii', label:'EN 16931 · CII', description:'European standard CII XML', format:'XML'},
  {value:'en16931-ubl', label:'EN 16931 · UBL', description:'European standard UBL XML', format:'XML'},
];

export function getLocalizedProfiles(locale: Locale) {
  return PROFILES.map(profile => ({
    ...profile,
    description: PROFILE_DESCRIPTIONS[locale][profile.value] ?? profile.description,
  }));
}

export function saveDownload(result: Download) {
  const url = URL.createObjectURL(result.blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = result.filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function formatMoney(value: string | number | null | undefined, currency = 'EUR', locale: Locale = DEFAULT_LOCALE) {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value);
  try { return new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {style:'currency', currency}).format(number); }
  catch { return `${value} ${currency}`; }
}

export function isAbortError(error: unknown) { return error instanceof Error && error.name === 'AbortError'; }
