import { NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ITB_ENDPOINT = 'https://www.itb.ec.europa.eu/invoice/api/validation';

export interface EuIssue {
  severity: 'error' | 'warning' | 'info';
  message: string;
  location: string | null;
}

export interface EuValidationResult {
  service: string;
  profileId: string;
  valid: boolean;
  result: string;
  errors: number;
  warnings: number;
  issues: EuIssue[];
}

function detectInvoiceType(xml: string): 'cii' | 'ubl' | 'credit' | null {
  if (/<(?:\w+:)?CrossIndustryInvoice\b/.test(xml)) return 'cii';
  if (/<(?:\w+:)?CreditNote\b/.test(xml)) return 'credit';
  if (/<(?:\w+:)?Invoice\b/.test(xml)) return 'ubl';
  return null;
}

function decodeXmlEntities(value: string): string {
  return value
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
}

function tagValue(source: string, tagName: string): string | null {
  const match = source.match(new RegExp(`<(?:\\w+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${tagName}>`));
  return match ? decodeXmlEntities(match[1].trim()) : null;
}

function parseIssues(xml: string, tagName: 'error' | 'warning' | 'info'): EuIssue[] {
  const regex = new RegExp(`<(?:\\w+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${tagName}>`, 'g');
  const items: EuIssue[] = [];
  for (const match of xml.matchAll(regex)) {
    const block = match[1];
    const message = tagValue(block, 'description');
    if (!message) continue;
    items.push({
      severity: tagName,
      message,
      location: tagValue(block, 'location'),
    });
  }
  return items;
}

export async function POST(request: NextRequest) {
  let xmlText = '';
  let locale: 'de' | 'en' = 'de';

  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const form = await request.formData();
    const file = form.get('file');
    const lang = form.get('language');
    if (lang === 'en' || lang === 'de') locale = lang;
    if (!(file instanceof File)) {
      return Response.json({ detail: 'XML file is required.' }, { status: 400 });
    }
    if (file.size > 10 * 1024 * 1024) {
      return Response.json({ detail: 'XML file exceeds 10 MiB.' }, { status: 413 });
    }
    xmlText = await file.text();
  } else {
    const body = (await request.json().catch(() => null)) as { xml?: string; language?: string } | null;
    if (!body || typeof body.xml !== 'string') {
      return Response.json({ detail: 'XML string is required.' }, { status: 400 });
    }
    if (body.language === 'en' || body.language === 'de') locale = body.language;
    xmlText = body.xml;
  }

  const invoiceType = detectInvoiceType(xmlText);
  if (!invoiceType) {
    return Response.json(
      {
        detail:
          locale === 'de'
            ? 'Kein unterstütztes CII- oder UBL-Rechnungs-XML erkannt.'
            : 'No supported CII or UBL invoice XML root element was found.',
      },
      { status: 422 }
    );
  }

  const b64 = Buffer.from(xmlText, 'utf8').toString('base64');
  const soap = `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:vs="http://www.gitb.com/vs/v1/" xmlns:core="http://www.gitb.com/core/v1/">
<soapenv:Header/><soapenv:Body><vs:ValidateRequest>
  <input name="type" embeddingMethod="STRING"><core:value>${invoiceType}</core:value></input>
  <input name="xml" embeddingMethod="BASE64"><core:value>${b64}</core:value></input>
  <input name="addInputToReport" embeddingMethod="STRING"><core:value>false</core:value></input>
  <input name="locale" embeddingMethod="STRING"><core:value>${locale}</core:value></input>
  <input name="showLocationPaths" embeddingMethod="STRING"><core:value>true</core:value></input>
</vs:ValidateRequest></soapenv:Body></soapenv:Envelope>`;

  try {
    const upstream = await fetch(ITB_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset=utf-8' },
      body: soap,
      cache: 'no-store',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(25000)]),
    });
    const text = await upstream.text();
    if (!upstream.ok) {
      return Response.json(
        { detail: tagValue(text, 'faultstring') || `EU validator returned HTTP ${upstream.status}.` },
        { status: 502 }
      );
    }
    const result = tagValue(text, 'result') || 'UNKNOWN';
    const profileId = tagValue(text, 'profileID') || invoiceType;
    const errors = Number(tagValue(text, 'nrOfErrors') || 0);
    const warnings = Number(tagValue(text, 'nrOfWarnings') || 0);
    const issues = [
      ...parseIssues(text, 'error'),
      ...parseIssues(text, 'warning'),
      ...parseIssues(text, 'info'),
    ];

    const payload: EuValidationResult = {
      service: 'European Commission Interoperability Test Bed (EN 16931)',
      profileId,
      valid: result === 'SUCCESS' && errors === 0,
      result,
      errors,
      warnings,
      issues,
    };
    return Response.json(payload, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json(
      {
        detail:
          locale === 'de'
            ? 'Der offizielle EU-Prüfdienst (EC ITB) konnte nicht erreicht werden.'
            : 'Could not reach the official EU validation service (EC ITB).',
      },
      { status: 503 }
    );
  }
}
