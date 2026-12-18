# agent-practice — document search

A small search app: 24 seeded knowledge-base articles, ranked search with
server-built snippets, category facets, and term highlighting in the UI.

## Commands

| Task | Command | Notes |
| --- | --- | --- |
| Install | `bun install` | `bun.lock` is committed; do not switch to npm/pnpm |
| Dev, full stack | `bun run dev:full` | API on :3001 + Vite on :3000, `/api` proxied |
| Dev, client only | `bun run dev` | Vite only — needs the API running |
| Dev, API only | `bun run dev:server` | `bun --watch server.tsx` |
| Build | `bun run build` | Vite → `dist/`, target esnext, unminified |
| Start (prod) | `bun run start` | Serves `dist/` and `/api` from one process |
| Typecheck | `bun x tsc --noEmit` | The only static check that exists |
| Test | `bun test` | Bun's built-in runner. **Currently runs 0 tests** |
| Seed data | `DATABASE_URL=file:./prisma/dev.db bun run scripts/seed.ts` | Idempotent by title |
| Regenerate | `bun run generate` | Runs automatically when the schema changes |
| DB push / studio | `bun run db:push` / `bun run db:studio` | |

**There is no linter or formatter configured.** Do not add ESLint, Prettier, or
Biome without agreeing on one first — `bun x tsc --noEmit` is the gate.

**Inside the Shogo runtime, do not start dev servers.** The runtime already owns
the preview (`vite build --watch`) and the API process, and it sets `PORT` and
`DATABASE_URL` itself. To force a rebuild:
`curl -s -X POST http://localhost:$RUNTIME_PORT/preview/rebuild`.
Build errors go to `.shogo/logs/build.log`.

## Layout

| Path | What it is |
| --- | --- |
| `src/App.tsx` | Root component. Currently renders `<DocumentSearch />` |
| `src/main.tsx` | React entry point |
| `src/components/DocumentSearch.tsx` | The search UI — the app's only feature component |
| `src/components/ui/` | Vendored shadcn primitives. Treat as third-party: don't hand-edit |
| `src/lib/cn.ts` | `cn()` — clsx + tailwind-merge. Vendored, no license header |
| `src/lib/db.ts` | Prisma singleton (`prisma`). **Server-side only** |
| `src/generated/` | Generated: Prisma client, CRUD routes, hooks, types, API client |
| `custom-routes.ts` | Hand-written API routes, mounted at `/api/*`. Never regenerated |
| `server.tsx` | Generated Hono server. Do not edit |
| `prisma/schema.prisma` | Source of truth for models; `prisma/dev.db` is the local SQLite file |
| `prisma.config.ts` | Database URL: `process.env.DATABASE_URL ?? 'file:./dev.db'` |
| `scripts/seed.ts` | Seeds the 24 documents. `scripts/generate.ts` wraps the generator |
| `dist/` | Build output — gitignored |
| `.shogo/` | Runtime logs (`build.log`) |
| `shogo.config.json` | Generator config: what goes to `src/generated`, server settings |

Never edit `src/generated/**` or `server.tsx` — both are regenerated. New
non-CRUD endpoints go in `custom-routes.ts`.

## Conventions

**Naming**
- React components: PascalCase files, named **and** default export
  (`export function DocumentSearch` + `export default DocumentSearch`).
- `src/components/ui/*`: kebab-case, vendored — match shadcn, don't rename.
- Functions/variables camelCase; types PascalCase (`DocRow`, `SearchResponse`).
- Tuning values are module-level `SCREAMING_SNAKE_CASE` constants
  (`TITLE_WEIGHT`, `MAX_TERMS`, `SNIPPET_RADIUS`) — never inline magic numbers.

**Imports**
- `@/…` for anything under `src/` (alias in `tsconfig.json` + `vite.config.ts`).
- Relative paths from root-level server files: `import { prisma } from './src/lib/db'`.
- `cn()` lives in `@/lib/cn`. `components.json` claims `@/lib/utils` — that file
  does not exist; the alias is stale.

**Error handling**
- Server: wrap the handler in `try/catch`; log with context
  (`console.error('search failed:', err)`); return a sentence, never the
  exception — `c.json({ error: 'Search failed on the server.' }, 500)`.
- Client: check `res.ok`, then surface the server's own message —
  ``setError(body.error ?? `Search failed (HTTP ${res.status})`)``. Never a bare
  "Failed to load". Swallow `AbortError` silently (superseded request).

**Data**
- Import the singleton: `import { prisma } from '@/lib/db'`.
- Never import `@/lib/db`, `@prisma/client`, or anything server-only into
  `src/components/**` — that code ships to the browser.
- Schema changes: **append** a model to `prisma/schema.prisma`. Never touch the
  `// SHOGO:CUSTOM prisma-header` block, never add `url = env(...)` to
  `datasource db` (Prisma 7 — the URL is in `prisma.config.ts`), keep
  `provider = "prisma-client"`.

**UI**
- shadcn components only (`@/components/ui/*`), `lucide-react` for icons. No raw
  `<input>`/`<select>`/`<table>`, no `window.alert`/`confirm`.
- Mobile-first by default: `px-4 sm:px-6`, `text-2xl sm:text-3xl`, and no bare
  `grid-cols-3` — it must survive a 390px viewport.

**Files**
- Every hand-written source file starts with the two-line header:
  `// SPDX-License-Identifier: Apache-2.0` /
  `// Copyright (C) 2026 Shogo Technologies, Inc.`
- Comments explain intent, never narrate the code.

## Tests

No tests exist yet — `bun test` reports `No tests found!`. When adding them:

- `bun test`, files co-located with the code as `<module>.test.ts`.
- Prefer pure functions: the scoring helpers in `custom-routes.ts`
  (`scoreDocument`, `makeSnippet`, `tokenize`, `countOccurrences`) are the right
  first targets — they are currently module-private and need exporting to be
  testable.
- Tests must clean up their own data and never leave rows behind.
- Never call a paid or rate-limited provider from a test — mock it.
- `scripts/` is outside `tsconfig.json`'s `include`, so `tsc --noEmit` does not
  check it. Keep testable logic in `src/`, not `scripts/`.

## Rules

1. **Work on a branch. Never push to `main`.** Open a PR; a person merges.
2. **Ask before any push.** Pushing is an outward-facing action: confirm the
   branch, the files, and the remote before running it.
3. **Before opening a PR:** `bun x tsc --noEmit` must be clean and `bun test`
   must pass. A green build alone proves nothing — Vite transpiles without
   typechecking.
4. **Never commit secrets.** `.env*` is gitignored; keys live in the environment
   and are read server-side (`process.env`), never in `src/**`, which ships to
   the browser. Never commit `prisma/dev.db`.
5. **Never edit generated files** (`src/generated/**`, `server.tsx`). Custom
   routes go in `custom-routes.ts`.
6. **Never import server-only modules into browser code.**
7. **Don't add a linter, formatter, or test framework** without agreement — none
   is configured today.
