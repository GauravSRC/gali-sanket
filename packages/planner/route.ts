import { z } from 'zod'
export const network = z.object({
  id: z.string(),
  date: z.string(),
  nodes: z.number().int().min(1).max(400),
  edges: z.array(
    z.object({
      from: z.number().int().nonnegative(),
      to: z.number().int().nonnegative(),
      meters: z.number().positive(),
    }),
  ),
})
export const task = z.object({
  id: z.string(),
  node: z.number().int().nonnegative(),
  zone: z.number(),
  kind: z.enum(['issue', 'audit', 'repair']),
  service: z.number().positive(),
  age: z.number().nonnegative().nullable(),
  reports: z.number().int().nonnegative(),
  consequence: z.number().min(1).max(3).nullable(),
  uncertainty: z.number().min(0).max(1),
  mandatory: z.boolean(),
  reason: z.string(),
})
export const settings = z.object({
  start: z.number().int().nonnegative(),
  budget: z.number().positive(),
  speed: z.number().positive(),
  open: z.boolean(),
  seed: z.number().int(),
  reserve: z.number().min(0).max(1),
})
export type Task = z.infer<typeof task>
export type Config = z.infer<typeof settings>
export type Graph = z.infer<typeof network>
export function routing(graph: Graph, config: Config) {
  const { nodes: n, edges } = network.parse(graph),
    { speed, start, open, budget } = settings.parse(config)
  const matrix = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity)),
  )
  const next = matrix.map((row) => row.map((_, i) => i))
  if (start >= n) throw Error('Invalid depot')
  for (const { from: i, to: j, meters } of edges) {
    if (i >= n || j >= n) throw Error('Invalid edge')
    matrix[i][j] = Math.min(matrix[i][j], (meters * 0.06) / speed)
  }
  for (let k = 0; k < n; k++)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const d = matrix[i][k] + matrix[k][j]
        if (d < matrix[i][j]) {
          matrix[i][j] = d
          next[i][j] = next[i][k]
        }
      }
  function cost(stops: Task[]) {
    let node = start,
      travel = 0,
      service = 0
    const seen = new Set()
    for (const t of stops) {
      if (seen.has(t.id) || t.node >= n) throw Error('Repeated or invalid stop')
      seen.add(t.id)
      travel += matrix[node][t.node]
      service += t.service
      node = t.node
    }
    const back = open ? 0 : matrix[node][start]
    travel += back
    return {
      travel,
      back,
      service,
      total: travel + service,
      feasible: travel + service <= budget + 1e-8,
      end: open ? node : start,
    }
  }
  function path(stops: Task[]) {
    if (!Number.isFinite(cost(stops).total)) return []
    let i = start
    const points = [start]
    for (const j of [...stops.map((t) => t.node), ...(open ? [] : [start])])
      while (i !== j) {
        i = next[i][j]
        points.push(i)
      }
    return points
  }
  function insert(route: Task[], t: Task) {
    let best = Infinity,
      at = 0
    for (let k = 0; k <= route.length; k++) {
      const a = route[k - 1]?.node ?? start,
        b = route[k]?.node ?? (open ? null : start)
      const delta =
        t.service +
        matrix[a][t.node] +
        (b === null ? 0 : matrix[t.node][b] - matrix[a][b])
      if (delta < best) {
        best = delta
        at = k
      }
    }
    return { delta: best, at }
  }
  function improve(route: Task[]) {
    let best = cost(route).total
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < route.length - 1; i++)
        for (let j = i + 2; j <= route.length; j++) {
          const alt = [
            ...route.slice(0, i),
            ...route.slice(i, j).reverse(),
            ...route.slice(j),
          ]
          const total = cost(alt).total
          if (total < best - 1e-8) {
            best = total
            route = alt
          }
        }
    }
    return route
  }
  return { cost, path, insert, improve, matrix }
}
export type Engine = ReturnType<typeof routing>
export function exact(
  engine: Engine,
  tasks: Task[],
  value: (t: Task) => number,
) {
  if (tasks.length > 9) throw Error('Exact comparator accepts at most nine')
  let score = -Infinity,
    best: Task[] = [],
    time = Infinity
  function walk(route: Task[], left: Task[], sum: number) {
    const c = engine.cost(route)
    if (!c.feasible) return
    if (
      !left.some((t) => t.mandatory) &&
      (sum > score || (sum === score && c.total < time))
    ) {
      best = route
      score = sum
      time = c.total
    }
    for (const t of left)
      walk(
        [...route, t],
        left.filter((x) => x !== t),
        sum + value(t),
      )
  }
  walk([], tasks, 0)
  return { best, score, time }
}
