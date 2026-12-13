// How a stack is drawn: containers in rows, each above the ones it waits for.
import type { ContainerView, StackService } from './api'

/** Rows from the bottom up. A service is one row above the highest one it depends on. */
export function rowsOf(services: StackService[]): StackService[][] {
  const byName = new Map(services.map((s) => [s.name, s]))
  const heights = new Map<string, number>()
  const heightOf = (s: StackService, above: ReadonlySet<string>): number => {
    const known = heights.get(s.name)
    if (known !== undefined) return known
    // Rust refuses a circle in crane.toml; this only keeps the drawing from looping.
    const under = s.dependsOn.flatMap((d) => (byName.has(d) && !above.has(d) ? [byName.get(d)!] : []))
    const height = under.length ? 1 + Math.max(...under.map((u) => heightOf(u, new Set([...above, s.name])))) : 0
    heights.set(s.name, height)
    return height
  }
  const rows: StackService[][] = []
  for (const s of services) (rows[heightOf(s, new Set([s.name]))] ??= []).push(s)
  return rows.filter(Boolean)
}

/** The running container of a stack's service. */
export const containerOf = (service: string, stack: string, containers: ContainerView[]) =>
  containers.find((c) => c.stack === stack && c.name === service) ?? null

const PAINTS = 5

/** Which of the container colours a name gets: always the same one. */
export const paintOf = (name: string) => [...name].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 9973, 7) % PAINTS
