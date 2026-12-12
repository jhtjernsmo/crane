import { useState } from 'react'
import type { Outcome, Report } from '../api'
import { formatMs, statusTone } from '../format'
import { Band } from './Band'

function Detail({ o, onOpen }: { o: Outcome; onOpen: (path: string) => void }) {
  return (
    <section aria-label={o.name}>
      <div className="stat">
        <span className={`code-num tone-${o.passed ? 'ok' : 'server'}`}>{o.status ?? 'No answer'}</span>
        {o.totalMs !== null && <span className="push">{formatMs(o.totalMs)}</span>}
      </div>
      <h2>{o.name}</h2>
      {o.error && <p className="problem">{o.error}</p>}
      {o.checks.length > 0 ? (
        <ul className="check-list" aria-label="Checks">
          {o.checks.map((c, i) => (
            <li key={i} className={c.passed ? 'pass' : 'fail'}>
              <span className="mono">{c.check}</span>
              <span className="result">{c.passed ? 'passed' : c.detail ?? 'failed'}</span>
            </li>
          ))}
        </ul>
      ) : (
        !o.error && <p className="quiet">This request has no checks. Any answer under 400 counts as passed.</p>
      )}
      <button type="button" className="btn-quiet start" onClick={() => onOpen(o.path)} title={`Open ${o.path}`}>Open this request</button>
    </section>
  )
}

/** The outcome of Run all: every request on the left, the picked one on the right. */
export function RunReport({ report, envName, onOpen, onAgain, onClose }: {
  report: Report
  envName: string | null
  onOpen: (path: string) => void
  onAgain: () => void
  onClose: () => void
}) {
  const { outcomes } = report
  const passed = outcomes.filter((o) => o.passed).length
  const [picked, setPicked] = useState(() => (outcomes.find((o) => !o.passed) ?? outcomes[0])?.path)
  const shown = outcomes.find((o) => o.path === picked)
  return (
    <>
      <Band title={`${passed} of ${outcomes.length} passed`} about={`${envName ? `Against ${envName}, ` : ''}${formatMs(report.elapsedMs)}`}>
        <button type="button" className="band-quiet" onClick={onClose}>Back to the request</button>
        <button type="button" className="band-main" onClick={onAgain}>Run again</button>
      </Band>
      <main className="half" aria-label="Run report">
        <section className="flush">
          <ul className="runs" aria-label="Requests that ran">
            {outcomes.map((o) => (
              <li key={o.path}>
                <button type="button" className={`${o.passed ? '' : 'bad'}${o.path === picked ? ' sel' : ''}`} aria-pressed={o.path === picked} onClick={() => setPicked(o.path)}>
                  <span className={`m m-${o.method}`}>{o.method}</span>
                  <span className="name">{o.name}</span>
                  <span className="quiet push">{o.totalMs !== null && formatMs(o.totalMs)}</span>
                  <span className={`runs-status tone-${o.passed ? 'ok' : 'server'}`}>{o.status ?? 'failed'}</span>
                  {!o.passed && o.status !== null && statusTone(o.status) === 'ok' && <span className="small bad-text">check failed</span>}
                </button>
              </li>
            ))}
          </ul>
          <p className="small quiet pad">The same run in CI: <span className="mono">crane-cli run &lt;folder&gt; --env &lt;name&gt;</span></p>
        </section>
        {shown && <Detail key={shown.path} o={shown} onOpen={onOpen} />}
      </main>
    </>
  )
}
