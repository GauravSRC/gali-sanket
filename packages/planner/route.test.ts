import { test, expect } from 'vitest'
import { exact, routing, type Task } from './route'
import { graph } from '../../data/demo/grid'
export const config = {
  budget: 30,
  start: 0,
  speed: 15,
  open: false,
  reserve: 0.2,
  seed: 9,
}
export const tasks: Task[] = Array.from({ length: 6 }, (_, i) => ({
  id: String(i),
  node: i,
  kind: i % 2 ? 'issue' : 'audit',
  reports: i,
  mandatory: false,
  age: null,
  zone: i,
  service: 8,
  consequence: null,
  uncertainty: 0,
  reason: 'test',
}))
test('directed travel, service, return and exact allocation', () => {
  const r = routing(graph, config)
  expect(r.cost([tasks[1]]).total).toBeCloseTo(8 + 842 * 0.004)
  expect(r.cost([tasks[1]]).back).toBeGreaterThan(0)
  expect(() => r.cost([tasks[0], tasks[0]])).toThrow()
  expect(exact(r, tasks, () => 1).score).toBe(2)
  expect(() => routing(graph, { ...config, speed: 0 })).toThrow()
  const one = { ...graph, edges: [graph.edges[0]] }
  expect(routing(one, config).cost([tasks[1]]).feasible).toBe(false)
  expect(
    routing(one, { ...config, open: true }).cost([tasks[1]]).feasible,
  ).toBe(true)
  expect(() =>
    routing({ ...graph, edges: [{ from: 0, to: 25, meters: 20 }] }, config),
  ).toThrow()
})

test('every insertion includes asymmetric travel, service and the chosen end', () => {
  for (const open of [false, true]) {
    const engine = routing(graph, { ...config, open })
    const route = tasks.slice(1, 4)
    const { at, delta } = engine.insert(route, tasks[4])
    const alternatives = Array.from({ length: route.length + 1 }, (_, k) =>
      engine.cost([...route.slice(0, k), tasks[4], ...route.slice(k)]),
    )
    expect(engine.cost(route).total + delta).toBeCloseTo(
      Math.min(...alternatives.map((x) => x.total)),
    )
    expect(alternatives[at].end).toBe(open ? (at === route.length ? 4 : 3) : 0)
    expect(engine.path(route).at(-1)).toBe(open ? 3 : 0)
  }
})
