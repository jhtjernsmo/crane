import { type Ref, memo, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { type Match, markTokens } from '../findText'
import { type TokenKind, jsonTokens } from '../format'
import { type Fold, foldPreview } from '../jsonText'

/** Above this only the lines in view are drawn, and lines are not wrapped. */
export const MANY_LINES = 2000
/** The same as `.ln` in styles.css. */
const LINE_PX = 20
const SPARE_LINES = 30
const FIRST_VIEW_PX = 800

export interface BodyLinesHandle {
  /** Scrolls a line into view; false when it is folded away. */
  show: (line: number) => boolean
}

interface Props {
  ref: Ref<BodyLinesHandle>
  lines: string[]
  /** Numbers of the lines that are not folded away. */
  visible: number[]
  json: boolean
  folds: Map<number, Fold>
  closed: ReadonlySet<number>
  onToggle: (line: number) => void
  matches: Match[]
  current: Match | null
  wrap: boolean
}

const NO_MATCHES: Match[] = []

const Line = memo(function Line({ n, text, json, fold, preview, shut, onToggle, matches, current }: {
  n: number
  text: string
  json: boolean
  fold: Fold | undefined
  /** Shown beside the count when folded. */
  preview: string
  shut: boolean
  onToggle: (line: number) => void
  matches: Match[]
  current: Match | null
}) {
  const tokens: { kind: TokenKind; text: string }[] = json ? jsonTokens(text) : [{ kind: 'plain', text }]
  return (
    <div className="ln" data-line={n}>
      {fold && (
        <button type="button" className="fold" aria-expanded={!shut} aria-label={`${shut ? 'Unfold' : 'Fold'} line ${n + 1}`} onClick={() => onToggle(n)}>
          <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true" className={shut ? '' : 'turned'}><path d="M3 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
        </button>
      )}
      {markTokens(tokens, matches).map((p, i) => {
        const cls = p.token.kind === 'plain' ? undefined : `t-${p.token.kind}`
        if (p.match) return <mark key={i} className={`${cls ?? ''}${p.match === current ? ' now' : ''}`}>{p.text}</mark>
        return cls ? <span key={i} className={cls}>{p.text}</span> : p.text
      })}
      {shut && fold && (
        <button type="button" className="folded" onClick={() => onToggle(n)} tabIndex={-1} aria-hidden="true">
          {preview && <span className="preview">{preview}</span>}
          <span>{`${fold.items} ${fold.items === 1 ? 'item' : 'items'}`}</span>
        </button>
      )}
    </div>
  )
})

export function BodyLines({ ref, lines, visible, json, folds, closed, onToggle, matches, current, wrap }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ top: 0, height: FIRST_VIEW_PX })
  const windowed = visible.length > MANY_LINES

  useLayoutEffect(() => {
    const el = box.current
    if (!el || !windowed) return
    const measure = () => setView({ top: el.scrollTop, height: el.clientHeight || FIRST_VIEW_PX })
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)
    return () => {
      el.removeEventListener('scroll', measure)
      window.removeEventListener('resize', measure)
    }
  }, [windowed])

  useImperativeHandle(ref, () => ({
    show: (line) => {
      const el = box.current
      if (!el) return false
      const drawn = el.querySelector(`[data-line="${line}"]`)
      const mark = drawn?.querySelector('mark.now') ?? drawn
      if (mark) {
        mark.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
        return true
      }
      const row = visible.indexOf(line)
      if (row >= 0) el.scrollTop = Math.max(0, row * LINE_PX - el.clientHeight / 2)
      return row >= 0
    },
  }), [visible])

  const byLine = useMemo(() => {
    const groups = new Map<number, Match[]>()
    for (const m of matches) {
      const group = groups.get(m.line)
      if (group) group.push(m)
      else groups.set(m.line, [m])
    }
    return groups
  }, [matches])
  const first = windowed ? Math.max(0, Math.floor(view.top / LINE_PX) - SPARE_LINES) : 0
  const last = windowed ? Math.min(visible.length, Math.ceil((view.top + view.height) / LINE_PX) + SPARE_LINES) : visible.length

  return (
    <div className={`code body-lines${json ? ' has-folds' : ''}${wrap && !windowed ? ' wrapped' : ''}`} ref={box} tabIndex={0} role="region" aria-label="Response body">
      <div className="lines" style={windowed ? { paddingTop: first * LINE_PX, paddingBottom: (visible.length - last) * LINE_PX } : undefined}>
        {visible.slice(first, last).map((n) => (
          <Line
            key={n}
            n={n}
            text={lines[n]}
            json={json}
            fold={folds.get(n)}
            preview={closed.has(n) ? foldPreview(lines, n) : ''}
            shut={closed.has(n)}
            onToggle={onToggle}
            matches={byLine.get(n) ?? NO_MATCHES}
            current={current?.line === n ? current : null}
          />
        ))}
      </div>
    </div>
  )
}
