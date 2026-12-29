import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { writeFileSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { families, world } from './worlds'
import { solve, policies, random, exact, routing, utility } from '@gali/planner'
import { grid, graph } from '../data/demo/grid'
const sha = execFileSync('git', ['rev-parse', 'HEAD'], {
  encoding: 'utf8',
}).trim()
const code = createHash('sha256')
for (const f of [
  'experiments/worlds.ts',
  'experiments/run.ts',
  'packages/planner/index.ts',
  'packages/planner/route.ts',
  'packages/planner/weights.json',
])
  code.update(readFileSync(f))
const source = code.digest('hex')
const labels = [...policies, 'Reserve 0%', 'Reserve 10%', 'Reserve 30%']
const definitions = {
  discoveries: 'distinct true target checkpoints / allotted shift',
  perHour: 'discoveries / allotted hours',
  activeRate: 'discoveries / used hours excluding empty routes',
  utilization: 'used / allotted minutes',
  unspent: 'unused minutes',
  travel: 'travel minutes including return',
  service: 'field minutes',
  time: 'used minutes',
  completion: 'completed stops per shift',
  staleReduction: 'previously unknown or stale units newly covered',
  coverage: 'recent / 24 checkpoints',
  minimumZone: 'lowest zone recent / 4 checkpoints',
  explorationDone: 'completed sampled visits',
  explorationIntent: 'scheduled sampled visits',
  target: 'reserve target minutes',
  inserted: 'reserve insertion minutes',
  delayed: 'unvisited known consequence 3 tasks',
  desk: '3 desk minutes per finding',
  infeasible: 'fraction with constraint violations',
}
type Metrics = Record<string, number | null>
const raw: string[] = [],
  sets = new Map<string, Metrics[]>()
const add = (key: string, r: Metrics) => {
  if (!sets.has(key)) sets.set(key, [])
  sets.get(key)!.push(r)
}
const budgets = [20, 60, 100]
for (let seed = 101; seed <= 130; seed++)
  for (const [f, family] of families.entries()) {
    const {
      allowed: { tasks, network },
      truth,
      success,
      recent,
      image_signal_source,
    } = world(f, seed)
    for (const budget of budgets)
      for (const [i, policy] of labels.entries()) {
        const config = {
          budget,
          speed: 14,
          start: 13,
          open: false,
          reserve: [0, 0.1, 0.3][i - 7] ?? 0.2,
          seed,
        }
        const plan = solve(network, tasks, config, policies[i] || 'GaliSanket')
        const valid = !plan.violations.length,
          executed = valid ? plan.stops.filter((t) => success.has(t.node)) : []
        const covered = new Set([...recent, ...executed.map((x) => x.node)])
        const discoveries = executed.filter((t) => truth.has(t.node)).length
        const time = valid ? plan.cost.total : 0
        const metrics: Metrics = {
          discoveries,
          perHour: (discoveries * 60) / budget,
          activeRate: time ? (discoveries * 60) / time : null,
          utilization: time / budget,
          unspent: budget - time,
          travel: valid ? plan.cost.travel : 0,
          service: valid ? plan.cost.service : 0,
          time,
          completion: executed.length,
          staleReduction: covered.size - recent.size,
          coverage: covered.size / 24,
          minimumZone: Math.min(
            ...Array.from(
              { length: 6 },
              (_, z) =>
                grid.filter((g) => g.zone === z && covered.has(g.node)).length /
                4,
            ),
          ),
          explorationDone: executed.filter((t) => t.explore).length,
          explorationIntent: plan.exploration.length,
          target: plan.target,
          inserted: plan.spent,
          delayed: tasks.filter(
            (t) => t.consequence === 3 && !executed.some((s) => s.id === t.id),
          ).length,
          desk: 3 * discoveries,
          infeasible: Number(!valid),
        }
        raw.push(
          JSON.stringify({
            seed,
            family,
            policy,
            config,
            sha,
            source,
            graph: network.id,
            image_signal_source,
            candidates: tasks.length,
            exclusions: plan.excluded,
            selected: plan.stops.map((x) => x.id),
            executed: executed.map((x) => x.id),
            violations: plan.violations,
            metrics,
          }),
        )
        add(family + budget + policy, metrics)
        add('seed' + seed + policy, metrics)
      }
  }
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length
const keys = Object.keys(definitions)
const values = (a: Metrics[], k: string) =>
  a.map((x) => x[k]).filter((v): v is number => v !== null)
for (const p of labels)
  for (let seed = 101; seed <= 130; seed++) {
    const r = sets.get('seed' + seed + p)!
    add(
      'All0' + p,
      Object.fromEntries(keys.map((k) => [k, mean(values(r, k))])),
    )
  }
const rows = []
for (const family of ['All', ...families])
  for (const budget of family === 'All' ? [0] : budgets)
    for (const policy of labels) {
      const r = sets.get(family + budget + policy)!
      const metrics = Object.fromEntries(
        keys.map((k) => {
          const v = values(r, k),
            rng = random(89312)
          if (!v.length) return [k, [null, null, null]]
          const boot = Array.from({ length: 500 }, () =>
            mean(
              Array.from(
                { length: v.length },
                () => v[Math.floor(rng() * v.length)],
              ),
            ),
          ).sort((a, b) => a - b)
          return [k, [mean(v), boot[12], boot[487]]]
        }),
      )
      rows.push({ policy, family, budget, n: r.length, metrics })
    }
const toy = world(2, 3).allowed.tasks.slice(0, 7),
  cfg = { start: 13, budget: 50, speed: 14, open: false, reserve: 0, seed: 3 }
const comparator = {
  exact: exact(routing(graph, cfg), toy, utility).score,
  heuristic: solve(graph, toy, cfg).value,
}
const registry = {
  status: 'measured in simulation',
  dataType: 'synthetic',
  version: 1,
  sha,
  source,
  timestamp: new Date().toISOString(),
  runs: raw.length,
  definitions,
  interval: '95% bootstrap worlds, 500 draws',
  comparator,
  rows,
}
writeFileSync('experiments/runs.jsonl.gz', gzipSync(raw.join('\n')))
writeFileSync('apps/web/public/results.json', JSON.stringify(registry))
console.log(
  raw.length,
  comparator,
  rows
    .slice(0, 10)
    .map((r) => [r.policy, r.metrics.discoveries[0], r.metrics.coverage[0]]),
)
