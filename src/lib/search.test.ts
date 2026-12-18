// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Shogo Technologies, Inc.
import { describe, expect, test } from 'bun:test'
import {
  BODY_WEIGHT,
  MAX_TERMS,
  PHRASE_BONUS,
  RECENCY_MAX,
  TAG_WEIGHT,
  TITLE_WEIGHT,
  countOccurrences,
  makeSnippet,
  scoreDocument,
  tokenize,
  type DocRow,
} from './search'

const DAY = 86_400_000
const NOW = Date.UTC(2026, 11, 18, 12, 0, 0)

function doc(overrides: Partial<DocRow> = {}): DocRow {
  return {
    id: 'doc-1',
    title: 'Untitled',
    body: '',
    category: 'guides',
    tags: '',
    updatedAt: new Date(NOW),
    ...overrides,
  }
}

describe('tokenize', () => {
  test('lowercases and splits on non-alphanumeric characters', () => {
    expect(tokenize('Deploy ROLLBACK')).toEqual(['deploy', 'rollback'])
  })

  test('splits hyphenated words into separate terms', () => {
    expect(tokenize('on-call')).toEqual(['on', 'call'])
  })

  test('deduplicates repeated terms', () => {
    expect(tokenize('a a b')).toEqual(['a', 'b'])
  })

  test('drops empty tokens from whitespace and punctuation', () => {
    expect(tokenize('   ')).toEqual([])
    expect(tokenize('')).toEqual([])
    expect(tokenize(' -- ')).toEqual([])
  })

  test('caps the number of terms', () => {
    const result = tokenize('t1 t2 t3 t4 t5 t6 t7 t8 t9 t10')
    expect(result).toHaveLength(MAX_TERMS)
    expect(result).toEqual(['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8'])
  })
})

describe('countOccurrences', () => {
  test('counts non-overlapping matches', () => {
    expect(countOccurrences('aaaa', 'aa')).toBe(2)
    expect(countOccurrences('aaaaa', 'a')).toBe(5)
  })

  test('returns 0 when the needle is absent', () => {
    expect(countOccurrences('abc', 'x')).toBe(0)
  })

  test('returns 0 for an empty needle', () => {
    expect(countOccurrences('abc', '')).toBe(0)
  })

  test('is case-sensitive — callers lowercase both sides', () => {
    expect(countOccurrences('Deploy deploy', 'deploy')).toBe(1)
  })
})

describe('scoreDocument — field weights', () => {
  test('a title hit is worth the title weight plus the recency bonus', () => {
    expect(scoreDocument(doc({ title: 'deploy rollback' }), ['deploy'], '', NOW)).toBe(
      TITLE_WEIGHT + RECENCY_MAX,
    )
  })

  test('a tag hit is worth the tag weight', () => {
    expect(scoreDocument(doc({ title: 'nothing', tags: 'deploy' }), ['deploy'], '', NOW)).toBe(
      TAG_WEIGHT + RECENCY_MAX,
    )
  })

  test('a single body hit is worth the body weight', () => {
    expect(scoreDocument(doc({ title: 'nothing', body: 'deploy' }), ['deploy'], '', NOW)).toBe(
      BODY_WEIGHT + RECENCY_MAX,
    )
  })

  test('title beats tag beats body', () => {
    const title = scoreDocument(doc({ title: 'deploy' }), ['deploy'], '', NOW)
    const tag = scoreDocument(doc({ title: 'nothing', tags: 'deploy' }), ['deploy'], '', NOW)
    const body = scoreDocument(doc({ title: 'nothing', body: 'deploy' }), ['deploy'], '', NOW)
    expect(title).toBeGreaterThan(tag)
    expect(tag).toBeGreaterThan(body)
  })

  test('each matching term contributes', () => {
    const both = scoreDocument(doc({ title: 'deploy rollback' }), ['deploy', 'rollback'], '', NOW)
    expect(both).toBe(TITLE_WEIGHT * 2 + RECENCY_MAX)
  })

  test('repeated title hits add a bonus, capped at two extra hits', () => {
    const twice = scoreDocument(doc({ title: 'deploy deploy' }), ['deploy'], '', NOW)
    const thrice = scoreDocument(doc({ title: 'deploy deploy deploy' }), ['deploy'], '', NOW)
    const four = scoreDocument(doc({ title: 'deploy deploy deploy deploy' }), ['deploy'], '', NOW)
    expect(twice).toBe(TITLE_WEIGHT + 4 + RECENCY_MAX)
    expect(thrice).toBe(TITLE_WEIGHT + 8 + RECENCY_MAX)
    expect(four).toBe(thrice)
  })

  test('body hits are capped so long documents cannot dominate', () => {
    const five = scoreDocument(doc({ body: 'deploy '.repeat(5) }), ['deploy'], '', NOW)
    const many = scoreDocument(doc({ body: 'deploy '.repeat(40) }), ['deploy'], '', NOW)
    expect(five).toBe(BODY_WEIGHT * 5 + RECENCY_MAX)
    expect(many).toBe(five)
  })
})

describe('scoreDocument — phrase bonus', () => {
  test('an exact phrase in the title adds the phrase bonus', () => {
    const withPhrase = scoreDocument(
      doc({ title: 'rolling back a bad deploy' }),
      ['deploy'],
      'rolling back',
      NOW,
    )
    const withoutPhrase = scoreDocument(
      doc({ title: 'rolling back a bad deploy' }),
      ['deploy'],
      '',
      NOW,
    )
    expect(withPhrase - withoutPhrase).toBe(PHRASE_BONUS)
  })

  test('the phrase must appear in the title, not the body', () => {
    const inBody = scoreDocument(doc({ body: 'rolling back a bad deploy' }), ['deploy'], 'rolling back', NOW)
    const noPhrase = scoreDocument(doc({ body: 'rolling back a bad deploy' }), ['deploy'], '', NOW)
    expect(inBody).toBe(noPhrase)
  })

  test('a single-character phrase is ignored', () => {
    expect(scoreDocument(doc({ title: 'a deploy' }), ['deploy'], 'a', NOW)).toBe(
      TITLE_WEIGHT + RECENCY_MAX,
    )
  })
})

describe('scoreDocument — recency', () => {
  test('a fresh document gets the full recency bonus', () => {
    expect(scoreDocument(doc({ title: 'deploy' }), ['deploy'], '', NOW)).toBe(
      TITLE_WEIGHT + RECENCY_MAX,
    )
  })

  test('the bonus decays linearly across the window', () => {
    const fresh = scoreDocument(doc({ title: 'deploy' }), ['deploy'], '', NOW)
    const halfway = scoreDocument(
      doc({ title: 'deploy', updatedAt: new Date(NOW - 45 * DAY) }),
      ['deploy'],
      '',
      NOW,
    )
    expect(fresh - halfway).toBeCloseTo(RECENCY_MAX / 2, 6)
  })

  test('it reaches zero at the edge of the window and never goes negative', () => {
    const at90 = scoreDocument(
      doc({ title: 'deploy', updatedAt: new Date(NOW - 90 * DAY) }),
      ['deploy'],
      '',
      NOW,
    )
    const at200 = scoreDocument(
      doc({ title: 'deploy', updatedAt: new Date(NOW - 200 * DAY) }),
      ['deploy'],
      '',
      NOW,
    )
    expect(at90).toBe(TITLE_WEIGHT)
    expect(at200).toBe(TITLE_WEIGHT)
  })

  test('recency alone breaks ties between identical content', () => {
    const older = scoreDocument(
      doc({ title: 'deploy', updatedAt: new Date(NOW - 30 * DAY) }),
      ['deploy'],
      '',
      NOW,
    )
    const newer = scoreDocument(
      doc({ title: 'deploy', updatedAt: new Date(NOW - 1 * DAY) }),
      ['deploy'],
      '',
      NOW,
    )
    expect(newer).toBeGreaterThan(older)
  })
})

describe('makeSnippet', () => {
  test('returns a short body whole, with no ellipsis', () => {
    expect(makeSnippet('the deploy failed', ['deploy'])).toBe('the deploy failed')
  })

  test('returns the body whole when nothing matches and it is short', () => {
    expect(makeSnippet('hello world', ['zzz'])).toBe('hello world')
  })

  test('windows around the first matching term in a long body', () => {
    const body = `${'a'.repeat(200)}deploy${'b'.repeat(200)}`
    const snippet = makeSnippet(body, ['deploy'])
    expect(snippet.startsWith('…')).toBe(true)
    expect(snippet.endsWith('…')).toBe(true)
    expect(snippet).toContain('deploy')
  })

  test('starts at the beginning of a long body when there is no match', () => {
    const snippet = makeSnippet('x'.repeat(300), [])
    expect(snippet.startsWith('…')).toBe(false)
    expect(snippet.endsWith('…')).toBe(true)
    expect(snippet).toHaveLength(241)
  })

  test('picks the earliest of several matching terms', () => {
    expect(makeSnippet('alpha beta', ['beta', 'alpha'])).toBe('alpha beta')
  })

  test('matches terms case-insensitively but preserves original casing', () => {
    const snippet = makeSnippet('The Deploy failed', ['deploy'])
    expect(snippet).toContain('Deploy')
  })
})
