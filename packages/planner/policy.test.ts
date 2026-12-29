import { test, expect } from 'vitest'
import { graph } from '../../data/demo/grid'
import { policies, solve, utility, routing, frame, type Task } from './index'
const config = {
  start: 14,
  open: false,
  budget: 65,
  speed: 12,
  reserve: 0.2,
  seed: 16,
}
const tasks: Task[] = Array.from({ length: 200 }, (_, i) => ({
  id: String(i),
  node: i % 24,
  zone: i % 6,
  service: 10,
  mandatory: i === 199,
  kind: i % 2 ? 'issue' : 'audit',
  reports: 0,
  age: null,
  consequence: null,
  uncertainty: 0,
  reason: 'test',
}))
test('shared frame, repeatable exploration, full directed recost', () => {
  expect(frame(tasks).selected.length).toBe(150)
  const a = solve(graph, tasks, config)
  expect(a).toEqual(solve(graph, [...tasks].reverse(), config))
  expect(a.exploration.length).toBeGreaterThan(0)
  for (const p of policies) {
    const b = solve(graph, tasks, config, p)
    expect(b.frame).toEqual(a.frame)
    expect(b.cost).toEqual(routing(graph, config).cost(b.stops))
    expect(b.cost.feasible).toBe(true)
    expect(b.stops.some((t) => t.id === '199')).toBe(true)
  }
  expect(
    solve(graph, tasks, { ...config, budget: 2 }).violations.length,
  ).toBeGreaterThan(0)
  expect(utility({ ...tasks[1], reports: 999 })).toBe(utility(tasks[1]))
})
