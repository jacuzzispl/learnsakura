# Sakura — Japanese Kanji & Vocabulary SRS Studio (JLPT N5–N1)

A full-stack Japanese kanji and vocabulary spaced repetition studio featuring a 3D Three.js curriculum tree, progressive vocabulary unlocking, authentic KanjiVG stroke-order playback, and a deterministic client-side handwriting recognition engine.

## Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Three.js (`OrbitControls`), `vite-plugin-pwa`
- **Backend:** Express (`server.ts`), Zod validation, `ts-fsrs` (FSRS algorithm)
- **Database & ORM:** Cloud SQL (PostgreSQL) + Drizzle ORM
- **Authentication:** Firebase Authentication (Google Sign-In) with server-side ID token verification
- **Payments:** Stripe Checkout (£2/mo & £20 lifetime), Webhooks, and Customer Portal

## Setup & Local Commands

```bash
# Install dependencies
npm install

# Run unit tests (handwriting matcher)
npm test

# Seed curriculum data (kanji, JMdict vocabulary, Tatoeba sentences)
npm run db:seed

# Start full-stack development server (port 3000)
npm run dev

# Type-check and build production bundle
npm run lint
npm run build
```

## Environment Variables

See `.env.example` for optional Stripe billing configuration (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_LIFETIME`). Cloud SQL (`SQL_*`) and `APP_URL` are injected automatically by the AI Studio runtime.

## Attribution

- Stroke paths derived from **KanjiVG** (CC BY-SA 3.0).
- Dictionary meanings, readings, and example sentences derived from **KanjiDic2**, **JMdict**, and **Tatoeba**.
- JLPT level assignments follow curated community lists, as no official JLPT kanji list is published.
