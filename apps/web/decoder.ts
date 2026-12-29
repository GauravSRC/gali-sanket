import { classes, type ModelSuggestion } from '@gali/domain'
export function preprocess(
  pixels: ArrayLike<number>,
  w: number,
  h: number,
  step = 3,
) {
  const tensor = new Float32Array(3 * 320 * 320)
  for (let y = 0; y < 320; y++)
    for (let x = 0; x < 320; x++) {
      const sy = Math.max(0, ((y + 0.5) * h) / 320 - 0.5),
        sx = Math.max(0, ((x + 0.5) * w) / 320 - 0.5),
        i = Math.floor(sx),
        j = Math.floor(sy),
        fx = sx - i,
        fy = sy - j
      for (let c = 0; c < 3; c++) {
        const pixel = (a: number, b: number) =>
          pixels[(Math.min(h - 1, b) * w + Math.min(w - 1, a)) * step + c] /
            127.5 -
          1
        tensor[c * 102400 + y * 320 + x] =
          (pixel(i, j) * (1 - fx) + pixel(i + 1, j) * fx) * (1 - fy) +
          (pixel(i, j + 1) * (1 - fx) + pixel(i + 1, j + 1) * fx) * fy
      }
    }
  return tensor
}
export type Decoder = {
  weights: number[]
  score: number
  nms: number
  topK: number
  max: number
  clip: number
}
export function iou(a: number[], b: number[]) {
  const area = (x: number[]) => (x[2] - x[0]) * (x[3] - x[1])
  const intersection =
    Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
    Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))
  return intersection / (area(a) + area(b) - intersection || 1)
}
export type Calibration = {
  classes?: Record<
    string,
    { weights: [number, number] | null; threshold: number }
  >
  status: string
}
export function decode(
  offsets: Float32Array,
  logits: Float32Array,
  anchors: number[][],
  d: Decoder,
  w: number,
  h: number,
  hash: string,
  cal: Calibration,
) {
  const groups: ModelSuggestion[][] = [[], [], [], []],
    raw = [0, 0, 0, 0]
  anchors.forEach(([x, y, X, Y], i) => {
    const l = logits.subarray(i * 5, i * 5 + 5),
      max = Math.max(...l),
      s = Array.from(l, (v) => Math.exp(v - max)),
      sum = s.reduce((a, b) => a + b)
    const [dx, dy, dw, dh] = Array.from(
      offsets.subarray(i * 4, i * 4 + 4),
      (x, j) => x / d.weights[j],
    )
    const cx = (x + X) / 2 + dx * (X - x),
      cy = (y + Y) / 2 + dy * (Y - y),
      a = (Math.exp(Math.min(d.clip, dw)) * (X - x)) / 2,
      b = (Math.exp(Math.min(d.clip, dh)) * (Y - y)) / 2
    const box = [cx - a, cy - b, cx + a, cy + b].map(
      (v, j) => (Math.max(0, Math.min(320, v)) * (j % 2 ? h : w)) / 320,
    )
    for (let c = 0; c < 4; c++) {
      const score = s[c + 1] / sum
      raw[c] = Math.max(raw[c], score)
      if (score > d.score)
        groups[c].push({
          hash,
          box,
          category: classes[c],
          raw: score,
          calibrated: null,
        })
    }
  })
  const sort = (a: ModelSuggestion, b: ModelSuggestion) => b.raw - a.raw
  const detections = groups
    .flatMap((g) => {
      const keep: ModelSuggestion[] = []
      for (const x of g.sort(sort).slice(0, d.topK))
        if (!keep.some((k) => iou(x.box, k.box) > d.nms)) keep.push(x)
      return keep
    })
    .sort(sort)
    .slice(0, d.max)
  const presence = classes.map((c, i) => {
    const w = cal.classes?.[c]?.weights
    return {
      category: c,
      raw: raw[i],
      probability: w ? 1 / (1 + Math.exp(-w[0] * raw[i] - w[1])) : null,
    }
  })
  return { detections, presence }
}

// Preview changes never change the default validation cutoffs saved on the record.
export function visibleCandidates(
  boxes: ModelSuggestion[],
  cal: Calibration,
  override: number | null,
) {
  return boxes
    .filter(
      (d) => d.raw >= (override ?? cal.classes?.[d.category]?.threshold ?? 0.5),
    )
    .slice(0, 10)
}
