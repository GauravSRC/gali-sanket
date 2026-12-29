import { issue, type Issue } from '@gali/domain'
export const key = (i: number) =>
  '4b14f6da-c56d-4cf1-8de3-' + String(i).padStart(12, '0')
export const demo = key(0)
export const zones = [
  'Orchard',
  'Old town',
  'Riverside',
  'Gardens',
  'Market',
  'East bank',
].map((name, i) => ({
  name,
  id: key(101 + i),
  kind: 'demo_grid' as const,
  provenance: 'Original schematic · 2026-12-29',
}))
export const names = [
  'Orchard Gate',
  'Mango Lane',
  'Clock Tower',
  'Library Road',
  'Ferry Lane',
  'River Steps',
  'West Arcade',
  'Station Road',
  'School Gate',
  'Mill Street',
  'Jetty Road',
  'Boat Yard',
  'Rose Walk',
  'Park Gate',
  'Market Road',
  'Tea Lane',
  'Canal Bend',
  'East Ghat',
  'Garden Lane',
  'Temple Turn',
  'Spice Street',
  'Bazaar Gate',
  'Weaver Lane',
  'Embankment',
]
const ages = [
  null,
  48,
  4,
  8,
  null,
  null,
  35,
  6,
  12,
  18,
  null,
  92,
  63,
  13,
  7,
  9,
  56,
  null,
  35,
  19,
  10,
  61,
  null,
  95,
]
export const grid = names.map((name, i) => ({
  id: key(1 + i),
  name,
  node: i,
  zone: Math.floor(i / 12) * 3 + Math.floor((i % 6) / 2),
  age: ages[i],
  x:
    76 +
    (i % 6) * 122 +
    [10, -18, 9, -5][Math.floor(i / 6)] +
    [0, 3, -10, 5, 8, -5][i % 6],
  y: 86 + Math.floor(i / 6) * 108 + [4, -13, 1, -8, 16, -3][i % 6],
}))
export type RoadSegment = (typeof grid)[number]
export type ServiceZone = (typeof zones)[number]
export const edges = grid.flatMap(({ node: i }) =>
  [...(i % 6 === 5 ? [] : [i + 1]), ...(i >= 18 ? [] : [i + 6])].flatMap(
    (j) => {
      const m = 410 + ((i * 113 + j) % 305)
      return [
        { from: i, to: j, meters: m },
        ...(i === 8 || i === 15 ? [] : [{ from: j, to: i, meters: m + 20 }]),
      ]
    },
  ),
)
export const graph = { id: 'grid-1', date: '2026-12-29', nodes: 24, edges }
export const seeds: Issue[] = [14, 8, 7, 15, 20, 3, 10, 16].map((node, i) =>
  issue.parse({
    id: key(201 + i),
    workspace: demo,
    v: 1,
    revision: 1,
    created: '2026-12-22T09:00:00.000Z',
    server: null,
    actor: 'Demo resident',
    source: 'demo',
    segment: grid[node].id,
    description: [
      'Pothole near the stalls',
      'Crosswise crack by the crossing',
      'Repair claimed · view obstructed',
      'Broken road edge',
      'Cracking by the loading bay',
      'Long crack at the bend',
      'Surface dip near jetty',
      'Patch breaking up',
    ][i],
    status: i === 2 ? 'repair_claimed' : 'triaged',
    category: ['D40', 'D10', 'D40', 'other', 'D20', 'D00', 'other', 'D40'][i],
    reports: [17, 6, 4, 5, 3, 2, 1, 1][i],
    reporters: [4, 3, 1, 2, 1, 2, 1, 1][i],
    duplicate: null,
    consequence: [3, 3, 2, 2, 1, 1, null, 2][i],
  }),
)
export const sourceReports = seeds.flatMap((s, i) =>
  Array.from({ length: s.reports }, (_, j) => ({
    ...s,
    id: key(1000 + 100 * i + j),
    duplicate: s.id,
    reports: 1,
    reporters: 1,
    actor: 'Demo reporter ' + (1 + (j % (s.reporters || 1))),
  })),
)
