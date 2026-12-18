'use client';

import {useId, useRef, useState, type ReactNode} from 'react';
import {AlertCircle, CheckCircle2, CloudUpload, FileText, Info, X} from 'lucide-react';
import {InvoiceApiError} from '@/lib/invoice-api';
import {translateFieldError} from '@/lib/i18n';
import {useLocale} from './workspace-provider';

export function PageHeading({eyebrow,title,description,actions}:{eyebrow?:string;title:string;description?:string;actions?:ReactNode}) {
  return <div className="page-heading"><div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{description && <p className="page-description">{description}</p>}</div>{actions && <div className="toolbar">{actions}</div>}</div>;
}
export function DisabledTooltip({reason,block=false,children}:{reason?:string;block?:boolean;children:ReactNode}) {
  if (!reason) return <>{children}</>;
  return <span className={`disabled-tooltip-wrap disabled-tooltip-has-reason${block ? ' disabled-tooltip-block' : ''}`} tabIndex={0} title={reason} aria-label={reason}>{children}<span className="disabled-tooltip-bubble" role="tooltip">{reason}</span></span>;
}
export function Field({label,error,hint,children,className=''}:{label:string;error?:string;hint?:string;children:ReactNode;className?:string}) {
  return <label className={`field ${className}`}><span className="field-label">{label}</span>{children}{hint && <span className="field-hint">{hint}</span>}{error && <span className="field-error">{error}</span>}</label>;
}
export function Notice({tone='info',children}:{tone?:'info'|'success'|'warning';children:ReactNode}) {
  const Icon=tone==='success'?CheckCircle2:tone==='warning'?AlertCircle:Info;
  return <div className={`notice notice-${tone}`}><Icon size={17} aria-hidden="true"/><div>{children}</div></div>;
}
export function ApiError({error}:{error:unknown}) {
  const locale = useLocale();
  const isDe = locale === 'de';
  if (!error) return null;
  const detail = error instanceof InvoiceApiError ? error.detail : null;
  return <div className="api-error" role="alert"><AlertCircle size={18}/><div><strong>{error instanceof Error ? error.message : typeof error === 'string' ? error : (isDe ? 'Etwas ist schiefgelaufen. Bitte versuchen Sie es erneut.' : 'Something went wrong. Please try again.')}</strong>
    {Array.isArray(detail) && <ul>{detail.map((item,i)=><li key={i}>{item.loc.filter(v=>v!=='body').join(' › ') || (isDe ? 'Rechnung' : 'Invoice')}: {translateFieldError(item.msg, locale)}</li>)}</ul>}
    {detail && typeof detail === 'object' && !Array.isArray(detail) && detail.validation && <ul>{detail.validation.issues.map((item,i)=><li key={i}><b>{item.code}</b> — {item.message}</li>)}</ul>}
  </div></div>;
}
export function EmptyState({title,description,children}:{title:string;description?:string;children?:ReactNode}) {
  return <div className="empty-state"><span className="empty-icon"><FileText size={24}/></span><h3>{title}</h3>{description && <p>{description}</p>}{children}</div>;
}
export function FileDropzone({files,onFiles,accept,multiple=false,disabled=false,label,description}:{files:File[];onFiles:(files:File[])=>void;accept:string;multiple?:boolean;disabled?:boolean;label?:string;description?:string}) {
  const locale = useLocale();
  const isDe = locale === 'de';
  const id=useId(); const input=useRef<HTMLInputElement>(null);
  const [dragging,setDragging]=useState(false); const [error,setError]=useState('');
  const resolvedLabel = label ?? (isDe ? 'Dateien hier ablegen' : 'Drop your files here');
  const resolvedDescription = description ?? (isDe ? 'oder Dateien vom Gerät auswählen' : 'or choose files from your device');
  const select=(selection:File[])=>{
    setError('');
    const next=multiple?selection:selection.slice(0,1);
    if(next.length>20) {setError(isDe?'Maximal 20 Dateien gleichzeitig auswählen.':'Choose up to 20 files at a time.');return;}
    if(next.some(f=>f.size>20*1024*1024)){setError(isDe?'Jede Datei darf höchstens 20 MiB groß sein.':'Each file must be 20 MiB or smaller.');return;}
    if(next.reduce((sum,f)=>sum+f.size,0)>40*1024*1024){setError(isDe?'Die ausgewählten Dateien dürfen zusammen höchstens 40 MiB groß sein.':'The selected files must total 40 MiB or less.');return;}
    const extensions=accept.split(',').filter(v=>v.trim().startsWith('.')).map(v=>v.trim().toLowerCase());
    if(extensions.length && next.some(f=>!extensions.some(ext=>f.name.toLowerCase().endsWith(ext)))){setError(isDe?`Unterstütztes Dateiformat wählen: ${extensions.join(', ')}.`:`Choose a supported file: ${extensions.join(', ')}.`);return;}
    onFiles(next);
  };
  return <div><input id={id} className="sr-only" ref={input} type="file" accept={accept} multiple={multiple} disabled={disabled} onChange={e=>{select(Array.from(e.target.files||[]));e.target.value='';}}/>
    <button type="button" disabled={disabled} className={`dropzone ${dragging?'dragging':''}`} onClick={()=>input.current?.click()} onDragOver={e=>{e.preventDefault();if(!disabled)setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);if(!disabled)select(Array.from(e.dataTransfer.files));}}>
      <span className="upload-icon"><CloudUpload size={25}/></span><strong>{resolvedLabel}</strong><span>{resolvedDescription}</span><span className="dropzone-formats">{accept.split(',').filter(v=>v.startsWith('.')).join(' · ').toUpperCase().replaceAll('.','')} · {isDe?'BIS ZU 20 MB PRO DATEI':'UP TO 20 MB PER FILE'}</span>
    </button>
    {error && <p className="field-error" role="alert">{error}</p>}
    {files.length>0 && <ul className="selected-files">{files.map((file,index)=><li key={`${file.name}-${index}`}><FileText size={18}/><span><strong>{file.name}</strong><small>{(file.size/1024).toFixed(1)} KB</small></span><button className="icon-button" type="button" disabled={disabled} aria-label={isDe?`${file.name} entfernen`:`Remove ${file.name}`} onClick={()=>onFiles(files.filter((_,i)=>i!==index))}><X size={16}/></button></li>)}</ul>}
  </div>;
}