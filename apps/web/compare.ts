import {
  policies,
  solve,
  type Graph,
  type Task,
  type Config,
} from '@gali/planner'

export function comparePlans(graph: Graph, tasks: Task[], config: Config) {
  return [
    ...policies.map((policy) => solve(graph, tasks, config, policy)),
    solve(graph, tasks, { ...config, reserve: 0 }),
  ]
}
