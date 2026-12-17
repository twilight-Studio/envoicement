'use client';

import Link from 'next/link';
import { useLocale } from '@/components/workspace-provider';

export default function OfflinePage() {
  const locale = useLocale();
  const isDe = locale === 'de';
  return (
    <section className="page-section">
      <div className="page-heading">
        <div>
          <span className="eyebrow">{isDe ? 'Verbindung' : 'Connection'}</span>
          <h1>{isDe ? 'Sie sind offline.' : 'You are offline.'}</h1>
          <p className="page-description">
            {isDe
              ? 'Die App-Oberfläche ist installiert, aber diese Seite oder der Rechnungsdienst benötigt eine aktive Internetverbindung.'
              : 'The invoice workspace shell is installed, but this page or the invoice backend needs an active network connection.'}
          </p>
        </div>
      </div>

      <div className="card" style={{ padding: '28px', maxWidth: '640px' }}>
        <p style={{ marginTop: 0, lineHeight: 1.6 }}>
          {isDe
            ? 'Prüfen Sie Ihre Verbindung und laden Sie die Seite neu, oder öffnen Sie eine zwischengespeicherte Ansicht.'
            : 'Check your connection and reload, or return to a cached workspace route.'}
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginTop: '20px' }}>
          <Link href="/" className="button button-primary">
            {isDe ? 'Zur Startseite' : 'Return home'}
          </Link>
          <Link href="/create" className="button button-secondary">
            {isDe ? 'Erstellen öffnen' : 'Open Create workspace'}
          </Link>
        </div>
      </div>
    </section>
  );
}
