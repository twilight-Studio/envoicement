import type { Metadata, Viewport } from 'next';
import {WorkspaceProvider} from '@/components/workspace-provider';
import {AppShell} from '@/components/app-shell';
import {PwaRegister} from '@/components/pwa-register';
import './globals.css';
import './studio.css';

export const viewport: Viewport = {
  themeColor: '#3e0f2f',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata:Metadata = {
  title:{default:'Envoicement · Rechnungs-Workspace',template:'%s · Envoicement'},
  description:'Elektronische Rechnungen in einem durchdachten Workspace erstellen, konvertieren, prüfen und als PDF darstellen.',
  applicationName:'Envoicement',
  other:{
    google:'notranslate',
  },
  appleWebApp:{
    capable:true,
    title:'Envoicement',
    statusBarStyle:'black-translucent',
  },
  icons:{
    icon:[
      {url:'/icon.svg',type:'image/svg+xml'},
      {url:'/icons/icon-192x192.png',sizes:'192x192',type:'image/png'},
      {url:'/icons/icon-512x512.png',sizes:'512x512',type:'image/png'},
    ],
    apple:[
      {url:'/icons/apple-touch-icon.png',sizes:'180x180',type:'image/png'},
    ],
  },
};

export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="de" data-scroll-behavior="smooth"><body><PwaRegister/><WorkspaceProvider><AppShell>{children}</AppShell></WorkspaceProvider></body></html>;
}
