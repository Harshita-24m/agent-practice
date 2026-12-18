// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Shogo Technologies, Inc.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, FileText, Search, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/cn'

type SearchResult = {
  id: string
  title: string
  category: string
  tags: string[]
  snippet: string
  score: number | null
  updatedAt: string
}

type SearchResponse = {
  query: string
  terms: string[]
  total: number
  totalDocuments: number
  took: number
  facets: { category: string; count: number }[]
  results: SearchResult[]
}

const DEBOUNCE_MS = 220

function Highlight({ text, terms }: { text: string; terms: string[] }) {
  const parts = useMemo(() => {
    const clean = terms.filter((t) => t.length > 0)
    if (clean.length === 0) return null
    const escaped = clean.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    const re = new RegExp(`(${escaped.join('|')})`, 'gi')
    const lower = new Set(clean.map((t) => t.toLowerCase()))
    return { chunks: text.split(re), lower }
  }, [text, terms])

  if (!parts) return <>{text}</>

  return (
    <>
      {parts.chunks.map((chunk, i) =>
        parts.lower.has(chunk.toLowerCase()) ? (
          <mark key={i} className="rounded-sm bg-primary/15 px-0.5 text-foreground">
            {chunk}
          </mark>
        ) : (
          <span key={i}>{chunk}</span>
        ),
      )}
    </>
  )
}

function ResultSkeleton() {
  return (
    <Card className="space-y-3 p-4">
      <Skeleton className="h-5 w-2/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
    </Card>
  )
}

export function DocumentSearch() {
  const [input, setInput] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [data, setData] = useState<SearchResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable
      if (event.key === '/' && !typing) {
        event.preventDefault()
        inputRef.current?.focus()
      }
      if (event.key === 'Escape' && typing) {
        setInput('')
        inputRef.current?.blur()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const handle = setTimeout(async () => {
      setLoading(true)
      const params = new URLSearchParams()
      if (input.trim()) params.set('q', input.trim())
      if (category) params.set('category', category)
      try {
        const res = await fetch(`/api/search?${params.toString()}`, { signal: controller.signal })
        const body = await res.json().catch(() => ({}))
        if (!res.ok) {
          setError(body.error ?? `Search failed (HTTP ${res.status})`)
          setData(null)
          return
        }
        setError(null)
        setData(body as SearchResponse)
      } catch (err) {
        if ((err as Error).name === 'AbortError') return
        setError('Could not reach the search service. Check your connection and try again.')
        setData(null)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, DEBOUNCE_MS)

    return () => {
      clearTimeout(handle)
      controller.abort()
    }
  }, [input, category])

  const clearQuery = useCallback(() => {
    setInput('')
    inputRef.current?.focus()
  }, [])

  const terms = data?.terms ?? []
  const hasQuery = input.trim().length > 0

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Docs Search</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {data ? `${data.totalDocuments} documents indexed` : 'Loading the index…'}
          </p>
        </header>

        <div className="sticky top-0 z-10 -mx-4 mb-4 bg-background/95 px-4 pb-3 pt-1 backdrop-blur sm:-mx-6 sm:px-6">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Search documents…"
              aria-label="Search documents"
              className="h-11 pl-9 pr-20 text-base"
              autoComplete="off"
              spellCheck={false}
            />
            {input.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearQuery}
                className="absolute right-1 top-1/2 h-8 -translate-y-1/2 px-2 text-muted-foreground"
                aria-label="Clear search"
              >
                <X className="size-4" />
              </Button>
            )}
            {input.length === 0 && (
              <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground sm:block">
                /
              </kbd>
            )}
          </div>

          {data && data.facets.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCategory(null)}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs transition-colors',
                  category === null
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border text-muted-foreground hover:bg-muted',
                )}
              >
                All
              </button>
              {data.facets.map((facet) => (
                <button
                  key={facet.category}
                  type="button"
                  onClick={() => setCategory(category === facet.category ? null : facet.category)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs transition-colors',
                    category === facet.category
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border text-muted-foreground hover:bg-muted',
                  )}
                >
                  {facet.category}
                  <span className="ml-1 opacity-60">{facet.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <p className="sr-only" aria-live="polite">
          {loading
            ? 'Searching…'
            : data
              ? `${data.total} ${data.total === 1 ? 'result' : 'results'} found`
              : ''}
        </p>

        {error && (
          <Card className="mb-4 flex items-start gap-3 border-destructive/40 bg-destructive/5 p-4">
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
            <div>
              <p className="text-sm font-medium">Search is unavailable</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{error}</p>
            </div>
          </Card>
        )}

        {data && !loading && !error && (
          <p className="mb-3 text-xs text-muted-foreground">
            {hasQuery ? (
              <>
                <span className="font-medium text-foreground">{data.total}</span>{' '}
                {data.total === 1 ? 'result' : 'results'} for “{data.query}”
                {category ? ` in ${category}` : ''} · {data.took} ms
              </>
            ) : (
              <>
                {data.total} {category ?? 'documents'} · sorted by most recent
              </>
            )}
          </p>
        )}

        {loading && !data && (
          <div className="space-y-3">
            <ResultSkeleton />
            <ResultSkeleton />
            <ResultSkeleton />
          </div>
        )}

        {data && data.results.length === 0 && !error && (
          <Card className="flex flex-col items-center gap-2 p-10 text-center">
            <FileText className="size-8 text-muted-foreground" />
            <p className="font-medium">No documents matched</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              {category
                ? `Nothing in ${category} matches “${data.query}”. Try removing the category filter.`
                : `Nothing matches “${data.query}”. Every word in the query must appear in a document — try fewer words.`}
            </p>
            {category && (
              <Button variant="outline" size="sm" className="mt-2" onClick={() => setCategory(null)}>
                Clear category filter
              </Button>
            )}
          </Card>
        )}

        {data && data.results.length > 0 && (
          <ul className={cn('space-y-3 transition-opacity', loading && 'opacity-60')}>
            {data.results.map((result) => (
              <li key={result.id}>
                <Card className="p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="capitalize">
                      {result.category}
                    </Badge>
                    {result.score !== null && (
                      <span className="text-[11px] text-muted-foreground">score {result.score}</span>
                    )}
                  </div>
                  <h2 className="mt-2 text-base font-semibold leading-snug">
                    <Highlight text={result.title} terms={terms} />
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    <Highlight text={result.snippet} terms={terms} />
                  </p>
                  {result.tags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {result.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

export default DocumentSearch
