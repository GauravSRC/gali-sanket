import { graph, grid } from '../data/demo/grid'
import { random, type Task } from '@gali/planner'
export const families = [
  'Uniform',
  'Uneven',
  'Burst',
  'Repairs',
  'Clustered',
  'Missing CV',
  'Disconnected',
  'Healthy',
  'Quiet healthy',
]
export function world(f: number, seed: number) {
  const rng = random(seed * 7919 + f * 107),
    truth = new Set<number>(),
    success = new Set<number>(),
    recent = new Set<number>()
  const tasks: Task[] = []
  const image_signal_source = f === 5 || f === 7 ? 'absent' : 'synthetic-noise'
  for (const { node, zone } of grid) {
    const quiet = zone % 3 === 2
    let positive =
      rng() <
      (f === 7
        ? 0
        : f === 8
          ? quiet
            ? 0
            : 0.7
          : f === 4
            ? zone === seed % 6
              ? 0.95
              : 0.12
            : 0.34)
    const reports =
      rng() <
      (positive
        ? [1, 8].includes(f) && quiet
          ? 0.08
          : 0.8
        : f === 2
          ? 0.5
          : 0.09)
    const repair = f === 3 && reports && rng() < 0.6
    if (repair && rng() < 0.6) positive = false
    if (positive) truth.add(node)
    if (rng() < 0.92) success.add(node)
    const age =
      f === 0
        ? Math.floor(rng() * 29)
        : rng() < (quiet ? 0.6 : 0.17)
          ? null
          : Math.floor(rng() * (f === 3 ? 140 : 75))
    if (age !== null && age < 30) recent.add(node)
    if (!reports && recent.has(node)) continue
    const uncertainty =
      image_signal_source === 'absent' ? 0 : f === 2 ? 1 - rng() ** 3 : rng()
    tasks.push({
      id: String(node),
      node,
      zone,
      age,
      kind: repair ? 'repair' : reports ? 'issue' : 'audit',
      reports: reports
        ? 1 + Math.floor(rng() * (f === 2 && zone === 4 ? 90 : 5))
        : 0,
      service: repair ? 12 : reports ? 9 : 7,
      consequence: reports ? 1 + Math.floor(rng() * 3) : null,
      mandatory: f === 6 && node === 13,
      uncertainty,
      reason: reports ? 'reported' : 'gap',
    })
  }
  const network = {
    ...graph,
    id: 'grid-v1-' + f + '-' + seed,
    edges: graph.edges.filter((e) =>
      f === 6
        ? e.from !== 23 && e.to !== 23
        : f === 4 && seed % 2
          ? e.from < e.to || e.from % 3 !== 0
          : true,
    ),
  }
  return {
    allowed: { tasks, network },
    truth,
    success,
    recent,
    image_signal_source,
  }
}
