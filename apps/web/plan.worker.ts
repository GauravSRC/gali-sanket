import { comparePlans } from './compare'
self.onmessage = ({ data: { graph, tasks, config } }) => {
  try {
    postMessage({ plans: comparePlans(graph, tasks, config) })
  } catch (e) {
    postMessage({ error: String(e) })
  }
}
