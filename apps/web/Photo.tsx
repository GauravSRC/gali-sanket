import { useRef, useState } from 'react'
import type { EvidenceAsset } from '@gali/domain'
import { useApp } from './state'
export async function hash(blob: Blob) {
  return [
    ...new Uint8Array(
      await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()),
    ),
  ]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
}
export default function Photo({
  change,
}: {
  change: (asset?: EvidenceAsset) => void
}) {
  const generation = useRef(0)
  const ref = useRef<HTMLCanvasElement>(null),
    [original, set] = useState<File>(),
    [quality, describe] = useState(''),
    [start, mark] = useState<number[]>(),
    [crop, mode] = useState(false),
    [saved, done] = useState(false),
    [override, reason] = useState('')
  const { local, notify } = useApp()
  function reset() {
    generation.current++
    change()
    done(false)
  }
  async function open(file: File) {
    reset()
    set(undefined)
    reason('')
    const request = generation.current
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 10000000
    )
      throw Error('Select a JPEG, PNG or WebP under 10 MB.')
    const img = await createImageBitmap(file, {
      imageOrientation: 'from-image',
    })
    if (!ref.current || generation.current !== request) {
      img.close()
      return
    }
    if (img.width * img.height > 32000000) {
      img.close()
      throw Error('Image exceeds 32 megapixels')
    }
    const canvas = ref.current!,
      scale = Math.min(1, 1280 / Math.max(img.width, img.height))
    canvas.width = Math.max(1, Math.round(img.width * scale))
    canvas.height = Math.max(1, Math.round(img.height * scale))
    const c = canvas.getContext('2d')!
    c.drawImage(img, 0, 0, canvas.width, canvas.height)
    const v = c.getImageData(0, 0, canvas.width, canvas.height).data
    let mean = 0,
      edge = 0
    for (let i = 4; i < v.length; i += 4) {
      mean += v[i + 1]
      edge += Math.abs(v[i + 1] - v[i - 3])
    }
    mean /= v.length / 4
    edge /= v.length / 4
    describe(
      [
        mean < 45 ? 'Dark' : mean > 220 ? 'Bright' : '',
        edge < 4 ? 'Low detail / possible blur' : '',
        Math.min(img.width, img.height) < 320 ? 'Low resolution' : '',
      ]
        .filter(Boolean)
        .join(' · '),
    )
    set(file)
    img.close()
  }
  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = e.currentTarget,
      b = c.getBoundingClientRect()
    return [
      Math.max(
        0,
        Math.min(c.width, ((e.clientX - b.left) * c.width) / b.width),
      ),
      Math.max(
        0,
        Math.min(c.height, ((e.clientY - b.top) * c.height) / b.height),
      ),
    ]
  }
  return (
    <details open>
      <summary>Optional photo · privacy editor</summary>
      <p>
        {local
          ? 'Synthetic photos only. Kept on this device.'
          : 'Only the edited JPEG is queued for private upload. Original stays here.'}{' '}
        Stop moving first. Remove faces and plates.
      </p>
      <input
        aria-label="Photo"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) open(file).catch((e) => notify(String(e)))
        }}
      />
      <canvas
        ref={ref}
        hidden={!original}
        style={{ touchAction: 'none', cursor: 'crosshair' }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          mark(point(e))
        }}
        onPointerUp={(e) => {
          if (!start) return
          const end = point(e),
            x = Math.min(end[0], start[0]),
            y = Math.min(end[1], start[1]),
            w = Math.abs(start[0] - end[0]),
            h = Math.abs(start[1] - end[1])
          if (w < 4 || h < 4) return
          const c = e.currentTarget,
            g = c.getContext('2d')!
          reset()
          if (crop) {
            const data = g.getImageData(x, y, w, h)
            c.width = w
            c.height = h
            g.putImageData(data, 0, 0)
          } else g.fillRect(x, y, w, h)
          mark(undefined)
        }}
      />
      {original && (
        <>
          <p>
            Heuristic · {quality || 'No obvious quality flags'}. Drag a
            rectangle to {crop ? 'crop' : 'redact'}.
          </p>
          <div className="row">
            <button type="button" onClick={() => mode(!crop)}>
              Switch to {crop ? 'redact' : 'crop'}
            </button>
            <button type="button" onClick={() => open(original)}>
              Reset image
            </button>
            <button
              type="button"
              onClick={() => {
                reset()
                set(undefined)
              }}
            >
              Remove
            </button>
          </div>
          {quality && (
            <label>
              Quality override reason
              <input
                value={override}
                onChange={(e) => reason(e.target.value)}
              />
            </label>
          )}
          <button
            type="button"
            disabled={!!quality && !override.trim()}
            onClick={() => {
              const request = ++generation.current
              ref.current!.toBlob(
                async (blob) => {
                  if (blob) {
                    const digest = await hash(blob)
                    if (!ref.current || request !== generation.current) return
                    change({
                      id: '',
                      original,
                      derivative: blob,
                      hash: digest,
                      qualityOverride: override,
                    })
                    done(true)
                  }
                },
                'image/jpeg',
                0.87,
              )
            }}
          >
            {saved ? '✓ Edited copy ready' : 'Confirm redactions & attach'}
          </button>
        </>
      )}
    </details>
  )
}
