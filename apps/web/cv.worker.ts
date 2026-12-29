import * as ort from 'onnxruntime-web/wasm'
import wasm from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url'
import { validate, runtime } from './bundle'
import { preprocess, decode, iou } from './decoder'
ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href }
const now = () => performance.now()
function close(actual: ArrayLike<number>, expected: number[], tol: number) {
  let error = 0
  if (actual.length !== expected.length) throw Error('Unexpected tensor length')
  for (let i = 0; i < actual.length; i++) {
    const d = Math.abs(actual[i] - expected[i])
    if (!Number.isFinite(d) || d > tol * (1 + Math.abs(expected[i])))
      throw Error('Parity mismatch ' + i + ' Δ ' + d)
    error = Math.max(d, error)
  }
  return error
}
self.onmessage = async ({ data: { bytes, file } }) => {
  let phase = 'Invalid model bundle'
  try {
    const a = await validate(bytes)
    if (file && a.manifest.status !== 'trained_evaluated')
      throw Error('Model not installed')
    phase = 'Model validation failed'
    const { width: w, height: h, pixels } = a.input
    const x = preprocess(pixels, w, h)
    const pixelError = close(
      x.filter((_, i) => i % 101 === 0),
      a.expected.tensor,
      0.0001,
    )
    const start = now()
    phase = 'Browser runtime unsupported'
    const session = await ort.InferenceSession.create(a.model, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    })
    phase = 'Model validation failed'
    const init = now() - start
    async function infer(input: Float32Array) {
      const result = await session.run({
        image: new ort.Tensor('float32', input, [1, 3, 320, 320]),
      })
      if (
        result.offsets?.dims.join() !== '1,3234,4' ||
        result.logits?.dims.join() !== '1,3234,5' ||
        result.offsets.type !== 'float32' ||
        result.logits.type !== 'float32' ||
        !result.offsets.data.every(Number.isFinite) ||
        !result.logits.data.every(Number.isFinite)
      )
        throw Error('Invalid model output')
      return [
        result.offsets.data as Float32Array,
        result.logits.data as Float32Array,
      ] as const
    }
    const begin = now(),
      [offsets, logits] = await infer(x),
      cold = now() - begin
    const errors = [
      close(offsets, a.expected.offsets, 0.001),
      close(logits, a.expected.logits, 0.001),
    ]
    const result = decode(
      offsets,
      logits,
      a.anchors,
      a.manifest.decoder,
      w,
      h,
      a.hash,
      a.cal,
    )
    const comparable = a.expected.scores.some(
      (x: number) => Math.abs(x - 0.2) > 0.0001,
    )
    // Each native box must match a distinct candidate.
    const unmatched = new Set(result.detections)
    for (const [i, b] of a.expected.boxes.entries()) {
      const found = result.detections.find(
        (x) =>
          unmatched.has(x) &&
          a.manifest.classes[a.expected.labels[i]] === x.category &&
          Math.abs(x.raw - a.expected.scores[i]) < 0.002 &&
          iou(b, x.box) > 0.97,
      )
      if (found) unmatched.delete(found)
    }
    const matches = result.detections.length - unmatched.size
    if (
      a.manifest.status === 'trained_evaluated' &&
      (!comparable ||
        matches <
          0.9 * Math.max(a.expected.boxes.length, result.detections.length))
    )
      throw Error('Insufficient native postprocess matches')
    const warm = []
    for (let i = 0; i < 5; i++) {
      const t = now()
      await infer(x)
      warm.push(now() - t)
    }
    warm.sort((a, b) => a - b)
    const receipt = {
      passed: true,
      bundle: a.bundle,
      hash: a.hash,
      status: a.manifest.status,
      runtime,
      browser: navigator.userAgent,
      at: new Date().toISOString(),
      provider: 'WASM · 1 thread',
      init,
      cold,
      runs: 5,
      p50: warm[2],
      p95: warm[4],
      pixelError,
      errors,
      post: {
        matches,
        native: a.expected.boxes.length,
        browser: result.detections.length,
        comparable,
      },
    }
    let photo
    if (file) {
      phase = 'Inference failed'
      const start = now()
      const { width, height, data } = file
      if (
        !width ||
        !height ||
        width > 1280 ||
        height > 1280 ||
        data.length !== width * height * 4
      )
        throw Error('Invalid photo pixels')
      const input = preprocess(data, width, height, 4)
      const pre = now(),
        [o, l] = await infer(input),
        end = now()
      photo = {
        ...decode(
          o,
          l,
          a.anchors,
          a.manifest.decoder,
          width,
          height,
          a.hash,
          a.cal,
        ),
        width,
        height,
        pre: pre - start,
        inference: end - pre,
        post: now() - end,
      }
    }
    await session.release()
    postMessage({
      receipt,
      photo,
      metrics: a.metrics,
      card: a.card,
      cal: a.cal,
      manifest: a.manifest,
    })
  } catch (e) {
    postMessage({ phase, error: String(e) })
  }
}
