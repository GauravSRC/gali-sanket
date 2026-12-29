import {
  type Graph,
  type Config,
  type Task,
  task,
  routing,
  exact,
} from './route'
import w from './weights.json'
export * from './route'
export const policies = [
  'Complaint first',
  'Oldest',
  'Consequence + age',
  'Nearest',
  'Random',
  'No coverage',
  'GaliSanket',
] as const
export type Policy = (typeof policies)[number]
export function random(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0
    return s / 4294967296
  }
}
export function shuffle<T>(xs: T[], seed: number) {
  const rng = random(seed),
    a = xs.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
export function terms(t: Task) {
  const audit = t.kind === 'audit',
    age = t.age === null ? 1 : Math.min(1, t.age / w.saturationDays)
  return {
    consequence: (w.consequence * (t.consequence ?? 0)) / 3,
    age: audit ? 0 : w.age * age,
    review: t.kind === 'repair' ? w.review : 0,
    uncertainty: audit ? 0 : w.uncertainty * t.uncertainty,
    debt: audit ? w.debt * age : 0,
  }
}
export const utility = (t: Task) =>
  Object.values(terms(t)).reduce((a, b) => a + b, 0)
export function frame(all: Task[]) {
  const sorted = all
    .map((t) => task.parse(t))
    .sort((a, b) => a.id.localeCompare(b.id, 'en'))
  if (new Set(sorted.map((t) => t.id)).size !== all.length)
    throw Error('Duplicate task ID')
  const selected = sorted.filter((t) => t.mandatory)
  const groups = new Map<string, Task[]>()
  for (const t of sorted.filter((x) => !x.mandatory)) {
    const k = Number(t.kind === 'audit') + '-' + t.zone
    groups.set(k, [...(groups.get(k) || []), t])
  }
  const order = [...groups.keys()].sort(
    (a, b) =>
      Number(a.slice(2)) - Number(b.slice(2)) || Number(a[0]) - Number(b[0]),
  )
  while (selected.length < Math.min(150, all.length))
    for (const k of order) {
      const queue = groups.get(k)!
      if (queue.length && selected.length < 150) selected.push(queue.shift()!)
    }
  return {
    selected,
    excluded: [...groups.values()]
      .flat()
      .map((t) => ({ id: t.id, reason: 'frame cap' })),
  }
}
export function solve(
  graph: Graph,
  all: Task[],
  config: Config,
  policy: Policy = 'GaliSanket',
) {
  const { selected, excluded } = frame(all),
    r = routing(graph, config)
  if (selected.some((t) => t.node >= graph.nodes))
    throw Error('Unknown checkpoint')
  const must = selected.filter((t) => t.mandatory)
  let route: Task[] = []
  function add(t: Task) {
    const { at, delta } = r.insert(route, t)
    if (Number.isFinite(delta)) route.splice(at, 0, t)
    return delta
  }
  for (const t of must) add(t)
  route = r.improve(route)
  if (
    (!r.cost(route).feasible || route.length !== must.length) &&
    must.length <= 9
  ) {
    const e = exact(r, must, () => 1)
    if (e.best.length === must.length) route = e.best
  }
  const violations: string[] = []
  if (must.length > 150)
    violations.push('Mandatory set exceeds interactive cap')
  if (route.length < must.length) violations.push('Unreachable mandatory stop')
  const mandatoryCost = r.cost(route).total
  if (!r.cost(route).feasible) violations.push('Mandatory route exceeds shift')
  const available = selected.filter((t) => !t.mandatory)
  const sample = shuffle(
    available.filter((t) => t.kind === 'audit'),
    config.seed,
  )
  const target =
    policy === 'GaliSanket'
      ? config.reserve * Math.max(0, config.budget - mandatoryCost)
      : 0
  let spent = 0
  const exploration: string[] = [],
    skipped: string[] = []
  if (!violations.length)
    for (const t of sample) {
      if (spent >= target) break
      const { delta } = r.insert(route, t)
      if (r.cost(route).total + delta <= config.budget + 1e-8) {
        spent += add(t)
        exploration.push(t.id)
      } else skipped.push(t.id)
    }
  const randomOrder = shuffle(available, config.seed)
  const left = new Set(available.filter((t) => !route.includes(t)))
  while (!violations.length && left.size) {
    const room = config.budget - r.cost(route).total
    let choice: Task | undefined,
      best = -Infinity
    for (const t of left) {
      const { delta } = r.insert(route, t)
      if (delta > room + 1e-8 || !Number.isFinite(delta)) continue
      const age = t.age ?? 10000
      let score: number
      switch (policy) {
        case 'Complaint first':
          score = t.reports
          break
        case 'Oldest':
          score = age
          break
        case 'Consequence + age':
          score = (t.consequence ?? 0) / 3 + Math.min(age / 90, 1)
          break
        case 'Nearest':
          score = -(delta - t.service)
          break
        case 'Random':
          score = -randomOrder.indexOf(t)
          break
        case 'No coverage':
          if (t.kind === 'audit') continue
          score = utility(t) / Math.max(0.001, delta)
          break
        default:
          score = utility(t) / Math.max(0.001, delta)
      }
      if (score > best || (score === best && choice && t.id < choice.id)) {
        choice = t
        best = score
      }
    }
    if (!choice) break
    add(choice)
    left.delete(choice)
  }
  route = r.improve(route)
  for (const t of selected.filter((t) => !route.includes(t))) {
    const d = r.insert(route, t).delta
    excluded.push({
      id: t.id,
      reason: !Number.isFinite(d)
        ? 'unreachable'
        : violations.length
          ? 'mandatory conflict'
          : policy === 'No coverage' && t.kind === 'audit'
            ? 'ablation'
            : 'shift allocation',
    })
  }
  const stops = route.map((t) => ({
    ...t,
    terms: terms(t),
    explore: exploration.includes(t.id),
  }))
  return {
    version: 1,
    config,
    policy,
    stops,
    cost: r.cost(route),
    path: r.path(route),
    violations,
    excluded,
    mandatoryCost,
    frame: selected.map((t) => t.id),
    eligible: sample.map((t) => t.id),
    exploration,
    skipped,
    target,
    spent,
    shortfall: Math.max(0, target - spent),
    auditService: route
      .filter((t) => t.kind === 'audit')
      .reduce((s, t) => s + t.service, 0),
    value: route.reduce((s, t) => s + utility(t), 0),
  }
}
export type VisitPlan = ReturnType<typeof solve>
export type PlanStop = VisitPlan['stops'][number]
