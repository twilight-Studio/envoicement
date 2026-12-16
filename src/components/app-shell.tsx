'use client';

import {useState,type ReactNode} from 'react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {Menu,RefreshCw,X} from 'lucide-react';
import {useWorkspace} from './workspace-provider';

const navigation=[
  {href:'/',label:'Home'},
  {href:'/create',label:'Create'},
  {href:'/convert',label:'Convert'},
  {href:'/validate',label:'Check'},
  {href:'/render',label:'XML to PDF'},
];

export function AppShell({children}:{children:ReactNode}) {
  const pathname=usePathname();
  const [menuOpen,setMenuOpen]=useState(false);
  const {connection,recheckConnection}=useWorkspace();
  return <div className="app-shell simple-shell">
    <a href="#main-content" className="skip-link">Skip to content</a>
    <header className="simple-header">
      <div className="simple-header-inner">
        <Link href="/" className="simple-brand" onClick={()=>setMenuOpen(false)} aria-label="Envoicement home"><span className="simple-brand-initial" aria-hidden="true">E</span><span className="simple-brand-name">nvoicement</span></Link>
        <nav className={`simple-nav ${menuOpen?'simple-nav-open':''}`} aria-label="Main navigation">
          {navigation.map(({href,label})=><Link key={href} href={href} className={`simple-nav-link ${pathname===href?'active':''}`} aria-current={pathname===href?'page':undefined} onClick={()=>setMenuOpen(false)}>{label}</Link>)}
        </nav>
        <div className="simple-header-actions">
          <button className={`connection-status ${connection}`} onClick={recheckConnection} title="Check service connection"><span/>{connection==='online'?'Connected':connection==='checking'?'Connecting':'Offline'}<RefreshCw size={13} className={connection==='checking'?'spin':''}/></button>
          <button type="button" className="simple-menu-button" aria-label={menuOpen?'Close menu':'Open menu'} aria-expanded={menuOpen} onClick={()=>setMenuOpen(value=>!value)}>{menuOpen?<X size={23}/>:<Menu size={23}/>}</button>
        </div>
      </div>
    </header>
    <main id="main-content" tabIndex={-1}>{children}</main>
  </div>;
}
