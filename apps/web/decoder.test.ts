import { test, expect } from 'vitest'
import { decode, preprocess } from './decoder'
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
