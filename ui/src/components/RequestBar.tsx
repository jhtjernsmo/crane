import { METHODS } from '../api'

interface Props {
  method: string
  url: string
  sending: boolean
  onMethod: (m: string) => void
  onUrl: (u: string) => void
  onSend: () => void
}

/** The top of a request. Its colour follows the method, so a DELETE is never a surprise. */
export function RequestBar({ method, url, sending, onMethod, onUrl, onSend }: Props) {
  return (
    <form
      className="band"
      onSubmit={(e) => {
        e.preventDefault()
        onSend()
      }}
    >
      <span className="verb">
        <select value={method} onChange={(e) => onMethod(e.target.value)} aria-label="Method">
          {METHODS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
      </span>
      <input
        className="path"
        value={url}
        onChange={(e) => onUrl(e.target.value)}
        placeholder="localhost:8080/api or api.github.com/zen"
        aria-label="Address"
        spellCheck={false}
        autoFocus
      />
      <button className="band-main" disabled={sending} title="Ctrl Enter">
        {sending ? 'Sending…' : 'Send'}
      </button>
    </form>
  )
}
