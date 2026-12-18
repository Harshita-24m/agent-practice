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
import { scoreDocument, toResult, tokenize } from './src/lib/search'

const app = new Hono()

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
