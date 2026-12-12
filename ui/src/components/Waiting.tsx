import { useEffect, useState } from 'react'
import { formatMs } from '../format'

/** Below this the clock stays away, so quick answers do not flicker. */
const SHOW_CLOCK_MS = 500
const TICK_MS = 100

export function Waiting({ since, onCancel }: { since: number; onCancel: () => void }) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setElapsed(Date.now() - since), TICK_MS)
    return () => clearInterval(timer)
  }, [since])
  return (
    <div className="row-gap waiting">
      <span className="quiet" role="status">Waiting for an answer…</span>
      {elapsed >= SHOW_CLOCK_MS && <span className="mono small quiet" aria-hidden="true">{formatMs(Math.floor(elapsed / TICK_MS) * TICK_MS)}</span>}
      <button type="button" className="btn-quiet push" onClick={onCancel}>Cancel</button>
    </div>
  )
}
