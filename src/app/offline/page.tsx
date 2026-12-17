import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Offline',
  description: 'You are currently offline.',
};

export default function OfflinePage() {
  return (
    <section className="page-section">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Connection</span>
          <h1>You are offline.</h1>
          <p className="page-description">
            The invoice workspace shell is installed, but this page or the invoice backend needs an active network connection.
          </p>
        </div>
      </div>

      <div className="card" style={{ padding: '28px', maxWidth: '640px' }}>
        <p style={{ marginTop: 0, lineHeight: 1.6 }}>
          Check your connection and reload, or return to a cached workspace route.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginTop: '20px' }}>
          <Link href="/" className="button button-primary">
            Return home
          </Link>
          <Link href="/create" className="button button-secondary">
            Open Create workspace
          </Link>
        </div>
      </div>
    </section>
  );
}
