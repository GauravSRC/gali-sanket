import { z } from 'zod'
export const uid = () => crypto.randomUUID()
export const roles = z.enum(['resident', 'inspector', 'reviewer', 'owner'])
export type Role = z.infer<typeof roles>
export const status = z.enum([
  'submitted',
  'triaged',
  'inspection_planned',
  'observed',
  'action_requested',
  'repair_claimed',
  'review_required',
  'needs_more_evidence',
  'reviewed_resolved',
  'reopened',
])
export const findings = z.enum([
  'observed_defect',
  'no_target_defect_observed',
  'inadequate_view',
  'not_assessed',
  'unsupported_category',
])
export const classes = ['D00', 'D10', 'D20', 'D40'] as const
export const category = z.enum([...classes, 'other', 'not_assessed'])
export const transitions: Record<z.infer<typeof status>, string[]> = {
  submitted: [
    'triaged',
    'inspection_planned',
    'observed',
    'needs_more_evidence',
  ],
  triaged: ['inspection_planned', 'observed', 'action_requested'],
  inspection_planned: ['observed', 'needs_more_evidence'],
  observed: [
    'action_requested',
    'needs_more_evidence',
    'review_required',
    'reviewed_resolved',
  ],
  action_requested: ['repair_claimed', 'observed'],
  repair_claimed: ['review_required', 'observed', 'needs_more_evidence'],
  review_required: ['observed', 'reviewed_resolved', 'needs_more_evidence'],
  needs_more_evidence: ['observed', 'inspection_planned'],
  reviewed_resolved: ['reopened'],
  reopened: ['observed', 'inspection_planned', 'action_requested'],
}
export function authorize(
  from: keyof typeof transitions,
  to: string,
  role: Role | 'model',
  reason: string,
  independent = false,
) {
  if (
    !transitions[from].includes(to) ||
    !reason.trim() ||
    !['reviewer', 'owner'].includes(role) ||
    (to === 'reviewed_resolved' && !independent)
  )
    throw Error(
      'Requires an allowed human decision, reason and independent inspection for closure',
    )
}
const uuid = z.string().uuid(),
  time = z.string().datetime()
export const base = z.object({
  id: uuid,
  workspace: uuid,
  v: z.literal(1),
  revision: z.number().int().nonnegative(),
  created: time,
  server: time.nullable(),
  actor: z.string(),
  source: z.enum(['demo', 'user', 'worker', 'server']),
})
export const outcome = base.extend({
  issue: uuid,
  segment: uuid,
  observed: time,
  finding: findings,
  category,
  scope: z.string(),
  note: z.string(),
  independent: z.boolean(),
})
export function covers(r: z.infer<typeof outcome>) {
  return (
    !!r.scope.trim() &&
    ['observed_defect', 'no_target_defect_observed'].includes(r.finding)
  )
}
export const issue = base.extend({
  segment: uuid,
  description: z.string().min(1).max(1000),
  category,
  status,
  reports: z.number().int().positive(),
  reporters: z.number().nullable(),
  duplicate: uuid.nullable(),
  consequence: z.number().int().min(1).max(3).nullable(),
  pin: z
    .tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)])
    .optional(),
})
export type Issue = z.infer<typeof issue>
export type Observation = z.infer<typeof outcome>
export function compatible(a: Issue, b: Issue) {
  return (
    a.id !== b.id &&
    a.workspace === b.workspace &&
    a.segment === b.segment &&
    a.category === b.category &&
    a.category !== 'not_assessed' &&
    Math.abs(Date.parse(a.created) - Date.parse(b.created)) <= 604800000
  )
}
export const syncState = z.enum([
  'pending',
  'sending',
  'acknowledged',
  'retryable',
  'conflict',
  'permanent_failure',
])
export const event = base.extend({
  target: uuid,
  kind: z.enum([
    'report',
    'inspection',
    'decision',
    'plan',
    'link',
    'claim',
    'flag',
  ]),
  reason: z.string().min(1),
  body: z.record(z.string(), z.unknown()),
  media: z.string().nullable().optional(),
  expected: z.number().int().nonnegative(),
})
export type Activity = z.infer<typeof event>
export type Operation = {
  id: string
  event: Activity
  state: z.infer<typeof syncState>
  error?: string
  path?: string
}
export type Workspace = { id: string; name: string; channel: string }
export type Membership = { workspace: string; user: string; role: Role }
export type ModelSuggestion = {
  hash: string
  category: string
  raw: number
  box: number[]
  calibrated: number | null
}
export type EvidenceAsset = {
  id: string
  original: Blob
  derivative: Blob
  hash: string
  qualityOverride?: string
}
export type Report = Issue & { landmark?: string; duration?: string }
export type InspectionResult = Observation
export type RepairClaim = Activity & { kind: 'claim' }
export type ReviewDecision = Activity & { kind: 'decision' }
export type ModelChannel = {
  id: string
  workspace: string
  slug: string
  active: string | null
}
export function meta(
  workspace: string,
  actor: string,
  source: Issue['source'] = 'user',
) {
  return {
    workspace,
    id: uid(),
    actor,
    created: new Date().toISOString(),
    revision: 1,
    source,
    server: null,
    v: 1 as const,
  }
}
