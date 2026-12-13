import type { ReactNode } from 'react'

/** The top of a page that is not a request: its name, one line about it, and its actions. */
export function Band({ title, about, children }: { title: string; about?: ReactNode; children?: ReactNode }) {
  return (
    <div className="band">
      <h1>{title}</h1>
      <p className="about">{about}</p>
      {children}
    </div>
  )
}
