// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Shogo Technologies, Inc.
/**
 * Custom API Routes
 *
 * Mounted at /api/* alongside the generated CRUD routes. This file holds the
 * search endpoint for the document search app.
 */

import { Hono } from 'hono'
import { prisma } from './src/lib/db'

const app = new Hono()

const TITLE_WEIGHT = 10
const TAG_WEIGHT = 6
const BODY_WEIGHT = 2
const BODY_OCCURRENCE_CAP = 5
const PHRASE_BONUS = 20
const RECENCY_MAX = 3
const SNIPPET_RADIUS = 70
const SNIPPET_LENGTH = 240
const MAX_TERMS = 8

function tokenize(q: string): string[] {
  const seen = new Set<string>()
  for (const raw of q.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length > 0) seen.add(raw)
    if (seen.size >= MAX_TERMS) break
  }
  return [...seen]
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0
  let count = 0
  let idx = haystack.indexOf(needle)
  while (idx !== -1) {
    count++
    idx = haystack.indexOf(needle, idx + needle.length)
  }
  return count
}

type DocRow = {
  id: string
  title: string
  body: string
  category: string
  tags: string
  updatedAt: Date
}

function scoreDocument(doc: DocRow, terms: string[], phrase: string): number {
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

  const ageDays = (Date.now() - doc.updatedAt.getTime()) / 86_400_000
  score += Math.max(0, RECENCY_MAX - ageDays * (RECENCY_MAX / 90))

  return score
}

function makeSnippet(body: string, terms: string[]): string {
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

function toResult(doc: DocRow, terms: string[], phrase: string) {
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

app.get('/search', async (c) => {
  const started = Date.now()
  const rawQuery = (c.req.query('q') ?? '').trim()
  const category = (c.req.query('category') ?? '').trim()
  const limitParam = Number(c.req.query('limit') ?? 30)
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(Math.trunc(limitParam), 1), 100) : 30

  try {
    const terms = tokenize(rawQuery)
    const phrase = rawQuery.toLowerCase()
    const categoryFilter = category ? [{ category }] : []

    const [facetsRaw, totalDocuments] = await Promise.all([
      prisma.document.groupBy({ by: ['category'], _count: { _all: true } }),
      prisma.document.count(),
    ])
    const facets = facetsRaw
      .map((row) => ({ category: row.category, count: row._count._all }))
      .sort((a, b) => b.count - a.count)

    if (terms.length === 0) {
      const where = category ? { category } : {}
      const [docs, total] = await Promise.all([
        prisma.document.findMany({ where, orderBy: { updatedAt: 'desc' }, take: limit }),
        prisma.document.count({ where }),
      ])
      return c.json({
        query: rawQuery,
        terms: [],
        total,
        totalDocuments,
        took: Date.now() - started,
        facets,
        results: docs.map((doc) => ({
          ...toResult(doc, [], ''),
          score: null,
        })),
      })
    }

    const termWhere = terms.map((term) => ({
      OR: [
        { title: { contains: term } },
        { body: { contains: term } },
        { tags: { contains: term } },
      ],
    }))

    const candidates = await prisma.document.findMany({
      where: { AND: [...termWhere, ...categoryFilter] },
      take: 500,
    })

    const ranked = candidates
      .map((doc) => ({ doc, score: scoreDocument(doc, terms, phrase) }))
      .sort((a, b) => b.score - a.score || b.doc.updatedAt.getTime() - a.doc.updatedAt.getTime())

    return c.json({
      query: rawQuery,
      terms,
      total: ranked.length,
      totalDocuments,
      took: Date.now() - started,
      facets,
      results: ranked.slice(0, limit).map(({ doc }) => toResult(doc, terms, phrase)),
    })
  } catch (err) {
    console.error('search failed:', err)
    return c.json({ error: 'Search failed on the server. Check the server logs.' }, 500)
  }
})

export default app
