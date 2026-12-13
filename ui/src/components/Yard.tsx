import type { ContainerView, StackInfo } from '../api'
import type { Boxes } from '../useBoxes'
import { containerOf, paintOf, rowsOf } from '../yard'
import type { Ask } from './AskDialog'

interface Actions {
  boxes: Boxes
  onUseAddress: (url: string) => void
  onAsk: (a: Ask) => void
}

const stateOf = (c: ContainerView) => (c.running ? 'running' : `stopped${c.exitCode !== null ? ` (${c.exitCode})` : ''}`)

/** One container, drawn as one. Dashed when it is not running. */
function Block({ c, doing, boxes, onUseAddress, onAsk }: { c: ContainerView; doing?: string } & Actions) {
  const askRemove = () =>
    onAsk({ title: `Remove ${c.name}?`, text: 'The container stops and its files are deleted. Its log is kept.', yes: 'Remove', danger: true, onYes: () => void boxes.remove(c.name) })
  return (
    <li className={`block paint-${paintOf(c.name)}${c.running ? '' : ' off'}${boxes.selected === c.name ? ' sel' : ''}`}>
      <button type="button" className="block-main" aria-pressed={boxes.selected === c.name} onClick={() => boxes.select(c.name)} title={`Show what ${c.name} writes`}>
        <span className="block-name">{c.name}</span>
        <span className="block-state">{doing ?? stateOf(c)}</span>
        <span className="mono block-image">{c.image}</span>
      </button>
      <div className="block-actions">
        {c.ports.map((p) => (
          <button key={p.host} type="button" className="mono" title="Use this address in a request" onClick={() => onUseAddress(`localhost:${p.host}`)}>
            localhost:{p.host}
          </button>
        ))}
        <span className="push" />
        {c.running && <button type="button" onClick={() => void boxes.stop(c.name)}>Stop</button>}
        {!c.stack && <button type="button" onClick={askRemove}>Remove</button>}
      </div>
    </li>
  )
}

/** The open folder's stack, standing on the ground in the order it starts. */
export function StackYard({ stack, envName, ...actions }: { stack: StackInfo; envName: string | null } & Actions) {
  const { boxes } = actions
  const rows = rowsOf(stack.services).reverse()
  return (
    <div className="stack" role="group" aria-label="Stack">
      <div className="row-gap">
        <h2>{stack.name}</h2>
        <span className="quiet push">from crane.toml</span>
      </div>
      <p className="quiet">
        Crane starts the bottom row first.{' '}
        {!stack.running && <>Variables come from {envName ? <b>{envName}</b> : 'the environment you pick at the top'}.</>}
      </p>
      {stack.problem && <p className="problem">{stack.problem}</p>}
      <div className="yard">
        {rows.map((row) => (
          <ul key={row[0].name} className="yard-row">
            {row.map((s) => {
              const c = containerOf(s.name, stack.name, boxes.status?.containers ?? [])
              const doing = boxes.starting?.[s.name]
              if (c) return <Block key={s.name} c={c} doing={doing} {...actions} />
              return (
                <li key={s.name} className={`block off paint-${paintOf(s.name)}`}>
                  <div className="block-main">
                    <span className="block-name">{s.name}</span>
                    <span className="block-state">{doing ?? (s.dependsOn.length ? `after ${s.dependsOn.join(', ')}` : 'not started')}</span>
                    <span className="mono block-image">{s.image}</span>
                  </div>
                  <div className="block-actions"><span className="mono">{s.ports.join(', ')}</span></div>
                </li>
              )
            })}
          </ul>
        ))}
      </div>
    </div>
  )
}

/** Containers started one by one from an image. */
export function LooseContainers({ containers, ...actions }: { containers: ContainerView[] } & Actions) {
  if (containers.length === 0) return null
  return (
    <ul className="loose" aria-label="Containers">
      {containers.map((c) => <Block key={c.name} c={c} {...actions} />)}
    </ul>
  )
}
