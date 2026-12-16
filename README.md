# Envoicement invoice workspace

A Next.js web app for the completed Invoice Backend API. It covers invoice creation with a visual PDF editor and structured form, PDF inspection and conversion, single and batch validation, read-only source views and attachments, and XML-to-PDF rendering.

## Run

```sh
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. Set `INVOICE_API_URL` in `.env.local` to the backend origin. The current local configuration targets `http://192.168.0.141:8000`, as provided for this project. Next.js proxies `/api/backend/*` to that service, so the browser uses one origin. The backend must be reachable from the machine running Next.js.

## Checks

```sh
npm run typecheck
npm run lint
npm run build
```

The source backend handoff is copied to `docs/backend/` and synthetic fixtures are in `public/examples/`. The connection indicator in the app header checks the configured backend through the Next.js proxy.

The app sends invoice data to the configured backend when you preview, inspect, validate, convert, or export. The draft and uploaded `File` objects stay in browser memory during the active session; refreshing clears them. The session activity list is also in memory. A saved download is the durable result.

## Main files

- `src/lib/invoice-api.ts` — the supplied typed backend client.
- `src/app/api/backend/[...path]/route.ts` — the same-origin server proxy.
- `src/components/invoice-editor.tsx` — shared draft, PDF editing, totals, and export.
- `src/components/conversion-workspace.tsx` — PDF review and conversion.
- `src/components/validation-workspace.tsx` — validation, batch results, and reading.
- `src/components/rendering-workspace.tsx` — XML-to-PDF and batch report.
