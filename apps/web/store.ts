import Dexie, { type Table } from 'dexie'
import {
  event,
  issue,
  outcome,
  status,
  type Operation,
  type Activity,
  type Issue,
  type EvidenceAsset,
  type Observation,
} from '@gali/domain'
import { demo, seeds, grid } from '../../data/demo/grid'
// Some WebKit storage backends reject Blob/File values in IndexedDB.
// Read bytes before starting a Dexie transaction so asynchronous file IO
// cannot close the transaction between the evidence write and event append.
type StoredMedia = {
  id: string
  hash: string
  original: ArrayBuffer
  derivative: ArrayBuffer
  type: string
  qualityOverride?: string
}
export class Store extends Dexie {
  log!: Table<Activity, string>
  queue!: Table<Operation, string>
  files!: Table<StoredMedia | EvidenceAsset, string>
  async media(id: string) {
    const file = await this.files.get(id)
    if (!file) return
    return file.derivative instanceof Blob
      ? file.derivative
      : new Blob([file.derivative], { type: 'image/jpeg' })
  }
  drafts!: Table<{ id: string; value: string }, string>
  constructor(
    public space = demo,
    public actor = 'Local reviewer',
  ) {
    super('gali-1-' + space + '-' + actor)
    this.version(1).stores({
      log: 'id,target,created',
      queue: 'id,state',
      files: 'id',
      drafts: 'id',
    })
  }
  async recover() {
    await this.queue
      .where('state')
      .equals('sending')
      .modify({ state: 'retryable', error: 'Interrupted. Retry sync.' })
  }
  async save(input: Activity, asset?: EvidenceAsset) {
    const a = event.parse(input)
    if (a.workspace !== this.space || a.actor !== this.actor)
      throw Error('Wrong workspace or account')
    const stored = asset
      ? {
          ...asset,
          original: await asset.original.arrayBuffer(),
          derivative: await asset.derivative.arrayBuffer(),
          type: asset.original.type,
        }
      : undefined
    return this.transaction(
      'rw',
      this.queue,
      this.log,
      this.files,
      async () => {
        if ((await this.queue.get(a.id)) || (await this.log.get(a.id))) return
        if (stored) await this.files.put(stored)
        if (this.space === demo) {
          const history = await this.log
            .where('target')
            .equals(a.target)
            .toArray()
          const current = Math.max(
            seeds.find((s) => s.id === a.target)?.revision ?? 0,
            ...history.map((h) => h.revision),
          )
          if (a.expected !== current)
            throw Error(
              'Revision conflict. Reload the record and review changes.',
            )
          await this.log.add({ ...a, revision: current + 1 })
        } else
          await this.queue.add({
            id: a.id,
            event: a,
            state: 'pending',
            path: asset
              ? [this.space, a.target, a.id + '.jpg'].join('/')
              : undefined,
          })
      },
    )
  }
  async sync(send: (op: Operation, blob?: Blob) => Promise<Activity>) {
    for (const op of await this.queue
      .where('state')
      .anyOf('pending', 'retryable')
      .toArray()) {
      await this.queue.update(op.id, { state: 'sending' })
      try {
        const ack = event.parse(await send(op, await this.media(op.id)))
        if (
          ack.id !== op.id ||
          ack.workspace !== this.space ||
          ack.actor !== this.actor ||
          ack.target !== op.event.target ||
          ack.kind !== op.event.kind ||
          ack.revision !== op.event.expected + 1 ||
          !ack.server
        )
          throw Error('Missing server receipt')
        await this.transaction('rw', this.log, this.queue, async () => {
          await this.log.put(ack)
          await this.queue.update(op.id, {
            state: 'acknowledged',
            error: undefined,
          })
        })
      } catch (e) {
        const error = String(e)
        await this.queue.update(op.id, {
          state: /conflict|stale/i.test(error)
            ? 'conflict'
            : /denied|forbidden|invalid|policy/i.test(error)
              ? 'permanent_failure'
              : 'retryable',
          error,
        })
      }
    }
  }
}
export function project(space: string, events: Activity[]) {
  const issues: Issue[] = space === demo ? structuredClone(seeds) : []
  const results: Observation[] = []
  for (const e of [...events].sort((a, b) => a.revision - b.revision)) {
    if (e.workspace !== space) continue
    if (e.kind === 'report') {
      const item = issue.safeParse(e.body.issue)
      if (
        item.success &&
        item.data.workspace === space &&
        item.data.id === e.target &&
        grid.some((g) => g.id === item.data.segment)
      )
        issues.push(item.data)
    }
    if (e.kind === 'inspection') {
      const item = outcome.safeParse(e.body.result)
      if (
        item.success &&
        item.data.workspace === space &&
        item.data.issue === e.target &&
        grid.some((g) => g.id === item.data.segment)
      )
        results.push(item.data)
    }
    const i = issues.find((i) => i.id === e.target)
    if (i) {
      i.revision = e.revision
      if (status.safeParse(e.body.status).success)
        i.status = e.body.status as Issue['status']
      if (e.kind === 'link') i.duplicate = e.body.parent as string | null
    }
  }
  return { issues, results }
}
