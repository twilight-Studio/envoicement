'use client';

import Link from 'next/link';
import { useLocale } from '@/components/workspace-provider';

export default function NotFound() {
  const locale = useLocale();
  const isDe = locale === 'de';
  return (
    <div className="empty-state">
      <p className="eyebrow">404</p>
      <h1>{isDe ? 'Diese Seite existiert nicht.' : 'This page has moved.'}</h1>
      <p>{isDe ? 'Kehren Sie zurück zum Rechnungs-Workspace.' : 'Head back to your invoice workspace.'}</p>
      <Link className="button button-primary" href="/">
        {isDe ? 'Zur Startseite' : 'Back to overview'}
      </Link>
    </div>
  );
}
