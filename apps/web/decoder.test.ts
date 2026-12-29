import { test, expect } from 'vitest'
import { decode, preprocess, visibleCandidates } from './decoder'
import { validate } from './bundle'
test('border, independent xy, multiclass NMS, no detections, corrupt archive', async () => {
  const d = {
    weights: [10, 10, 5, 5],
    clip: 4.13517,
    score: 0.1,
    nms: 0.55,
    topK: 300,
    max: 300,
  }
  const a = [
    [-10, 0, 320, 420],
    [-10, 0, 320, 420],
  ]
  const run = (l: number[]) =>
    decode(
      new Float32Array(8),
      Float32Array.from([...l, ...l]),
      a,
      d,
      4000,
      10,
      'test',
      { status: 'uncalibrated' },
    ).detections
  expect(run([100, 0, 0, 0, 0])).toHaveLength(0)
  const boxes = run([0, 10, 10, 0, 0])
  expect(boxes).toHaveLength(2)
  expect(boxes[0].box).toEqual([0, 0, 4000, 10])
  expect(preprocess([255, 0, 0], 1, 1)[102400]).toBe(-1)
  await expect(validate(new Uint8Array(1200))).rejects.toThrow()
})

test('class cutoffs and preview do not assign raw scores as probabilities', () => {
  const cal = {
    status: 'per_class',
    classes: {
      D00: { weights: null, threshold: 0.3 },
      D10: { weights: null, threshold: 0.5 },
    },
  }
  const boxes = ['D00', 'D10'].map((category) => ({
    category,
    box: [1, 1, 2, 2],
    raw: 0.4,
    calibrated: null,
    hash: 'abc',
  }))
  expect(visibleCandidates(boxes, cal, null)).toEqual([boxes[0]])
  expect(visibleCandidates(boxes, cal, 1)).toEqual([])
  expect(visibleCandidates(boxes, cal, 0.1)).toHaveLength(2)
  expect(visibleCandidates(boxes, cal, null)).toHaveLength(1)
})
