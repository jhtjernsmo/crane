import { useCallback, useState } from 'react'
import { type Answers, type Pending, type Slot, emptied, finished, moved, onlyUnsaved, shown, slotOf, started } from './answers'
import type { OnPlaced } from './useCollection'
import type { Sent } from './useHistory'

export interface AnswerStore {
  of: (path: string | undefined) => Slot
  start: (path: string | undefined) => Pending
  finish: (pending: Pending, sent: Sent) => void
  show: (path: string | undefined, sent: Sent) => void
  clear: () => void
  onPlaced: OnPlaced
}

const NOTHING: Slot = {}

/** Keeps the answers apart by request. See answers.ts for the rules. */
export function useAnswers(): AnswerStore {
  const [answers, setAnswers] = useState<Answers>({})

  const start = useCallback((path: string | undefined) => {
    const pending: Pending = { startedAt: Date.now(), abort: new AbortController() }
    setAnswers((a) => started(a, slotOf(path), pending))
    return pending
  }, [])
  const finish = useCallback((pending: Pending, sent: Sent) => setAnswers((a) => finished(a, pending, sent)), [])
  const show = useCallback((path: string | undefined, sent: Sent) => setAnswers((a) => shown(a, slotOf(path), sent)), [])
  const clear = useCallback(() => setAnswers({}), [])
  const onPlaced = useCallback<OnPlaced>((change, from, to) => {
    setAnswers((a) => {
      if (change === 'new') return emptied(a, slotOf(undefined))
      const next = moved(a, slotOf(from ?? undefined), slotOf(to ?? undefined))
      return change === 'closedFolder' ? onlyUnsaved(next) : next
    })
  }, [])

  return { of: (path) => answers[slotOf(path)] ?? NOTHING, start, finish, show, clear, onPlaced }
}
