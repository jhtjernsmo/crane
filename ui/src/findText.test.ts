import { describe, expect, it } from 'vitest'
import { findMatches, markTokens } from './findText'
import { jsonTokens } from './format'

describe('findMatches', () => {
  it('ignores case and treats the query as plain text', () => {
    expect(findMatches(['Paid paid', 'a.b axb'], 'PAID')).toHaveLength(2)
    expect(findMatches(['a.b axb', '(x)'], 'a.b')).toEqual([{ line: 0, start: 0, end: 3 }])
    expect(findMatches(['x'], '')).toEqual([])
  })
})

describe('markTokens', () => {
  const line = '  "status": "paid",'
  it('marks a match that crosses colours, and joins back into the line', () => {
    const pieces = markTokens(jsonTokens(line), findMatches([line], 'status": "pa'))
    expect(pieces.map((p) => p.text).join('')).toBe(line)
    expect(pieces.filter((p) => p.match).map((p) => p.text).join('')).toBe('status": "pa')
  })
  it('marks every match on a line', () => {
    const pieces = markTokens(jsonTokens('"aXa"'), findMatches(['"aXa"'], 'a'))
    expect(pieces.filter((p) => p.match)).toHaveLength(2)
  })
})
