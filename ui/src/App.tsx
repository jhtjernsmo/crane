import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { type Report, type Response, runCollection, sendRequest } from './api'
import { type Ask, AskDialog } from './components/AskDialog'
import { CollectionTree } from './components/CollectionTree'
import { ConfirmSend } from './components/ConfirmSend'
import { ContainersView } from './components/ContainersView'
import { EnvEditor } from './components/EnvEditor'
import { EnvPicker } from './components/EnvPicker'
import { HistoryList } from './components/HistoryList'
import { FileBar } from './components/FileBar'
import { Logo } from './components/Logo'
import { IS_MAC, WindowControls } from './components/WindowControls'
import { RequestBar } from './components/RequestBar'
import { RequestEditor } from './components/RequestEditor'
import { RunReport } from './components/RunReport'
import { ResponsePane } from './components/ResponsePane'
import { SecretReview } from './components/SecretReview'
import { StartHint } from './components/StartHint'
import { VarLine } from './components/VarLine'
import { Waiting } from './components/Waiting'
import { type Draft, buildSpec, emptyDraft, reopenDraft } from './request'
import { THEMES, type Theme, applyTheme, loadTheme } from './theme'
import { useAnswers } from './useAnswers'
import { useBoxes } from './useBoxes'
import { useCollection } from './useCollection'
import { useEnvironments } from './useEnvironments'
import { CANCELLED, type Sent, useHistory } from './useHistory'
import { refusal, usePolicy } from './usePolicy'
import { useUpdate } from './useUpdate'
import { findVars } from './vars'

/** Methods that change data, so a production environment asks first. */
const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE']

/** Gives up as soon as `signal` aborts, without waiting for Rust to say so. */
function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error(CANCELLED)), { once: true })
    work.then(resolve, reject)
  })
}

export default function App() {
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const history = useHistory()
  const answers = useAnswers()
  const [theme, setTheme] = useState<Theme>(loadTheme)
  const envs = useEnvironments()
  const policy = usePolicy()
  const update = useUpdate(policy.checkUpdates)
  const [editingEnvs, setEditingEnvs] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const col = useCollection(draft, setDraft, envs, answers.onPlaced)
  const { pending, sent: current } = answers.of(col.open?.path)
  const sending = pending !== undefined
  // Until a tab is picked: the requests when a folder is open, else the history.
  const [pickedSide, setSide] = useState<'requests' | 'history' | null>(null)
  const side = pickedSide ?? (col.view ? 'requests' : 'history')
  /** The folder the request on screen is being named for; null when not naming. */
  const [naming, setNaming] = useState<string | null>(null)
  const [ask, setAsk] = useState<Ask | null>(null)
  const [view, setView] = useState<'requests' | 'containers'>('requests')
  const [report, setReport] = useState<{ run: number; result: Report; envName: string | null } | null>(null)
  const [running, setRunning] = useState(false)
  const [runProblem, setRunProblem] = useState<string | null>(null)
  const closeAsk = useCallback(() => setAsk(null), [])
  const runs = useRef(0)
  const envsDirty = useRef(false)
  const markEnvsDirty = useCallback((dirty: boolean) => {
    envsDirty.current = dirty
  }, [])
  const closeEnvs = useCallback(() => setEditingEnvs(false), [])
  /** Leaves the environments page for `then`, asking first if something there is not saved. */
  const leaveEnvs = useCallback((then: () => void) => {
    const go = () => {
      setEditingEnvs(false)
      then()
    }
    if (!envsDirty.current) return go()
    setAsk({ title: 'Discard your changes?', text: 'The environments have changes that are not saved.', yes: 'Discard', danger: true, onYes: go })
  }, [])
  const backFromEnvs = useCallback(() => leaveEnvs(() => undefined), [leaveEnvs])
  const goTo = (next: 'requests' | 'containers') => (editingEnvs ? leaveEnvs(() => setView(next)) : setView(next))
  const cancelConfirm = useCallback(() => setConfirming(false), [])
  const spec = useMemo(() => buildSpec(draft), [draft])
  const varNames = useMemo(() => findVars(spec.url, spec.body, ...spec.headers.flatMap((h) => [h.name, h.value])), [spec])

  useEffect(() => applyTheme(theme), [theme])

  const send = useCallback(async (confirmed = false) => {
    if (sending) return
    const env = envs.active
    if (env?.production && !confirmed && WRITE_METHODS.includes(spec.method)) {
      setConfirming(true)
      return
    }
    setConfirming(false)
    setReport(null)
    const mine = answers.start(col.open?.path)
    const { signal } = mine.abort
    let outcome: { res?: Response; error?: string }
    try {
      outcome = { res: await untilAborted(sendRequest(spec, env?.id ?? null, confirmed, draft.expect, signal), signal) }
    } catch (e) {
      outcome = { error: signal.aborted ? CANCELLED : e instanceof Error ? e.message : String(e) }
    }
    answers.finish(mine, history.record(draft, env?.name ?? null, outcome))
  }, [draft, spec, sending, envs.active, history, answers, col.open])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const busy = editingEnvs || confirming || ask !== null || col.review !== null || view !== 'requests' || report !== null
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !busy) {
        e.preventDefault()
        void send()
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !busy && col.view) {
        e.preventDefault()
        void col.save().then((done) => !done && setNaming(''))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [send, editingEnvs, confirming, ask, col, view, report])

  /** Opens a file, asking first if that would throw away unsaved changes. */
  const openFile = (path: string) => {
    const load = () => {
      setReport(null)
      void col.load(path)
    }
    if (col.open?.path === path) return setReport(null)
    if (col.dirty && col.open) {
      setAsk({ title: 'Discard your changes?', text: `${col.open.saved.name} has changes that are not saved.`, yes: 'Discard', danger: true, onYes: load })
      return
    }
    load()
  }

  const runAll = async (confirmed = false) => {
    const env = envs.active
    if (env?.production && !confirmed) {
      setAsk({ title: `Run every request against ${env.name}?`, text: `${env.name} is marked as production. Requests that change data will change real data.`, yes: `Run against ${env.name}`, danger: true, onYes: () => void runAll(true) })
      return
    }
    setReport(null)
    setRunning(true)
    setRunProblem(null)
    try {
      const result = await runCollection(env?.id ?? null, confirmed)
      runs.current += 1
      setReport({ run: runs.current, result, envName: env?.name ?? null })
    } catch (e) {
      setRunProblem((e as Error).message)
    }
    setRunning(false)
  }

  const askDelete = (path: string, name: string) =>
    setAsk({ title: `Delete ${name}?`, text: `${path} is removed from the folder. If it is in git, you can get it back from there.`, yes: 'Delete', danger: true, onYes: () => void col.remove(path) })

  const reopen = (s: Sent) => {
    setReport(null)
    setDraft((now) => reopenDraft(s.draft, now))
    answers.show(col.open?.path, s)
  }

  const closeReport = () => setReport(null)
  const startNew = () => {
    setReport(null)
    col.newRequest()
  }
  const onRequest = view === 'requests' && !editingEnvs && !report

  return (
    <div className="app" data-band={onRequest ? draft.method : undefined}>
      <header data-tauri-drag-region className={IS_MAC ? 'mac' : undefined}>
        <div className="brand" data-tauri-drag-region><Logo />CRANE</div>
        <div className="views" role="tablist" aria-label="View">
          <button role="tab" aria-selected={!editingEnvs && view === 'requests'} onClick={() => goTo('requests')}>Requests</button>
          <button role="tab" aria-selected={!editingEnvs && view === 'containers'} onClick={() => goTo('containers')}>Containers</button>
        </div>
        <EnvPicker envs={envs} editing={editingEnvs} onEdit={() => setEditingEnvs(true)} />
        {(policy.source || policy.problem) && (
          <span
            className={`managed ${policy.problem ? 'broken' : ''}`}
            title={policy.problem ?? `Rules from ${policy.source}${policy.contact ? `. Questions: ${policy.contact}` : ''}`}
          >
            {policy.problem ? 'policy error: locked down' : 'managed by your organisation'}
          </span>
        )}
        {update.version && (
          <button
            type="button"
            className="update"
            onClick={() => void update.install()}
            disabled={update.progress !== null}
            title={update.problem ?? `Crane ${update.version} is out. It is checked against Crane's signing key before it installs, then Crane restarts.`}
          >
            {update.problem ? 'Update failed, try again' : update.progress === null ? `Update to ${update.version}` : `Updating ${update.progress}%`}
          </button>
        )}
        <div className="seg" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => (
            <button key={t} role="radio" aria-checked={theme === t} onClick={() => setTheme(t)}>{t}</button>
          ))}
        </div>
        <WindowControls />
      </header>

      {editingEnvs ? (
        <EnvEditor
          envs={envs}
          onClose={closeEnvs}
          onLeave={backFromEnvs}
          onDirty={markEnvsDirty}
          insecureOff={policy.allowInsecureTls ? null : refusal(policy, 'Skipping certificate checks')}
        />
      ) : view === 'containers' ? (
        <ContainersPage
          envId={envs.active?.id ?? null}
          envName={envs.active?.name ?? null}
          onAsk={setAsk}
          onUseAddress={(url) => {
            setReport(null)
            setDraft((d) => ({ ...d, url }))
            setView('requests')
          }}
        />
      ) : (
        <>
        {!report && (
          <RequestBar
            method={draft.method}
            url={draft.url}
            sending={sending}
            onMethod={(method) => setDraft((d) => ({ ...d, method }))}
            onUrl={(url) => setDraft((d) => ({ ...d, url }))}
            onSend={() => void send()}
          />
        )}
        <aside>
          <div className="side-tabs" role="tablist" aria-label="Sidebar">
            <button role="tab" aria-selected={side === 'requests'} onClick={() => setSide('requests')}>Saved</button>
            <button role="tab" aria-selected={side === 'history'} onClick={() => setSide('history')}>History</button>
          </div>
          {side === 'requests' && <CollectionTree col={{ ...col, newRequest: startNew }} onOpen={openFile} onDelete={askDelete} onRunAll={() => void runAll()} running={running} onSaveIn={setNaming} />}
          {side === 'requests' && col.problem && !col.review && <p className="problem small side-problem" role="alert">{col.problem}</p>}
          {side === 'history' && (
            <HistoryList
              off={policy.keepHistory ? null : refusal(policy, 'Saving history')}
              history={history}
              shownId={current?.id ?? null}
              onReopen={reopen}
              onClear={() => setAsk({ title: 'Clear the history?', text: 'Every saved send is removed from this computer.', yes: 'Clear', danger: true, onYes: () => void history.clear().then(answers.clear) })}
            />
          )}
        </aside>

        {report ? (
          <RunReport key={report.run} report={report.result} envName={report.envName} onOpen={openFile} onAgain={() => void runAll()} onClose={closeReport} />
        ) : (
        <main>
          <section aria-label="Request">
            <FileBar key={naming ?? 'file'} col={col} naming={naming} onNaming={setNaming} />
            <VarLine names={varNames} envs={envs} onEdit={() => setEditingEnvs(true)} />
            {envs.problem && <p className="problem small" role="alert">{envs.problem}</p>}
            <RequestEditor draft={draft} onChange={setDraft} />
            {history.items.length === 0 && !col.open && <StartHint onPick={(method, url) => setDraft((d) => ({ ...d, method, url }))} />}
          </section>
          <section aria-label="Response">
            {running && <p className="quiet">Running every request…</p>}
            {runProblem && <p className="problem" role="alert">{runProblem}</p>}
            {pending && <Waiting key={pending.startedAt} since={pending.startedAt} onCancel={() => pending.abort.abort()} />}
            {!sending && current?.error === CANCELLED && <p className="help" role="status">{CANCELLED}</p>}
            {!sending && current?.error && current.error !== CANCELLED && (
              <div className="problem" role="alert">
                <b>Not sent.</b> {current.error}
              </div>
            )}
            {!sending && current?.res && <ResponsePane key={current.id} res={current.res} />}
            {!sending && current && !current.res && !current.error && current.summary && (
              <p className="help">
                This was sent in an earlier session{current.summary.status ? ` and answered ${current.summary.status}` : ''}. Crane keeps only a summary, never the
                answer itself. Send it again to see the answer.
              </p>
            )}
            {!sending && !current && !running && <p className="quiet nothing-yet">The answer shows up here.</p>}
          </section>
        </main>
        )}
        </>
      )}
      {ask && <AskDialog ask={ask} onClose={closeAsk} />}
      {col.review && <SecretReview key={col.review.path + col.review.findings.length} col={col} envs={envs} canSaveAnyway={policy.allowSavingSecrets} />}
      {confirming && envs.active && (
        <ConfirmSend env={envs.active.name} method={spec.method} url={spec.url} onSend={() => void send(true)} onCancel={cancelConfirm} />
      )}
    </div>
  )
}

/** Mounted only while the containers view is open, so status is only polled then. */
function ContainersPage(props: { onAsk: (a: Ask) => void; onUseAddress: (url: string) => void; envId: string | null; envName: string | null }) {
  const boxes = useBoxes()
  return <ContainersView boxes={boxes} {...props} />
}
