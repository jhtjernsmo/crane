import { describe, expect, it } from 'vitest'
import { foldPreview, foldsOf, indentJson, reveal, visibleLines } from './jsonText'

describe('indentJson', () => {
  it('lays out JSON like JSON.stringify does', () => {
    const value = { a: [1, { b: 'x, y: {z} [w] "q" \\' }, []], c: {}, d: null, e: [[], [true, false]], 'k "1"': -3.5 }
    expect(indentJson(JSON.stringify(value))).toBe(JSON.stringify(value, null, 2))
    expect(indentJson(JSON.stringify(value, null, 7))).toBe(JSON.stringify(value, null, 2))
    expect(indentJson(' "just text" ')).toBe('"just text"')
    expect(indentJson('[ ]')).toBe('[]')
  })
  it('keeps numbers, escapes and repeated keys as the server sent them', () => {
    expect(indentJson('{"id":9007199254740993,"n":1.0,"e":1E5,"s":"\\u00e6","id":2}')).toBe(
      '{\n  "id": 9007199254740993,\n  "n": 1.0,\n  "e": 1E5,\n  "s": "\\u00e6",\n  "id": 2\n}',
    )
  })
})

const lines = indentJson('{"data":[{"id":1,"tags":["a","b"]},{"id":2,"tags":[]}],"note":"ends with {"}').split('\n')
const folds = foldsOf(lines)
const lineOf = (text: string) => lines.findIndex((l) => l.includes(text))

describe('folding', () => {
  it('finds each part and counts what is in it', () => {
    expect(folds.get(0)).toEqual({ end: lines.length - 1, items: 2 })
    expect(folds.get(lineOf('"data"'))?.items).toBe(2)
    expect(folds.get(lineOf('"tags": ['))?.items).toBe(2)
    expect(folds.has(lineOf('"note"'))).toBe(false)
    expect(folds.size).toBe(5)
  })
  it('hides the inside and the closing line', () => {
    const data = lineOf('"data"')
    const shown = visibleLines(lines.length, folds, new Set([data])).map((i) => lines[i].trim())
    expect(shown).toEqual(['{', '"data": [', '"note": "ends with {"', '}'])
  })
  it('shows the first value of a folded part, if it is a simple one', () => {
    expect(foldPreview(lines, lineOf('"data"') + 1)).toBe('"id": 1')
    expect(foldPreview(lines, lineOf('"data"'))).toBe('')
    expect(foldPreview(['{', `  "a": "${'x'.repeat(60)}"`, '}'], 0)).toHaveLength(37)
  })
  it('opens only the folds around a line', () => {
    const data = lineOf('"data"')
    const tags = lineOf('"tags": [')
    expect([...reveal(lineOf('"id": 2'), folds, new Set([data, tags]))]).toEqual([tags])
    const closed = new Set([tags])
    expect(reveal(data, folds, closed)).toBe(closed)
  })
})
