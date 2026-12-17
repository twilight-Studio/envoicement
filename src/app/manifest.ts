import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Envoicement · Invoice Workspace',
    short_name: 'Envoicement',
    description: 'Create, convert, check, and render electronic invoices in one thoughtful workspace.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#f8f3e9',
    theme_color: '#3e0f2f',
    categories: ['business', 'finance', 'productivity'],
    icons: [
      {
        src: '/icons/icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'Create invoice',
        short_name: 'Create',
        description: 'Start a new e-invoice from scratch',
        url: '/create',
        icons: [{ src: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Convert PDF',
        short_name: 'Convert',
        description: 'Convert a PDF invoice into an e-invoice',
        url: '/convert',
        icons: [{ src: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Check invoice',
        short_name: 'Check',
        description: 'Validate a PDF or XML invoice',
        url: '/validate',
        icons: [{ src: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'XML to PDF',
        short_name: 'Render',
        description: 'Turn structured invoice XML into a readable PDF',
        url: '/render',
        icons: [{ src: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}
