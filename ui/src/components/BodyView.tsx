import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { copyText } from '../copyText'
import { type Match, findMatches } from '../findText'
import { prettyBody } from '../format'
import { foldsOf, reveal, visibleLines } from '../jsonText'
import { BodyLines, type BodyLinesHandle, MANY_LINES } from './BodyLines'

const COPIED_MS = 1500
const NO_FOLDS: ReadonlySet<number> = new Set()

const Chevron = ({ up }: { up: boolean }) => (
  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
    <path d={up ? 'M1 7l4-4 4 4' : 'M1 3l4 4 4-4'} fill="none" stroke="currentColor" strokeWidth="1.5" />
  </svg>
)

/** The answer as text: find in it, copy it, and fold JSON. */
export function BodyView({ body, contentType, truncated }: { body: string; contentType: string; truncated: boolean }) {
  const { text, json } = useMemo(() => prettyBody(body, contentType), [body, contentType])
  const lines = useMemo(() => text.split('\n'), [text])
  const folds = useMemo(() => (json ? foldsOf(lines) : new Map()), [json, lines])
  const [closed, setClosed] = useState<ReadonlySet<number>>(NO_FOLDS)
  const [wrap, setWrap] = useState(false)
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)
  const find = useRef<HTMLInputElement>(null)
  const list = useRef<BodyLinesHandle>(null)

  const wanted = useDeferredValue(query)
  const matches = useMemo(() => findMatches(lines, wanted), [lines, wanted])
  const visible = useMemo(() => visibleLines(lines.length, folds, closed), [lines, folds, closed])
  const current = matches[at] ?? null

  // A new search starts at its first match; every step shows the match, also inside a fold.
  useEffect(() => setAt(0), [wanted])
  useEffect(() => {
    if (!current) return
    setClosed((c) => reveal(current.line, folds, c))
  }, [current, folds])
  // Scroll there once, so folding something else afterwards does not jump back.
  const scrolledTo = useRef<Match | null>(null)
  useEffect(() => {
    if (current && scrolledTo.current !== current && list.current?.show(current.line)) scrolledTo.current = current
  }, [current, visible])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'f' || document.querySelector('[role="dialog"], dialog[open]')) return
      e.preventDefault()
      find.current?.focus()
      find.current?.select()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(null), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])

  const toggle = useCallback((line: number) => {
    setClosed((c) => {
      const next = new Set(c)
      if (!next.delete(line)) next.add(line)
      return next
    })
  }, [])

  if (!text) return <p className="quiet">The response has no body.</p>

  const step = (by: number) => matches.length > 0 && setAt((i) => (i + by + matches.length) % matches.length)
  const inner = [...folds.keys()].filter((line) => line !== 0)

  return (
    <div className="body-view">
      <div className="body-tools">
        <div className="find" role="search">
          <input
            ref={find}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault()
                step(e.shiftKey ? -1 : 1)
              }
              if (e.key === 'Escape') setQuery('')
            }}
            placeholder="Find in the answer"
            aria-label="Find in the answer"
            title="Ctrl F. Enter goes to the next match, Shift Enter to the one before."
            spellCheck={false}
          />
          {query && (
            <>
              <span className={`count ${matches.length ? '' : 'none'}`} role="status">{matches.length ? `${at + 1} of ${matches.length}` : 'no match'}</span>
              <button type="button" onClick={() => step(-1)} disabled={!matches.length} aria-label="Previous match"><Chevron up /></button>
              <button type="button" onClick={() => step(1)} disabled={!matches.length} aria-label="Next match"><Chevron up={false} /></button>
            </>
          )}
        </div>
        {inner.length > 0 && (
          <button type="button" className="tool" onClick={() => setClosed(closed.size ? NO_FOLDS : new Set(inner))}>{closed.size ? 'Unfold all' : 'Fold all'}</button>
        )}
        {visible.length <= MANY_LINES && (
          <button type="button" className="tool" aria-pressed={wrap} onClick={() => setWrap((w) => !w)}>Wrap</button>
        )}
        <button
          type="button"
          className="tool copy"
          onClick={() => void copyText(text).then((ok) => setCopied(ok ? 'yes' : 'no'))}
          title={truncated ? 'Copies the part that is shown' : 'Copies the whole body'}
        >
          <span aria-live="polite">{copied === 'yes' ? 'Copied' : copied === 'no' ? 'Not copied' : 'Copy'}</span>
        </button>
      </div>
      <BodyLines ref={list} lines={lines} visible={visible} json={json} folds={folds} closed={closed} onToggle={toggle} matches={matches} current={current} wrap={wrap} />
    </div>
  )
}
