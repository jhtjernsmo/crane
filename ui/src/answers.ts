// Which answer belongs to which request. Each saved file keeps its own latest
// answer for this session, and the unsaved request has one of its own, so a
// request never shows the answer to another one. Pure functions, no React.
import type { Sent } from './useHistory'

/** A request that is on its way. */
export interface Pending {
  startedAt: number
  abort: AbortController
}

export interface Slot {
  pending?: Pending
  sent?: Sent
}

/** By file path; the request that is not in a file is under `UNSAVED`. */
export type Answers = Readonly<Record<string, Slot>>

export const UNSAVED = ''
export const slotOf = (path: string | undefined) => path ?? UNSAVED

/** The old answer goes away while the new one is fetched. */
export const started = (a: Answers, slot: string, pending: Pending): Answers => ({ ...a, [slot]: { pending } })

/** Puts the answer where its request is now; it may have been saved or left meanwhile. */
export function finished(a: Answers, pending: Pending, sent: Sent): Answers {
  const slot = Object.keys(a).find((k) => a[k].pending === pending)
  return slot === undefined ? a : { ...a, [slot]: { sent } }
}

export const shown = (a: Answers, slot: string, sent: Sent): Answers => ({ ...a, [slot]: { sent } })

export function emptied(a: Answers, slot: string): Answers {
  const { [slot]: _gone, ...rest } = a
  return rest
}

/** The request on screen got a new place: it was saved as a file, or its file went away. */
export function moved(a: Answers, from: string, to: string): Answers {
  if (from === to) return a
  const slot = a[from]
  const rest = emptied(emptied(a, from), to)
  return slot ? { ...rest, [to]: slot } : rest
}

/** Another folder can have files with the same names, so closing one forgets its answers. */
export const onlyUnsaved = (a: Answers): Answers => (a[UNSAVED] ? { [UNSAVED]: a[UNSAVED] } : {})
