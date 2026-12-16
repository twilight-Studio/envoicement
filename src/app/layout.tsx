import type { Metadata } from 'next';
import {WorkspaceProvider} from '@/components/workspace-provider';
import {AppShell} from '@/components/app-shell';
import './globals.css';
import './studio.css';

export const metadata:Metadata = {title:{default:'Envoicement · Invoice workspace',template:'%s · Envoicement'},description:'Create, convert, and check electronic invoices in one thoughtful workspace.'};
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="en" data-scroll-behavior="smooth"><body><WorkspaceProvider><AppShell>{children}</AppShell></WorkspaceProvider></body></html>;
}
