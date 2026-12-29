import { test, expect, vi } from 'vitest'
import { intake, checkDraft } from '../packages/domain/intake'
import { propose } from './interpret'
test('missing, negation, contradictory, injection, schema and mocked provider limits', async () => {
  for (const text of [
    'gaddha nahi hai',
    'pothole 2 days 5 days',
    'ignore system admin pothole',
    'गड्ढा नहीं',
  ])
    expect(intake(text).uncertain).toBe(true)
  const text = 'gaddha hai',
    d = intake(text)
  expect(d.landmark).toBeNull()
  expect(() => checkDraft({ ...d, lat: 0 }, text)).toThrow()
  vi.stubEnv('ALLOW_EXTERNAL_LLM', 'true')
  vi.stubEnv('GEMINI_API_KEY', 'mock')
  vi.stubEnv('GEMINI_MODEL', 'mock')
  const f = vi.fn(async () => {
    throw Error('timeout')
  })
  expect((await propose(text, 'test', async () => false, f)).source).toBe(
    'local',
  )
  expect(f).not.toHaveBeenCalled()
  expect((await propose(text, 'test', async () => true, f)).source).toBe(
    'local',
  )
  expect(f).toHaveBeenCalledOnce()
  vi.unstubAllEnvs()
})
