export type Locale = 'de' | 'en';

export const DEFAULT_LOCALE: Locale = 'de';
export const LOCALE_STORAGE_KEY = 'envoicement-locale';

export function isLocale(value: unknown): value is Locale {
  return value === 'de' || value === 'en';
}

export function translateFieldError(message: string, locale: Locale): string {
  if (message === 'Input should be a valid string') {
    return locale === 'de' ? 'Bitte einen gültigen Text eingeben.' : 'Please enter a valid value.';
  }
  if (message === 'Field required') {
    return locale === 'de' ? 'Pflichtfeld.' : 'This field is required.';
  }
  const minMatch = message.match(/^String should have at least (\d+) characters?$/);
  if (minMatch) {
    return locale === 'de'
      ? `Mindestens ${minMatch[1]} Zeichen erforderlich.`
      : `Must be at least ${minMatch[1]} characters.`;
  }
  const maxMatch = message.match(/^String should have at most (\d+) characters?$/);
  if (maxMatch) {
    return locale === 'de'
      ? `Höchstens ${maxMatch[1]} Zeichen erlaubt.`
      : `Must be at most ${maxMatch[1]} characters.`;
  }
  if (message === 'Input should be a valid decimal') {
    return locale === 'de' ? 'Bitte eine gültige Zahl eingeben.' : 'Please enter a valid number.';
  }
  if (message === 'Input should be a valid date or datetime') {
    return locale === 'de' ? 'Bitte ein gültiges Datum eingeben.' : 'Please enter a valid date.';
  }
  return message;
}

export const FIELD_LABELS: Record<Locale, Record<string, string>> = {
  de: {
    number: 'Rechnungsnummer',
    document_type: 'Dokumenttyp',
    issue_date: 'Rechnungsdatum',
    due_date: 'Fälligkeitsdatum',
    supply_date: 'Leistungsdatum',
    currency: 'Währung',
    buyer_reference: 'Käuferreferenz / Leitweg-ID',
    purchase_order_reference: 'Bestellnummer',
    preceding_invoice_number: 'Vorherige Rechnungsnummer',
    preceding_invoice_date: 'Vorheriges Rechnungsdatum',
    payment_terms: 'Zahlungsbedingungen',
    prepaid_amount: 'Bereits bezahlter Betrag',
    note: 'Rechnungshinweis',
    name: 'Firmenname oder vollständiger Name',
    street: 'Straße und Hausnummer',
    city: 'Stadt',
    postal_code: 'Postleitzahl',
    region: 'Bundesland / Region',
    country_code: 'Ländercode',
    vat_id: 'USt-IdNr.',
    tax_id: 'Steuernummer',
    registration_id: 'Handelsregisternummer',
    email: 'E-Mail',
    website: 'Webseite',
    logo_base64: 'Firmenlogo',
    electronic_address: 'Elektronische Adresse',
    electronic_address_scheme: 'Adressschema',
    contact_name: 'Ansprechpartner',
    phone: 'Telefon',
    description: 'Beschreibung',
    quantity: 'Menge',
    unit_code: 'Einheit',
    unit_price: 'Einzelpreis',
    discount_percent: 'Rabatt (%)',
    tax_category: 'USt-Kategorie',
    tax_rate: 'USt-Satz (%)',
    tax_exemption_reason: 'Befreiungsgrund',
    tax_exemption_code: 'Befreiungscode',
    means_code: 'Zahlungsmittelcode',
    iban: 'IBAN',
    bic: 'BIC',
    account_name: 'Kontoinhaber',
    reference: 'Verwendungszweck',
  },
  en: {
    number: 'Invoice number',
    document_type: 'Document type',
    issue_date: 'Issue date',
    due_date: 'Due date',
    supply_date: 'Supply date',
    currency: 'Currency',
    buyer_reference: 'Buyer reference',
    purchase_order_reference: 'Purchase order reference',
    preceding_invoice_number: 'Previous invoice number',
    preceding_invoice_date: 'Previous invoice date',
    payment_terms: 'Payment terms',
    prepaid_amount: 'Amount already paid',
    note: 'Invoice note',
    name: 'Business or full name',
    street: 'Street address',
    city: 'City',
    postal_code: 'Postal code',
    region: 'State / region',
    country_code: 'Country code',
    vat_id: 'VAT ID',
    tax_id: 'Tax ID',
    registration_id: 'Registration ID',
    email: 'Email',
    website: 'Website',
    logo_base64: 'Company logo',
    electronic_address: 'Electronic address',
    electronic_address_scheme: 'Address scheme',
    contact_name: 'Contact name',
    phone: 'Phone',
    description: 'Description',
    quantity: 'Quantity',
    unit_code: 'Unit',
    unit_price: 'Unit price',
    discount_percent: 'Discount (%)',
    tax_category: 'VAT category',
    tax_rate: 'VAT rate (%)',
    tax_exemption_reason: 'Exemption reason',
    tax_exemption_code: 'Exemption code',
    means_code: 'Payment means code',
    iban: 'IBAN',
    bic: 'BIC',
    account_name: 'Account holder',
    reference: 'Payment reference',
  },
};

export const TAX_CATEGORY_LABELS: Record<Locale, Record<string, string>> = {
  de: {
    S: 'S · Regelsteuersatz',
    Z: 'Z · Nullsteuersatz',
    E: 'E · Steuerbefreit',
    AE: 'AE · Umkehr der Steuerschuld (Reverse Charge)',
    K: 'K · Innergemeinschaftliche Lieferung',
    G: 'G · Ausfuhrlieferung',
    O: 'O · Nicht steuerbar',
    L: 'L · Kanarische Inseln (IGIC)',
    M: 'M · Ceuta / Melilla (IPSI)',
  },
  en: {
    S: 'S · Standard rate',
    Z: 'Z · Zero rated',
    E: 'E · Exempt',
    AE: 'AE · Reverse charge',
    K: 'K · Intra-community supply',
    G: 'G · Export',
    O: 'O · Outside VAT scope',
    L: 'L · Canary Islands IGIC',
    M: 'M · Ceuta / Melilla IPSI',
  },
};

export const PROFILE_DESCRIPTIONS: Record<Locale, Record<string, string>> = {
  de: {
    'zugferd-en16931': 'Lesbares PDF mit strukturierten Rechnungsdaten',
    'zugferd-extended': 'Hybrides PDF im Extended-Profil',
    'zugferd-xrechnung': 'XRechnung-CII in einem hybriden PDF',
    'xrechnung-cii': 'Strukturiertes CII-XML',
    'xrechnung-ubl': 'Strukturiertes UBL-XML',
    'peppol-ubl': 'Peppol-BIS-XML zum Herunterladen',
    'en16931-cii': 'Europäisches Standard-CII-XML',
    'en16931-ubl': 'Europäisches Standard-UBL-XML',
  },
  en: {
    'zugferd-en16931': 'A readable PDF with structured invoice data',
    'zugferd-extended': 'Hybrid PDF using the Extended profile',
    'zugferd-xrechnung': 'XRechnung CII inside a hybrid PDF',
    'xrechnung-cii': 'Structured CII XML',
    'xrechnung-ubl': 'Structured UBL XML',
    'peppol-ubl': 'Peppol billing XML for download',
    'en16931-cii': 'European standard CII XML',
    'en16931-ubl': 'European standard UBL XML',
  },
};
