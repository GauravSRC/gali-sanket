import { createContext, useContext } from 'react'
import type { Store } from './store'
import type {
  Issue,
  Activity,
  Observation,
  Role,
  Operation,
  EvidenceAsset,
} from '@gali/domain'
import { covers } from '@gali/domain'
import { grid } from '../../data/demo/grid'
import type { Task, Config, VisitPlan } from '@gali/planner'
export type Context = {
  db: Store
  local: boolean
  role: Role
  hi: boolean
  t: (en: string, hi: string) => string
  issues: Issue[]
  events: Activity[]
  results: Observation[]
  queue: Operation[]
  online: boolean
  notify: (msg: string) => void
  sync: () => Promise<void>
  save: (
    a: Pick<Activity, 'target' | 'kind' | 'body' | 'reason'>,
    asset?: EvidenceAsset,
  ) => Promise<string>
  config: Config
  update: (change: Partial<Config>) => void
  tasks: Task[]
  ages: (number | null)[]
  plans: VisitPlan[]
  solving: boolean
  edit: (id: string, changes: Partial<Task>) => void
}
export const ctx = createContext<Context>(null!)
export const useApp = () => useContext(ctx)
export const label = (node: number) => grid[node]?.name ?? 'Checkpoint'
export const nodeFor = (id: string) => grid.findIndex((g) => g.id === id)
export const fmt = (n: number) => (Number.isFinite(n) ? n.toFixed(1) : '∞')
export function agesFor(results: Observation[], local: boolean) {
  return grid.map((g) => {
    const seen = results
      .filter((o) => o.segment === g.id && covers(o))
      .map((o) => Date.parse(o.observed))
    return seen.length
      ? Math.max(0, Math.floor((Date.now() - Math.max(...seen)) / 86400000))
      : local
        ? g.age
        : null
  })
}
export function candidates(
  issues: Issue[],
  ages: (number | null)[],
  adjust: Record<string, Partial<Task>>,
): Task[] {
  const live = issues.filter(
    (i) =>
      !i.duplicate &&
      !['reviewed_resolved', 'observed', 'action_requested'].includes(i.status),
  )
  const tasks: Task[] = live.map((i) => {
    const node = nodeFor(i.segment),
      repair = ['repair_claimed', 'review_required'].includes(i.status)
    return {
      id: i.id,
      node,
      kind: repair ? 'repair' : 'issue',
      zone: grid[node].zone,
      service: repair ? 12 : 9,
      age: ages[node],
      reports: i.reports + issues.filter((j) => j.duplicate === i.id).length,
      consequence: i.consequence,
      uncertainty: repair ? 1 : i.consequence === null ? 0.7 : 0.25,
      mandatory: false,
      reason: repair ? 'Check claimed repair independently' : i.description,
    }
  })
  grid.forEach((g, node) => {
    const age = ages[node]
    if ((age === null || age >= 30) && !tasks.some((t) => t.node === node))
      tasks.push({
        node,
        id: g.id,
        zone: g.zone,
        kind: 'audit',
        age,
        reports: 0,
        consequence: null,
        uncertainty: 0,
        mandatory: false,
        service: 7,
        reason:
          age === null
            ? 'No scoped observation'
            : age + ' days since inspection',
      })
  })
  return tasks.map((t) => ({ ...t, ...adjust[t.id] }))
}
export function download(name: string, value: unknown) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
  )
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}
