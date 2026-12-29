import { expect, test } from 'vitest'
import { authorize, covers, type Observation } from './index'
test('independent scope and human gate', () => {
  for (const role of ['model', 'resident', 'inspector'] as const)
    expect(() =>
      authorize('observed', 'reviewed_resolved', role, 'yes', true),
    ).toThrow()
  expect(() =>
    authorize('observed', 'reviewed_resolved', 'owner', 'reason'),
  ).toThrow()
  authorize('observed', 'reviewed_resolved', 'reviewer', 'checked', true)
  expect(
    covers({ finding: 'not_assessed', scope: 'crossing' } as Observation),
  ).toBe(false)
})
