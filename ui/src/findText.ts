// Finding text in an answer, line by line.

export interface Match {
  line: number
  start: number
  end: number
}

/** Every place `query` stands in `lines`, whatever the case. Empty finds nothing. */
export function findMatches(lines: string[], query: string): Match[] {
  if (!query) return []
  const re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
  return lines.flatMap((text, line) => [...text.matchAll(re)].map((m) => ({ line, start: m.index, end: m.index + m[0].length })))
}

export interface Piece<T> {
  token: T
  text: string
  /** The match this piece is part of, or null. */
  match: Match | null
}

/** Cuts coloured tokens where matches start and end, so a match can be marked inside them. */
export function markTokens<T extends { text: string }>(tokens: T[], matches: Match[]): Piece<T>[] {
  if (matches.length === 0) return tokens.map((token) => ({ token, text: token.text, match: null }))
  const out: Piece<T>[] = []
  let at = 0
  for (const token of tokens) {
    const end = at + token.text.length
    let from = at
    for (const m of matches) {
      if (m.end <= from || m.start >= end) continue
      if (m.start > from) out.push({ token, text: token.text.slice(from - at, m.start - at), match: null })
      const start = Math.max(m.start, from)
      const stop = Math.min(m.end, end)
      out.push({ token, text: token.text.slice(start - at, stop - at), match: m })
      from = stop
    }
    if (from < end) out.push({ token, text: token.text.slice(from - at), match: null })
    at = end
  }
  return out
}
