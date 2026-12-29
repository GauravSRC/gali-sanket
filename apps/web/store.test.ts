import 'fake-indexeddb/auto'
import { test, expect } from 'vitest'
import { Store } from './store'
import { meta, uid, type Activity } from '@gali/domain'
test('idempotent, interrupted upload, tenant isolation, ack and stale write', async () => {
  const a = new Store(uid(), uid()),
    b = new Store(a.space, uid())
  const e: Activity = {
    ...meta(a.space, a.actor),
    target: uid(),
    kind: 'report',
    body: {},
    expected: 0,
    reason: 'check',
  }
  await a.save(e)
  await a.save(e)
  expect(await a.queue.count()).toBe(1)
  expect(await b.queue.count()).toBe(0)
  await expect(b.save(e)).rejects.toThrow()
  await a.queue.update(e.id, { state: 'sending' })
  await a.recover()
  await a.sync(async () => {
    throw Error('upload interrupted')
  })
  expect((await a.queue.get(e.id))?.state).toBe('retryable')
  await a.sync(async () => ({ ...e, server: e.created }))
  await a.sync(async () => e)
  expect(await a.log.count()).toBe(1)
  for (const [error, state] of [
    ['stale', 'conflict'],
    ['permission denied', 'permanent_failure'],
  ]) {
    const id = uid()
    await a.save({ ...e, id })
    await a.sync(async () => {
      throw Error(error)
    })
    expect((await a.queue.get(id))?.state).toBe(state)
    expect(await a.log.get(id)).toBeUndefined()
  }
})

test('a mismatched target cannot acknowledge a pending local report', async () => {
  const db = new Store(uid(), uid())
  const e: Activity = {
    ...meta(db.space, db.actor),
    target: uid(),
    kind: 'report',
    body: {},
    expected: 0,
    reason: 'Test',
  }
  await db.save(e)
  await db.sync(async () => ({ ...e, target: uid(), server: e.created }))
  expect((await db.queue.get(e.id))?.state).toBe('retryable')
  expect(await db.log.count()).toBe(0)
})
