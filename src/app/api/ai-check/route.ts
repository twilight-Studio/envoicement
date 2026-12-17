import { NextRequest } from 'next/server';
import type { InvoiceDraft } from '@/lib/invoice-api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface ConversionCheckItem {
  field: string;
  label: string;
  status: 'verified' | 'mismatch' | 'unverified';
  detail: string;
}

export interface ConversionCheckResponse {
  mode: 'ai' | 'consistency';
  passed: boolean;
  summary: string;
  checks: ConversionCheckItem[];
  notes: string[];
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

function dateVariants(iso: string | null | undefined): string[] {
  if (!iso) return [];
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return [iso];
  const [, y, mo, d] = m;
  return [iso, `${d}.${mo}.${y}`, `${Number(d)}.${Number(mo)}.${y}`, `${d}/${mo}/${y}`];
}

function amountVariants(val: string | number | null | undefined): string[] {
  if (val === null || val === undefined || val === '') return [];
  const s = String(val).trim();
  const num = Number(s);
  if (!Number.isFinite(num)) return [s];
  const fixed2 = num.toFixed(2);
  const comma = fixed2.replace('.', ',');
  return [s, fixed2, comma];
}

function runHeuristicChecks(
  draft: InvoiceDraft,
  sourceText: string,
  payable: string | null | undefined,
  locale: 'de' | 'en'
): ConversionCheckItem[] {
  const isDe = locale === 'de';
  const hay = normalize(sourceText);
  const checks: ConversionCheckItem[] = [];

  const checkText = (field: string, label: string, val: string | null | undefined, variants?: string[]) => {
    const candidates = (variants ?? (val ? [val] : [])).map(normalize).filter(Boolean);
    if (!candidates.length) {
      checks.push({
        field,
        label,
        status: 'unverified',
        detail: isDe ? 'Kein Wert im Entwurf gesetzt.' : 'No value set in draft.',
      });
      return;
    }
    const found = hay && candidates.some(c => hay.includes(c));
    checks.push({
      field,
      label,
      status: !hay ? 'unverified' : found ? 'verified' : 'mismatch',
      detail: !hay
        ? (isDe ? 'Kein extrahierter PDF-Text zum Vergleich vorhanden.' : 'No extracted PDF text available to compare.')
        : found
          ? (isDe ? `Im PDF-Text gefunden (${val}).` : `Found in PDF text (${val}).`)
          : (isDe ? `„${val}“ wurde im extrahierten PDF-Text nicht direkt gefunden.` : `"${val}" was not matched directly in extracted PDF text.`),
    });
  };

  checkText('/number', isDe ? 'Rechnungsnummer' : 'Invoice number', draft.number);
  checkText('/issue_date', isDe ? 'Rechnungsdatum' : 'Issue date', draft.issue_date, dateVariants(draft.issue_date));
  checkText('/currency', isDe ? 'Währung' : 'Currency', draft.currency);
  checkText('/seller/name', isDe ? 'Verkäufer' : 'Seller', draft.seller?.name);
  checkText('/buyer/name', isDe ? 'Käufer' : 'Buyer', draft.buyer?.name);
  if (payable) {
    checkText('/totals/payable', isDe ? 'Gesamt- / Zahlbetrag' : 'Amount due', payable, amountVariants(payable));
  }
  return checks;
}

async function runLlmReview(
  draft: InvoiceDraft,
  sourceText: string,
  payable: string | null | undefined,
  locale: 'de' | 'en'
): Promise<{ summary: string; notes: string[] } | null> {
  const geminiKey = process.env.GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  if (!geminiKey && !openaiKey) return null;

  const prompt = `You are auditing an e-invoice conversion in ${locale === 'de' ? 'German' : 'English'}.
Compare the extracted PDF text below against the structured JSON draft and payable total (${payable ?? 'unknown'}).
Respond strictly as JSON: {"summary":"short 1-2 sentence verdict","notes":["concise bullet finding",...]}
Respond in ${locale === 'de' ? 'German' : 'English'}.

PDF TEXT (truncated):
${sourceText.slice(0, 8000)}

JSON DRAFT:
${JSON.stringify(draft).slice(0, 6000)}`;

  try {
    if (geminiKey) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
          signal: AbortSignal.timeout(20000),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof text === 'string') {
          const parsed = JSON.parse(text) as { summary?: string; notes?: string[] };
          if (parsed.summary) return { summary: parsed.summary, notes: Array.isArray(parsed.notes) ? parsed.notes : [] };
        }
      }
    }
    if (openaiKey) {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }],
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content;
        if (typeof text === 'string') {
          const parsed = JSON.parse(text) as { summary?: string; notes?: string[] };
          if (parsed.summary) return { summary: parsed.summary, notes: Array.isArray(parsed.notes) ? parsed.notes : [] };
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as {
    draft?: InvoiceDraft;
    sourceText?: string;
    payable?: string | null;
    locale?: 'de' | 'en';
  } | null;

  if (!body?.draft) {
    return Response.json({ detail: 'Invoice draft is required.' }, { status: 400 });
  }

  const locale = body.locale === 'en' ? 'en' : 'de';
  const isDe = locale === 'de';
  const sourceText = body.sourceText || '';
  const checks = runHeuristicChecks(body.draft, sourceText, body.payable, locale);
  const mismatches = checks.filter(item => item.status === 'mismatch').length;

  const llm = sourceText.trim() ? await runLlmReview(body.draft, sourceText, body.payable, locale) : null;
  if (llm) {
    return Response.json({
      mode: 'ai',
      passed: mismatches === 0 && llm.notes.length === 0,
      summary: llm.summary,
      checks,
      notes: llm.notes,
    } satisfies ConversionCheckResponse);
  }

  const notes: string[] = [];
  if (!process.env.GEMINI_API_KEY && !process.env.OPENAI_API_KEY) {
    notes.push(
      isDe
        ? 'Hinweis: Für die semantische KI-Tiefenprüfung GEMINI_API_KEY oder OPENAI_API_KEY in der Serverumgebung hinterlegen. Bis dahin läuft der automatische Textabgleich gegen das PDF.'
        : 'Note: Set GEMINI_API_KEY or OPENAI_API_KEY on the server to enable LLM semantic auditing. Automatic PDF-text cross-checks ran instead.'
    );
  }

  const summary =
    mismatches === 0
      ? (isDe
          ? `${checks.filter(c => c.status === 'verified').length} von ${checks.length} Kernfeldern im PDF-Text bestätigt.`
          : `${checks.filter(c => c.status === 'verified').length} of ${checks.length} core fields verified against PDF text.`)
      : (isDe
          ? `${mismatches} Feld(er) weichen vom extrahierten PDF-Text ab – bitte manuell prüfen.`
          : `${mismatches} field(s) did not match the extracted PDF text — please review manually.`);

  return Response.json({
    mode: 'consistency',
    passed: mismatches === 0,
    summary,
    checks,
    notes,
  } satisfies ConversionCheckResponse);
}
