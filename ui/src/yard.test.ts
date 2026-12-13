import { describe, expect, it } from 'vitest'
import type { StackService } from './api'
import { paintOf, rowsOf } from './yard'

const service = (name: string, ...dependsOn: string[]): StackService => ({ name, image: 'x', ports: [], volumes: [], dependsOn })
const names = (services: StackService[]) => rowsOf(services).map((r) => r.map((s) => s.name))

describe('rowsOf', () => {
  it('puts each service above everything it waits for', () => {
    expect(names([service('web', 'api'), service('api', 'db', 'cache'), service('db'), service('cache')])).toEqual([['db', 'cache'], ['api'], ['web']])
    expect(names([service('a'), service('b', 'a'), service('c', 'a', 'b')])).toEqual([['a'], ['b'], ['c']])
  })
  it('draws every service once, also with a circle or an unknown name', () => {
    expect(names([service('a', 'b'), service('b', 'a'), service('c', 'gone')]).flat().sort()).toEqual(['a', 'b', 'c'])
    expect(rowsOf([])).toEqual([])
  })
})

describe('paintOf', () => {
  it('gives a name the same colour every time', () => {
    expect(paintOf('db')).toBe(paintOf('db'))
    expect(paintOf('a-long-name')).toBeLessThan(5)
  })
})
