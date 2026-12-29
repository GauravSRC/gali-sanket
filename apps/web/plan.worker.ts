import { solve, policies } from '@gali/planner'
self.onmessage = ({ data: { graph, tasks, config } }) => {
  try {
    postMessage({
      plans: [
        ...policies.map((p) => solve(graph, tasks, config, p)),
        solve(graph, tasks, { ...config, reserve: 0 }),
      ],
    })
  } catch (e) {
    postMessage({ error: String(e) })
  }
}
