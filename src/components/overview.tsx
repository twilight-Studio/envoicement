'use client';

import Link from 'next/link';
import Image from 'next/image';
import {useRouter} from 'next/navigation';
import {useState, type CSSProperties} from 'react';
import {ArrowRight, ArrowUpRight, MoveHorizontal} from 'lucide-react';
import {useWorkspace} from './workspace-provider';
import {ApiError} from './ui';
import type {InvoiceDraft} from '@/lib/invoice-api';

const actions = [
  {href:'/create', number:'01', label:'Create', detail:'Start with a blank invoice. Shape the page and the data together.', format:'PDF + XML'},
  {href:'/convert', number:'02', label:'Convert', detail:'Bring a PDF. Review its details. Leave with an e-invoice.', format:'PDF → XML'},
  {href:'/validate', number:'03', label:'Check', detail:'See what is valid, what is missing, and where to fix it.', format:'PDF / XML'},
  {href:'/render', number:'04', label:'XML to PDF', detail:'Turn structured invoice data into something people can read.', format:'XML → PDF'},
];

function InvoiceReveal() {
  const [split, setSplit] = useState(50);
  const [mobileView, setMobileView] = useState<'document' | 'data'>('document');
  return <figure className={`invoice-reveal ${mobileView === 'data' ? 'reveal-mobile-data' : ''}`} style={{'--split':split+'%'} as CSSProperties}>
    <div className="reveal-mobile-switch" role="group" aria-label="Invoice view">
      <button type="button" aria-pressed={mobileView === 'document'} onClick={() => setMobileView('document')}>Document</button>
      <button type="button" aria-pressed={mobileView === 'data'} onClick={() => setMobileView('data')}>Data</button>
    </div>
    <div className="reveal-stage">
      <div className="reveal-data">
        <div className="reveal-data-top"><span>EN 16931 / INVOICE</span><span>02</span></div>
        <h3>DEMO-2026-001</h3>
        <dl className="reveal-data-list">
          <div><dt>Seller</dt><dd>Beispiel GmbH</dd></div>
          <div><dt>Buyer</dt><dd>Testkunde GmbH</dd></div>
          <div><dt>Issue date</dt><dd>16.12.2026</dd></div>
          <div><dt>Currency</dt><dd>EUR</dd></div>
          <div><dt>Line item</dt><dd>Beratung · 2 HUR</dd></div>
        </dl>
        <div className="reveal-data-total"><span>Amount due</span><strong>119.00 <small>EUR</small></strong></div>
        <span className="reveal-data-footer">READY FOR CII / UBL / ZUGFERD</span>
      </div>
      <div className="reveal-document">
        <span className="reveal-corner-label">PDF</span>
        <Image src="/brand/invoice-sample.png" width={778} height={1100} alt="Example invoice PDF from the Envoicement sample" className="reveal-document-image" priority />
        <span className="reveal-document-shadow" aria-hidden="true" />
      </div>
      <span className="reveal-divider" aria-hidden="true"><span><MoveHorizontal size={18} /></span><small>DRAG</small></span>
      <input className="reveal-range" type="range" min="22" max="78" value={split} onChange={event=>setSplit(Number(event.target.value))} aria-label="Reveal the document or structured invoice fields" />
    </div>
    <figcaption className="sr-only">Compare a readable invoice PDF with its structured data using the divider or view buttons.</figcaption>
  </figure>;
}

export function Overview() {
  const {draft,setDraft}=useWorkspace();
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<unknown>(null);
  const hasDraft=Boolean(draft.number||draft.seller?.name||draft.buyer?.name);

  async function sample(){
    setBusy(true);setError(null);
    try{
      const response=await fetch('/examples/invoice.json');
      if(!response.ok)throw new Error('Could not load the sample invoice.');
      setDraft(await response.json() as InvoiceDraft);
      router.push('/create');
    }catch(err){setError(err);}finally{setBusy(false);}
  }

  return <div className="studio-home">
    <section className="studio-hero" aria-labelledby="home-title">
      <div className="studio-hero-inner">
        <div className="studio-hero-copy">
          <h1 id="home-title" aria-label="Invoice and data"><span className="studio-title-serif">Invoice</span><span className="studio-title-line"><span aria-hidden="true">↔</span><strong>data.</strong></span></h1>
          <p>One workspace for the page people read and the information systems need. Create, convert, check, and render invoices here.</p>
          <div className="studio-hero-actions">
            <Link className="studio-main-cta" href="/create">{hasDraft?'Continue your invoice':'Create an invoice'}<ArrowUpRight size={21}/></Link>
            <button className="studio-sample-link" disabled={busy} onClick={sample}>{busy?'Loading sample…':'Try a real sample'}<ArrowRight size={18}/></button>
          </div>
          {hasDraft&&<span className="studio-draft-note">CURRENT DRAFT / {draft.number||'UNTITLED INVOICE'}</span>}
        </div>
        <div className="studio-hero-visual"><InvoiceReveal /></div>
      </div>
    </section>

    <section className="studio-tools" id="tools" aria-labelledby="tools-title">
      <div className="studio-tools-head"><h2 id="tools-title">What needs<br/><em>to happen next?</em></h2><p>Start from a blank page, a PDF, or an XML file. Each route leads to a usable invoice.</p></div>
      <div className="studio-tool-list">{actions.map(action=><Link href={action.href} key={action.href} className="studio-tool-row"><span className="studio-tool-number">{action.number}</span><span className="studio-tool-copy"><strong>{action.label}</strong><small>{action.detail}</small></span><span className="studio-tool-format">{action.format}</span><span className="studio-tool-arrow"><ArrowUpRight size={25}/></span></Link>)}</div>
    </section>

    <footer className="studio-outro"><span>ENVOICEMENT</span><span>FROM PAGE TO DATA AND BACK AGAIN.</span><Link href="/create">START CREATING <ArrowUpRight size={17}/></Link></footer>
    <ApiError error={error}/>
  </div>;
}
