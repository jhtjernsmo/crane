// Indents JSON without reading the values, so what is shown is what the server
// sent: JSON.parse would turn the id 9007199254740993 into 9007199254740992,
// 1.0 into 1, and drop repeated keys. Only for text JSON.parse has accepted.

const INDENT = '  '
const TOKEN = /"(?:\\.|[^"\\])*"|[{}[\],:]|[^\s{}[\],:"]+/g

export function indentJson(text: string): string {
  const tokens = text.match(TOKEN) ?? []
  const out: string[] = []
  let depth = 0
  const newLine = () => out.push('\n', INDENT.repeat(depth))
  tokens.forEach((t, i) => {
    if (t === '{' || t === '[') {
      out.push(t)
      const closes = tokens[i + 1] === '}' || tokens[i + 1] === ']'
      if (closes) return
      depth++
      newLine()
    } else if (t === '}' || t === ']') {
      const empty = tokens[i - 1] === '{' || tokens[i - 1] === '['
      if (!empty) {
        depth--
        newLine()
      }
      out.push(t)
    } else if (t === ',') {
      out.push(t)
      newLine()
    } else out.push(t === ':' ? ': ' : t)
  })
  return out.join('')
}

/** A part that can be folded away: from its opening line to `end`, its closing line. */
export interface Fold {
  end: number
  items: number
}

/** Folds by opening line, for lines made by `indentJson`. */
export function foldsOf(lines: string[]): Map<number, Fold> {
  const folds = new Map<number, Fold>()
  const open: { line: number; items: number }[] = []
  lines.forEach((line, i) => {
    const first = line.trimStart()[0]
    if (first === '}' || first === ']') {
      const start = open.pop()
      if (start) folds.set(start.line, { end: i, items: start.items })
      return
    }
    const parent = open.at(-1)
    if (parent) parent.items++
    const last = line.at(-1)
    if (last === '{' || last === '[') open.push({ line: i, items: 0 })
  })
  return folds
}

const PREVIEW_CHARS = 36

/** What a folded part shows of itself: its first value, when that fits on one line. */
export function foldPreview(lines: string[], start: number): string {
  const first = (lines[start + 1] ?? '').trim().replace(/,$/, '')
  if (/[{[]$/.test(first)) return ''
  return first.length > PREVIEW_CHARS ? `${first.slice(0, PREVIEW_CHARS)}…` : first
}

/** The line numbers still on screen when the folds in `closed` are shut. */
export function visibleLines(count: number, folds: Map<number, Fold>, closed: ReadonlySet<number>): number[] {
  const out: number[] = []
  for (let i = 0; i < count; i++) {
    out.push(i)
    const fold = closed.has(i) ? folds.get(i) : undefined
    if (fold) i = fold.end
  }
  return out
}

/** Opens every fold that hides `line`. */
export function reveal(line: number, folds: Map<number, Fold>, closed: ReadonlySet<number>): ReadonlySet<number> {
  const hiding = [...closed].filter((start) => start < line && line <= (folds.get(start)?.end ?? -1))
  return hiding.length ? new Set([...closed].filter((s) => !hiding.includes(s))) : closed
}
