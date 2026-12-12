import { useEffect, useRef, useState } from 'react'
import type { ImageView, PortMap } from '../api'
import { formatBytes } from '../format'
import { type Row, row } from '../request'
import type { Boxes } from '../useBoxes'
import type { Ask } from './AskDialog'
import { Band } from './Band'
import { KeyValueTable } from './KeyValueTable'
import { LooseContainers, StackYard } from './Yard'

/** Ports below 1024 need special rights on the host, so 80 becomes 8080. */
export const hostPortFor = (p: number) => (p < 1024 ? 8000 + p : p)

/** `postgres:16-alpine` becomes `postgres`, `ghcr.io/org/api:1` becomes `api`. */
export const nameFor = (image: string) =>
  (image.split('/').pop() ?? 'box').split(/[:@]/)[0].toLowerCase().replace(/[^a-z0-9_.-]/g, '-').replace(/^[^a-z0-9]+/, '') || 'box'

function PullForm({ boxes }: { boxes: Boxes }) {
  const [name, setName] = useState('')
  const p = boxes.pulling
  const pct = p?.progress && p.progress.total > 0 ? Math.round((p.progress.done / p.progress.total) * 100) : null
  return (
    <form
      className="pad pull-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (name.trim()) void boxes.pull(name.trim()).then((ok) => ok && setName(''))
      }}
    >
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="postgres:16-alpine" aria-label="Image to pull" spellCheck={false} disabled={p !== null} />
      <button type="submit" className="btn-quiet" disabled={p !== null || !name.trim()}>Pull</button>
      {p && (
        <div className="pull-progress" role="status">
          <span className="small">{p.progress?.step ?? 'Starting'} {p.name}{pct !== null && ` ${pct}%`}</span>
          <div className="beam"><b className="down" style={{ width: `${pct ?? 5}%` }} /></div>
        </div>
      )}
    </form>
  )
}

function RunForm({ boxes, image, onDone }: { boxes: Boxes; image: ImageView; onDone: () => void }) {
  const [name, setName] = useState(nameFor(image.name))
  const [ports, setPorts] = useState<Row[]>(() => image.exposedPorts.map((p) => row(String(hostPortFor(p)), String(p))))
  const [env, setEnv] = useState<Row[]>([])
  const [args, setArgs] = useState('')
  const portMaps = (): PortMap[] | null => {
    const maps = ports.filter((r) => r.name.trim() || r.value.trim()).map((r) => ({ host: Number(r.name), container: Number(r.value) }))
    return maps.every((m) => Number.isInteger(m.host) && Number.isInteger(m.container) && m.host > 0 && m.host < 65536 && m.container > 0 && m.container < 65536) ? maps : null
  }
  const bad = portMaps() === null
  return (
    <form
      className="run-form"
      aria-label="Run a container"
      onSubmit={(e) => {
        e.preventDefault()
        const maps = portMaps()
        if (!maps) return
        void boxes
          .run({
            name: name.trim(),
            image: image.name,
            ports: maps,
            env: env.filter((r) => r.on && r.name.trim()).map((r) => [r.name.trim(), r.value]),
            args: args.trim() ? args.trim().split(/\s+/) : null,
          })
          .then((ok) => ok && onDone())
      }}
    >
      <div className="row-gap">
        <h2>Run {image.name}</h2>
        <button type="button" className="link push" onClick={onDone}>Cancel</button>
      </div>
      <label className="net-field">
        <span className="lbl">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Container name" spellCheck={false} />
      </label>
      <div className="net-field">
        <span className="lbl">Ports: this computer → container</span>
        <KeyValueTable label="Ports" rows={ports} onChange={setPorts} toggles={false} placeholders={['8080', '80']} />
        {bad && <span className="small bad-text">Ports are numbers from 1 to 65535.</span>}
        <span className="small quiet">Opened on 127.0.0.1 only, so nothing else on your network can reach them.</span>
      </div>
      <div className="net-field">
        <span className="lbl">Environment variables</span>
        <KeyValueTable label="Container env" rows={env} onChange={setEnv} />
      </div>
      <label className="net-field">
        <span className="lbl">Command (optional)</span>
        <input value={args} onChange={(e) => setArgs(e.target.value)} placeholder="the image's own" aria-label="Command" spellCheck={false} />
      </label>
      <div className="dialog-foot">
        <button type="submit" className="btn-main" disabled={bad || !name.trim()}>Run</button>
      </div>
    </form>
  )
}

function Logs({ text }: { text: string }) {
  const box = useRef<HTMLPreElement>(null)
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight
  }, [text])
  return <pre className="code logs" ref={box} aria-label="Container log">{text || 'Nothing written yet.'}</pre>
}

function NoStack({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="start">
      <p>
        A collection can describe the services it needs in a <span className="mono">crane.toml</span>, and Crane starts them together. Open a folder under Saved first.
      </p>
      <button type="button" className="link" onClick={onCreate}>Create crane.toml in the open folder</button>
    </div>
  )
}

function ImageList({ boxes, onRun, onAsk }: { boxes: Boxes; onRun: (i: ImageView) => void; onAsk: (a: Ask) => void }) {
  const askRemove = (i: ImageView) =>
    onAsk({ title: `Remove ${i.name}?`, text: 'The image is deleted from this computer. You can pull it again.', yes: 'Remove', danger: true, onYes: () => void boxes.removeImage(i.name) })
  const images = boxes.status?.images
  return (
    <aside>
      <h2 className="pad side-title">Images</h2>
      <PullForm boxes={boxes} />
      {images?.length === 0 && <p className="quiet small pad">Pull an image to start, like postgres:16-alpine or redis:7.</p>}
      <ul className="images">
        {images?.map((i) => (
          <li key={i.name} className="leaf">
            <button type="button" onClick={() => onRun(i)} title={`Run ${i.name}`}>
              <span className="u mono">{i.name}</span>
              <span className="meta">{formatBytes(i.size)}{i.exposedPorts.length > 0 && `, port ${i.exposedPorts.join(', ')}`}</span>
            </button>
            <button type="button" className="del-file" aria-label={`Remove ${i.name}`} title="Remove image" onClick={() => askRemove(i)}>
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1 1l8 8M9 1l-8 8" stroke="currentColor" strokeWidth="1.5" /></svg>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  )
}

export function ContainersView({ boxes, onUseAddress, onAsk, envId, envName }: {
  boxes: Boxes
  onUseAddress: (url: string) => void
  onAsk: (a: Ask) => void
  envId: string | null
  envName: string | null
}) {
  const [running, setRunning] = useState<ImageView | null>(null)
  const s = boxes.status
  if (s && !s.available) {
    return (
      <>
        <Band title="Containers" />
        <main className="whole">
          <section><p className="help">{s.problem ?? 'Containers are not available here.'}</p></section>
        </main>
      </>
    )
  }
  const containers = s?.containers ?? []
  const current = containers.find((c) => c.name === boxes.selected) ?? null
  const stack = boxes.stack?.exists ? boxes.stack : null
  const drawn = new Set(stack?.services.map((x) => x.name))
  const loose = containers.filter((c) => !(stack && c.stack === stack.name && drawn.has(c.name)))
  const up = containers.filter((c) => c.running).length
  const actions = { boxes, onUseAddress, onAsk }
  return (
    <>
      <Band title="Containers" about={containers.length ? `${up} of ${containers.length} running` : 'None running'}>
        {stack?.running && <button type="button" className="band-main" onClick={() => void boxes.stackDown()}>Stop stack</button>}
        {stack && !stack.running && (
          <button type="button" className="band-main" disabled={boxes.starting !== null || stack.problem !== null} onClick={() => void boxes.stackUp(envId)}>
            {boxes.starting ? 'Starting…' : 'Start stack'}
          </button>
        )}
      </Band>
      <ImageList boxes={boxes} onRun={setRunning} onAsk={onAsk} />
      <main className="half">
        <section>
          {boxes.problem && <p className="problem" role="alert">{boxes.problem}</p>}
          {running ? (
            <RunForm key={running.name} boxes={boxes} image={running} onDone={() => setRunning(null)} />
          ) : (
            <>
              {stack ? <StackYard stack={stack} envName={envName} {...actions} /> : boxes.stack && <NoStack onCreate={() => void boxes.createStack()} />}
              <LooseContainers containers={loose} {...actions} />
              {s && containers.length === 0 && <p className="quiet">No containers running. {stack ? 'Start the stack, or pick' : 'Pick'} an image on the left to run one on its own.</p>}
            </>
          )}
        </section>
        <section className="log-pane">
          {current ? (
            <>
              <h2>{current.name}</h2>
              <Logs text={boxes.logs} />
            </>
          ) : (
            <p className="quiet">Pick a container to see what it writes.</p>
          )}
          <p className="small quiet">Containers run in Crane's own engine: rootless, in their own namespaces, with no internet.</p>
        </section>
      </main>
    </>
  )
}
