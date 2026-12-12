import { describe, expect, it } from 'vitest'
import { type Answers, type Pending, UNSAVED, emptied, finished, moved, onlyUnsaved, shown, started } from './answers'
import { emptyDraft } from './request'
import type { Sent } from './useHistory'

const sent = (id: number): Sent => ({ id, at: new Date(0), draft: emptyDraft(), envName: null })
const pending = (): Pending => ({ startedAt: 0, abort: new AbortController() })

describe('answers', () => {
  it('keeps one answer per request', () => {
    const a = shown(shown({}, 'a.http', sent(1)), 'b.http', sent(2))
    expect(a['a.http'].sent?.id).toBe(1)
    expect(a['b.http'].sent?.id).toBe(2)
  })

  it('drops the old answer when a new send starts', () => {
    expect(started(shown({}, 'a.http', sent(1)), 'a.http', pending())['a.http'].sent).toBeUndefined()
  })

  it('finds the request again when it was saved while on its way', () => {
    const p = pending()
    const a = finished(moved(started({}, UNSAVED, p), UNSAVED, 'new.http'), p, sent(1))
    expect(a['new.http'].sent?.id).toBe(1)
    expect(a[UNSAVED]).toBeUndefined()
  })

  it('ignores an answer nobody waits for any more', () => {
    const p = pending()
    expect(finished(emptied(started({}, UNSAVED, p), UNSAVED), p, sent(1))).toEqual({})
    const q = pending()
    const newer = started(started({}, 'a.http', p), 'a.http', q)
    expect(finished(newer, p, sent(1))['a.http'].pending).toBe(q)
  })

  it('does not bring over an old answer from the place it moves to', () => {
    expect(moved(shown({}, 'a.http', sent(1)), UNSAVED, 'a.http')).toEqual({})
    const same: Answers = shown({}, 'a.http', sent(1))
    expect(moved(same, 'a.http', 'a.http')).toBe(same)
  })

  it('forgets files when the folder closes', () => {
    expect(Object.keys(onlyUnsaved(shown(shown({}, UNSAVED, sent(1)), 'a.http', sent(2))))).toEqual([UNSAVED])
  })
})
