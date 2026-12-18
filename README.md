# agent-practice

A small document search app: a 24-article engineering knowledge base with ranked, highlighted search.

## What's here

| Path | What it does |
| --- | --- |
| `prisma/schema.prisma` | `Document` model — title, body, category, tags, timestamps |
| `scripts/seed.ts` | Seeds the 24 documents (idempotent by title) |
| `custom-routes.ts` | `GET /api/search?q=&category=&limit=` — ranking, snippets, facets |
| `src/components/DocumentSearch.tsx` | The UI: debounced search, category chips, term highlighting |
| `src/App.tsx` | Mounts the search component |

## How search works

- Matching is **AND across terms** — every word in the query must appear in the title, body, or tags of a document for it to match at all.
- Ranking: title hit 10 pts, tag hit 6 pts, body hit 2 pts per occurrence (capped at 5), +20 for an exact phrase in the title, plus a small recency tiebreaker.
- Snippets are cut server-side around the first matching term; the UI highlights the query terms client-side.
- An empty `q` is browse mode: all documents, newest first.
- `category` narrows results; `facets` in the response gives the counts per category.

## Running it

This source lives inside a Shogo project that supplies the surrounding scaffold
(shadcn UI primitives, the generated Prisma client, the Hono server entry, config).

```sh
bun install
DATABASE_URL=file:./prisma/dev.db bun run scripts/seed.ts
# then start the app; GET /api/search?q=deploy should return 4 results
```
