import { NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const allowed = /^(health|v1\/(invoices\/(preview|pdf)|e-invoices(?:\/(inspect|attachments\/\d+|to-pdf(?:\/batch)?|validate(?:\/batch)?))?|pdf-inspections|pdf-conversions))$/;

async function proxy(request: NextRequest, context: {params: Promise<{path: string[]}>}) {
  const {path} = await context.params;
  const route = path.join('/');
  if (!allowed.test(route) || (route === 'health' ? request.method !== 'GET' : request.method !== 'POST')) {
    return Response.json({detail:'Unknown invoice API route.'}, {status:404});
  }
  const configured = process.env.INVOICE_API_URL || 'http://127.0.0.1:8000';
  const headers = new Headers();
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  const acceptLanguage = request.headers.get('accept-language');
  if (acceptLanguage) headers.set('accept-language', acceptLanguage);
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > 41 * 1024 * 1024) return Response.json({detail:'The upload exceeds the 41 MiB request limit.'}, {status:413});
  const timeout = AbortSignal.timeout(route === 'health' ? 5000 : 300000);
  const signal = AbortSignal.any([request.signal, timeout]);
  try {
    const url = new URL(`${configured.replace(/\/+$/, '')}/${route}`);
    url.search = request.nextUrl.search;
    const upstream = await fetch(url, {
      method:request.method, headers, cache:'no-store', signal,
      ...(request.method === 'POST' ? {body:request.body, duplex:'half'} : {}),
    } as RequestInit);
    const output = new Headers({'Cache-Control':'no-store'});
    for (const name of ['content-type','content-disposition','content-length']) {
      const value = upstream.headers.get(name);
      if (value) output.set(name,value);
    }
    return new Response(upstream.body, {status:upstream.status, headers:output});
  } catch {
    return Response.json({detail:{code:'BACKEND_UNAVAILABLE',message:'The invoice service could not be reached. Your inputs are still here. Check that the backend is running and try again.'}}, {status:503, headers:{'Cache-Control':'no-store'}});
  }
}
export const GET = proxy;
export const POST = proxy;
