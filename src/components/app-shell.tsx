'use client';

import {useState,type ReactNode} from 'react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {Menu,RefreshCw,X} from 'lucide-react';
import {useWorkspace} from './workspace-provider';

const navigation=[
  {href:'/',label:{de:'Startseite',en:'Home'}},
  {href:'/create',label:{de:'Erstellen',en:'Create'}},
  {href:'/convert',label:{de:'Konvertieren',en:'Convert'}},
  {href:'/validate',label:{de:'Prüfen',en:'Check'}},
  {href:'/render',label:{de:'XML zu PDF',en:'XML to PDF'}},
];

export function AppShell({children}:{children:ReactNode}) {
  const pathname=usePathname();
  const [menuOpen,setMenuOpen]=useState(false);
  const {connection,recheckConnection,locale,setLocale}=useWorkspace();
  const isDe = locale === 'de';
  return <div className="app-shell simple-shell">
    <a href="#main-content" className="skip-link">{isDe?'Zum Inhalt springen':'Skip to content'}</a>
    <header className="simple-header">
      <div className="simple-header-inner">
        <Link href="/" className="simple-brand notranslate" translate="no" onClick={()=>setMenuOpen(false)} aria-label={isDe?'Envoicement Startseite':'Envoicement home'}><span className="simple-brand-initial" aria-hidden="true">E</span><span className="simple-brand-name">nvoicement</span></Link>
        <nav className={`simple-nav ${menuOpen?'simple-nav-open':''}`} aria-label={isDe?'Hauptnavigation':'Main navigation'}>
          {navigation.map(({href,label})=><Link key={href} href={href} className={`simple-nav-link ${pathname===href?'active':''}`} aria-current={pathname===href?'page':undefined} onClick={()=>setMenuOpen(false)}>{label[locale]}</Link>)}
        </nav>
        <div className="simple-header-actions">
          <div className="locale-switch" role="group" aria-label={isDe?'Sprache wählen':'Choose language'}>
            <button type="button" className={locale==='de'?'active':''} aria-pressed={locale==='de'} onClick={()=>setLocale('de')}>DE</button>
            <button type="button" className={locale==='en'?'active':''} aria-pressed={locale==='en'} onClick={()=>setLocale('en')}>EN</button>
          </div>
          <button className={`connection-status ${connection}`} onClick={recheckConnection} title={isDe?'Dienstverbindung prüfen':'Check service connection'}><span/>{connection==='online'?(isDe?'Verbunden':'Connected'):connection==='checking'?(isDe?'Verbindet':'Connecting'):'Offline'}<RefreshCw size={13} className={connection==='checking'?'spin':''}/></button>
          <button type="button" className="simple-menu-button" aria-label={menuOpen?(isDe?'Menü schließen':'Close menu'):(isDe?'Menü öffnen':'Open menu')} aria-expanded={menuOpen} onClick={()=>setMenuOpen(value=>!value)}>{menuOpen?<X size={23}/>:<Menu size={23}/>}</button>
        </div>
      </div>
    </header>
    <main id="main-content" tabIndex={-1}>{children}</main>
  </div>;
}
