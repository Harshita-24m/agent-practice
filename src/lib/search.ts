// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Shogo Technologies, Inc.
/**
 * Pure ranking and snippet helpers for the search endpoint.
 *
 * Kept free of Prisma and Hono so they can be unit tested without a database.
 * `custom-routes.ts` imports these; behaviour is unchanged from the original
 * inline implementation.
 */

export const TITLE_WEIGHT = 10
export const TAG_WEIGHT = 6
export const BODY_WEIGHT = 2
export const BODY_OCCURRENCE_CAP = 5
export const PHRASE_BONUS = 20
export const RECENCY_MAX = 3
export const RECENCY_WINDOW_DAYS = 90
export const SNIPPET_RADIUS = 70
export const SNIPPET_LENGTH = 240
export const MAX_TERMS = 8

const MS_PER_DAY = 86_400_000

export type DocRow = {
  id: string
  title: string
  body: string
  category: string
  tags: string
  updatedAt: Date
}

export type SearchResult = {
  id: string
  title: string
  category: string
  tags: string[]
  snippet: string
  score: number | null
  updatedAt: string
}

export function tokenize(q: string): string[] {
  const seen = new Set<string>()
  for (const raw of q.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length > 0) seen.add(raw)
    if (seen.size >= MAX_TERMS) break
  }
  return [...seen]
}

export function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0
  let count = 0
  let idx = haystack.indexOf(needle)
  while (idx !== -1) {
    count++
    idx = haystack.indexOf(needle, idx + needle.length)
  }
  return count
}

export function scoreDocument(
  doc: DocRow,
  terms: string[],
  phrase: string,
  now: number = Date.now(),
): number {
  const title = doc.title.toLowerCase()
  const tags = doc.tags.toLowerCase()
  const body = doc.body.toLowerCase()
  let score = 0

  for (const term of terms) {
    const titleHits = countOccurrences(title, term)
    if (titleHits > 0) score += TITLE_WEIGHT + 4 * Math.min(titleHits - 1, 2)
    if (tags.includes(term)) score += TAG_WEIGHT
    score += BODY_WEIGHT * Math.min(countOccurrences(body, term), BODY_OCCURRENCE_CAP)
  }

  if (phrase.length > 1 && title.includes(phrase)) score += PHRASE_BONUS

  const ageDays = (now - doc.updatedAt.getTime()) / MS_PER_DAY
  score += Math.max(0, RECENCY_MAX - ageDays * (RECENCY_MAX / RECENCY_WINDOW_DAYS))

  return score
}

export function makeSnippet(body: string, terms: string[]): string {
  const lower = body.toLowerCase()
  let idx = -1
  for (const term of terms) {
    const i = lower.indexOf(term)
    if (i !== -1 && (idx === -1 || i < idx)) idx = i
  }
  const start = idx === -1 ? 0 : Math.max(0, idx - SNIPPET_RADIUS)
  const end = Math.min(body.length, start + SNIPPET_LENGTH)
  const slice = body.slice(start, end).trim()
  const prefix = start > 0 ? '…' : ''
  const suffix = end < body.length ? '…' : ''
  return `${prefix}${slice}${suffix}`
}

export function toResult(doc: DocRow, terms: string[], phrase: string): SearchResult {
  return {
    id: doc.id,
    title: doc.title,
    category: doc.category,
    tags: doc.tags ? doc.tags.split(' ').filter(Boolean) : [],
    snippet: makeSnippet(doc.body, terms),
    score: Math.round(scoreDocument(doc, terms, phrase) * 10) / 10,
    updatedAt: doc.updatedAt.toISOString(),
  }
}
