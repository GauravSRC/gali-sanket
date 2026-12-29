import Dexie, { type Table } from 'dexie'
import {
  event,
  type Operation,
  type Activity,
  type Issue,
  type EvidenceAsset,
  type Observation,
} from '@gali/domain'
import { demo, seeds } from '../../data/demo/grid'
export class Store extends Dexie {
  log!: Table<Activity, string>
  queue!: Table<Operation, string>
  files!: Table<EvidenceAsset, string>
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
    return this.transaction(
      'rw',
      this.queue,
      this.log,
      this.files,
      async () => {
        if ((await this.queue.get(a.id)) || (await this.log.get(a.id))) return
        if (asset) await this.files.put(asset)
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
        const ack = event.parse(
          await send(op, (await this.files.get(op.id))?.derivative),
        )
        if (ack.id !== op.id || ack.workspace !== this.space || !ack.server)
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
    if (e.body.issue) issues.push(e.body.issue as Issue)
    if (e.body.result) results.push(e.body.result as Observation)
    const i = issues.find((i) => i.id === e.target)
    if (i) {
      i.revision = e.revision
      if (e.body.status) i.status = e.body.status as Issue['status']
      if (e.kind === 'link') i.duplicate = e.body.parent as string | null
    }
  }
  return { issues, results }
}
