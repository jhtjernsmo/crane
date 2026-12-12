import type { Environments } from '../useEnvironments'

export function EnvPicker({ envs, editing, onEdit }: { envs: Environments; editing: boolean; onEdit: () => void }) {
  const { list, active } = envs
  return (
    <div className={`env-pick${active?.production ? ' is-prod' : ''}`}>
      <select value={list.active ?? ''} onChange={(e) => void envs.pick(e.target.value || null)} aria-label="Environment">
        <option value="">No environment</option>
        {list.environments.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
          </option>
        ))}
      </select>
      {active?.production && <span className="prod-tag">production</span>}
      <button type="button" aria-current={editing ? 'page' : undefined} onClick={onEdit}>Environments</button>
    </div>
  )
}
