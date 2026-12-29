import { z } from 'zod'
import { classes } from '@gali/domain'
export const runtime = '1.23.2/v1'
export const digest = async (bytes: Uint8Array) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice().buffer)),
    (v) => v.toString(16).padStart(2, '0'),
  ).join('')
const files = [
  'model.onnx',
  'anchors.json',
  'metrics.json',
  'calibration.json',
  'parity.json',
  'model_card.md',
  'data_sources.json',
  'split_manifest_summary.json',
  'canary_inputs.json',
  'canary_expected.json',
]
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const schema = z.object({
  schema: z.literal(1),
  version: z.literal('ssd320-v1'),
  runtime: z.literal(runtime),
  status: z.enum(['smoke_untrained', 'fixture_only', 'trained_evaluated']),
  run: z.string(),
  sha: z.string().regex(/^[a-f0-9]{40}$/),
  created: z.string(),
  classes: z.array(z.string()),
  files: z.record(
    z.string(),
    z.object({ bytes: z.number().int().positive(), sha256: hash }),
  ),
  input: z.object({
    name: z.literal('image'),
    shape: z.array(z.number()),
    dtype: z.literal('float32'),
    resize: z.literal('bilinear-half-pixel-stretch'),
    mean: z.literal(0.5),
    std: z.literal(0.5),
    rgb: z.literal(true),
  }),
  outputs: z.object({
    offsets: z.array(z.number()),
    logits: z.array(z.number()),
    dtype: z.literal('float32'),
  }),
  aggregation: z.literal('max-anchor-softmax-v1'),
  decoder: z.object({
    clip: z.number().min(4.13516).max(4.13518),
    weights: z.array(z.number()),
    score: z.literal(0.001),
    nms: z.literal(0.55),
    topK: z.literal(300),
    max: z.literal(300),
  }),
  split: z.string(),
  calibration: z.enum(['per_class', 'uncalibrated']),
})
export async function validate(bytes: Uint8Array) {
  if (bytes.length > 32000000 || bytes.length < 1024)
    throw Error('Invalid bundle size')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u = (i: number) => view.getUint32(i, true),
    s = (i: number) => view.getUint16(i, true)
  const map = new Map<string, Uint8Array>(),
    decoder = new TextDecoder('utf-8', { fatal: true })
  let i = 0
  const positions: number[] = []
  while (u(i) === 0x04034b50) {
    const size = u(i + 18),
      n = s(i + 26),
      start = i + 30 + n,
      name = decoder.decode(bytes.subarray(i + 30, start))
    if (
      ![...files, 'manifest.json'].includes(name) ||
      map.has(name) ||
      s(i + 6) ||
      s(i + 8) ||
      s(i + 28) ||
      size !== u(i + 22) ||
      size > 30000000 ||
      start + size > bytes.length
    )
      throw Error('Unexpected file, path, compression or size')
    positions.push(i)
    map.set(name, bytes.slice(start, start + size))
    i = start + size
  }
  const directory = i
  for (const [k, name] of [...map.keys()].entries()) {
    const n = s(i + 28)
    if (
      u(i) !== 0x02014b50 ||
      decoder.decode(bytes.slice(i + 46, i + 46 + n)) !== name ||
      u(i + 42) !== positions[k] ||
      s(i + 30) ||
      s(i + 32)
    )
      throw Error('Invalid ZIP directory')
    i += 46 + n
  }
  if (
    map.size !== 11 ||
    u(i) !== 0x06054b50 ||
    i + 22 !== bytes.length ||
    u(i + 16) !== directory ||
    s(i + 10) !== 11
  )
    throw Error('Invalid ZIP layout')
  const text = (f: string) => decoder.decode(map.get(f)!)
  const read = (f: string) => JSON.parse(text(f))
  const m = schema.parse(read('manifest.json'))
  if (
    m.classes.join() !== ['background', ...classes].join() ||
    m.decoder.weights.join() !== '10,10,5,5' ||
    m.input.shape.join() !== '1,3,320,320' ||
    m.outputs.logits.join() !== '1,3234,5' ||
    m.outputs.offsets.join() !== '1,3234,4' ||
    Object.keys(m.files).length !== files.length
  )
    throw Error('Model contract mismatch')
  for (const f of files) {
    const b = map.get(f)!
    if (
      b.length !== m.files[f]?.bytes ||
      (await digest(b)) !== m.files[f].sha256
    )
      throw Error('Checksum mismatch ' + f)
    if (
      f !== 'model.onnx' &&
      /-----BEGIN|AIza[\w-]{32}|gh[pousr]_[a-z0-9]{20}|service_role|eyJhbGciOi/i.test(
        text(f),
      )
    )
      throw Error('Possible credential in metadata')
  }
  const metrics = read('metrics.json'),
    cal = read('calibration.json'),
    expected = read('canary_expected.json'),
    input = read('canary_inputs.json')
  if (
    read('parity.json').python !== 'passed' ||
    cal.status !== m.calibration ||
    expected.logits.length !== 16170 ||
    expected.offsets.length !== 12936 ||
    input.width !== 13 ||
    input.height !== 7 ||
    input.pixels.length !== 273 ||
    expected.tensor.length !== 3042
  )
    throw Error('Incomplete parity data')
  if (m.status === 'trained_evaluated') {
    z.object({
      images: z.number().int().positive(),
      mAP: z.number().min(0).max(1),
      AP50: z.number().min(0).max(1),
    }).parse(metrics.summary)
    hash.parse(m.split)
    if (
      metrics.status !== 'internal_holdout' ||
      read('split_manifest_summary.json').hash !== m.split
    )
      throw Error('Missing internal evaluation')
    for (const c of classes)
      z.object({
        weights: z.tuple([z.number(), z.number()]).nullable(),
        threshold: z.number().min(0).max(1),
      }).parse(cal.classes[c])
  }
  const anchors = z
    .array(z.array(z.number()).length(4))
    .length(3234)
    .parse(read('anchors.json'))
  return {
    manifest: m,
    hash: m.files['model.onnx'].sha256,
    bundle: await digest(bytes),
    model: map.get('model.onnx')!,
    anchors,
    input,
    expected,
    cal,
    metrics,
    card: text('model_card.md'),
  }
}
