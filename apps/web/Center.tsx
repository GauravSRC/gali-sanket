import { useEffect, useState, useRef } from 'react'
import { cloud, configured, rpc } from './cloud'
import { digest, runtime } from './bundle'
import { useApp, fmt } from './state'
import type { ModelSuggestion } from '@gali/domain'
import Dexie from 'dexie'
const channel = import.meta.env.VITE_PUBLIC_MODEL_CHANNEL
const hosted = configured && channel && channel !== 'gali-demo'
const cache = 'gali-models'
const db = new Dexie('gali-validation')
db.version(1).stores({ receipts: 'bundle' })
type Receipt = {
  bundle: string
  hash: string
  passed: boolean
  runtime: string
  status: string
  provider: string
  p50: number
  p95: number
}
type Result = {
  receipt: Receipt
  metrics: { summary?: { images: number; mAP: number; AP50: number } }
  card: string
  cal: unknown
  manifest: { sha: string }
  photo?: {
    detections: ModelSuggestion[]
    width: number
    height: number
    pre: number
    inference: number
    post: number
  }
}
export async function pointer(): Promise<string | null> {
  if (hosted) return await rpc('published', { c: channel })
  const res = await fetch('/models/current.json', { cache: 'no-store' })
  if (res.status === 404 || !res.headers.get('content-type')?.includes('json'))
    return null
  return (await res.json()).active
}
async function load(
  d: string,
  progress: (s: string) => void,
  signal: AbortSignal,
  c = channel,
) {
  if (!/^[a-f0-9]{64}$/.test(d)) throw Error('Invalid channel hash')
  const path = '/models/' + d + '.zip',
    store = await caches.open(cache).catch(() => null),
    cached = await store?.match(path)
  if (cached) {
    const b = new Uint8Array(await cached.arrayBuffer())
    if ((await digest(b)) === d) return b
    await store?.delete(path)
  }
  const auth = hosted
    ? (await (await cloud()).auth.getSession()).data.session
    : null
  const base = import.meta.env.VITE_SUPABASE_URL,
    key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  const url = hosted
    ? base + '/storage/v1/object/authenticated/models/' + c + '/' + d + '.zip'
    : path
  const t = performance.now()
  const r = await fetch(url, {
    signal,
    headers: hosted
      ? {
          apikey: key,
          ...(auth || key.startsWith('eyJ')
            ? { Authorization: 'Bearer ' + (auth?.access_token ?? key) }
            : {}),
        }
      : {},
  })
  if (!r.ok || !r.body) throw Error('Model download failed. Use manual entry.')
  const size = Number(r.headers.get('content-length'))
  if (size > 32000000) throw Error('Model too large')
  if (
    (!size || size > 25000000) &&
    !confirm('Bundle may exceed 25 MB. Continue?')
  )
    throw Error('Cancelled')
  const reader = r.body.getReader(),
    chunks: Uint8Array[] = []
  let n = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    n += value.length
    if (n > 32000000) {
      await reader.cancel()
      throw Error('Size limit')
    }
    chunks.push(value)
    progress(n + ' bytes received')
  }
  const bytes = new Uint8Array(n)
  let offset = 0
  for (const v of chunks) {
    bytes.set(v, offset)
    offset += v.length
  }
  if ((await digest(bytes)) !== d) throw Error('Pointer checksum mismatch')
  try {
    if (store) {
      for (const k of await store.keys()) await store.delete(k)
      await store.put(path, new Response(bytes))
    }
  } catch {
    progress('Cache unavailable')
  }
  progress(
    'Downloaded ' + n + ' bytes in ' + fmt(performance.now() - t) + ' ms',
  )
  return bytes
}
export function check(
  bytes: Uint8Array,
  file?: Blob,
  signal?: AbortSignal,
): Promise<Result> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./cv.worker.ts', import.meta.url), {
      type: 'module',
    })
    const timer = setTimeout(() => end('Validation timeout'), 90000)
    function end(error?: string) {
      worker.terminate()
      clearTimeout(timer)
      if (error) reject(Error(error))
    }
    signal?.addEventListener('abort', () => end('Cancelled'), { once: true })
    worker.onerror = (e) =>
      end(e.message || 'WASM unavailable · use manual entry')
    worker.onmessage = ({ data }) => {
      if (data.error) return end(data.error)
      end()
      resolve(data)
    }
    worker.postMessage({ bytes, file })
  })
}
function useModel() {
  const [active, set] = useState<string | null>(),
    [msg, info] = useState(''),
    [result, done] = useState<Result>(),
    ctrl = useRef<AbortController | null>(null)
  useEffect(() => {
    pointer()
      .then(set)
      .catch(() => info('Channel unavailable · manual mode'))
  }, [])
  async function run(file?: Blob, zip?: File, override?: string, c?: string) {
    ctrl.current?.abort()
    const ac = new AbortController()
    ctrl.current = ac
    info('Reading bundle…')
    done(undefined)
    try {
      if (zip && zip.size > 32000000) throw Error('Bundle too large')
      const bytes = zip
        ? new Uint8Array(await zip.arrayBuffer())
        : await load(override || active!, info, ac.signal, c)
      info('Checking files and running WASM canaries…')
      const result = await check(bytes, file, ac.signal)
      if (!zip && !override && (await pointer()) !== result.receipt.bundle) {
        set(await pointer())
        throw Error('Model channel changed. Verify the new version.')
      }
      if (!zip && result.receipt.status !== 'trained_evaluated')
        throw Error('Untrained channel rejected')
      await db.table('receipts').put(result.receipt)
      done(result)
      info('Browser validation passed')
      return result
    } catch (e) {
      info(String(e))
    } finally {
      if (ctrl.current === ac) ctrl.current = null
    }
  }
  return {
    active,
    set,
    result,
    msg,
    info,
    run,
    cancel: () => ctrl.current?.abort(),
  }
}
export function ActiveEvidence() {
  const m = useModel(),
    s = m.result?.metrics.summary
  return (
    <section className="panel">
      <h2>Detector · {m.active ? 'active channel' : 'Model not installed'}</h2>
      {m.active ? (
        <>
          <p>Bundle {m.active}</p>
          <button onClick={() => m.run()}>
            Load &amp; verify metrics
          </button>{' '}
          <button onClick={m.cancel}>Cancel</button>
        </>
      ) : (
        <p>Manual observation only. No measured image results loaded.</p>
      )}
      <p role="status">{m.msg}</p>
      {s && (
        <>
          <p>
            Measured on public held-out images · GaliSanket internal RDD2022
            holdout · {s.images} images · mAP {s.mAP} · AP50 {s.AP50}
          </p>
          <pre>{m.result?.card}</pre>
          <details>
            <summary>Class results, calibration and thresholds</summary>
            <pre>
              {JSON.stringify([m.result?.metrics, m.result?.cal], null, 2)}
            </pre>
          </details>
        </>
      )}
    </section>
  )
}
export function Inference({
  file,
  onResult,
}: {
  file: Blob
  onResult: (s: ModelSuggestion[]) => void
}) {
  const m = useModel(),
    p = m.result?.photo,
    [threshold, set] = useState(0.5)
  const visible = p?.detections.filter((d) => d.raw >= threshold) || []
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (p && ref.current)
      createImageBitmap(file).then((b) => {
        const c = ref.current?.getContext('2d')
        if (!c) return
        c.drawImage(b, 0, 0)
        b.close()
        c.strokeStyle = '#ffb200'
        c.lineWidth = 3
        for (const {
          box: [x, y, X, Y],
        } of visible)
          c.strokeRect(x, y, X - x, Y - y)
      })
  }, [p, file, threshold])
  return (
    <div className="guide">
      {m.active ? (
        <>
          <button
            type="button"
            onClick={() =>
              m
                .run(file)
                .then((r) => onResult(r?.photo?.detections.slice(0, 10) || []))
            }
          >
            Run local detector
          </button>{' '}
          <button type="button" onClick={m.cancel}>
            Cancel
          </button>
        </>
      ) : (
        'Model not installed · use manual assessment.'
      )}
      <p>{m.msg}</p>
      {p && (
        <>
          <canvas ref={ref} width={p.width} height={p.height} />
          <label>
            Display threshold {threshold}
            <input
              type="range"
              min=".01"
              max="1"
              step=".01"
              value={threshold}
              onChange={(e) => set(+e.target.value)}
            />
          </label>
          {visible.slice(0, 10).map((v, i) => (
            <span key={i}>
              {v.category} · raw {fmt(v.raw)}{' '}
            </span>
          ))}
          <p>
            WASM · {fmt(p.pre)} ms preprocessing · {fmt(p.inference)} ms
            inference · {fmt(p.post)} ms decoding. Empty results do not
            establish absence.
          </p>
        </>
      )}
    </div>
  )
}
export default function Center() {
  const { role, local, db: store } = useApp(),
    m = useModel(),
    [file, select] = useState<File>(),
    [own, set] = useState<{ id: string; previous: string }>()
  useEffect(() => {
    if (!local && role === 'owner')
      cloud()
        .then((c) =>
          c
            .from('channels')
            .select('id,previous')
            .eq('space', store.space)
            .single(),
        )
        .then(({ data }) => {
          if (data) set(data)
        })
  }, [store])
  async function publish(undo = false) {
    if (
      !own ||
      !confirm(
        'Publish only the reviewed model ZIP to this workspace channel? No private photos or secrets may be included.',
      )
    )
      return
    try {
      const res = undo
        ? await m.run(undefined, undefined, own.previous, own.id)
        : m.result
      const proof = res?.receipt
      if (
        !proof?.passed ||
        proof.runtime !== runtime ||
        proof.status !== 'trained_evaluated'
      )
        throw Error('Trained validation required')
      if (!undo) {
        if (
          !file ||
          (await digest(new Uint8Array(await file.arrayBuffer()))) !==
            proof.bundle
        )
          throw Error('Revalidate selection')
        const { error } = await (
          await cloud()
        ).storage
          .from('models')
          .upload(own.id + '/' + proof.bundle + '.zip', file, {
            contentType: 'application/zip',
          })
        if (error && !/duplicate|already exists/i.test(error.message))
          throw error
      }
      await rpc('publish_model', { c: own.id, d: proof.bundle, proof })
      m.info('Published · reopen to verify channel')
      m.set(await pointer())
    } catch (e) {
      m.info(String(e))
    }
  }
  return (
    <section className="panel narrow">
      <h1>Model center</h1>
      <p>
        {m.active ? 'Published ID · ' + m.active : 'Model not installed'} ·{' '}
        {own ? 'Owner channel ' + own.id : 'Private local preview'}
      </p>
      <p>
        Only upload the safe ZIP from the training pipeline. Validation checks
        the model contract, file hashes, pixels, raw heads and decoding in
        single-thread WASM. Smoke weights cannot be activated.
      </p>
      <input
        type="file"
        aria-label="Training bundle"
        accept=".zip"
        onChange={(e) => select(e.target.files?.[0])}
      />
      <div className="row">
        <button
          className="primary"
          disabled={!file}
          onClick={() => m.run(undefined, file)}
        >
          Validate bundle
        </button>
        <button onClick={m.cancel}>Cancel</button>
      </div>
      <p role="status">{m.msg}</p>
      {m.result && (
        <>
          <h2>{m.result.receipt.status}</h2>
          <pre id="validation">{JSON.stringify(m.result, null, 2)}</pre>
        </>
      )}
      {own && (
        <div className="row">
          <button
            disabled={m.result?.receipt.status !== 'trained_evaluated'}
            onClick={() => publish()}
          >
            Activate
          </button>
          <button disabled={!own.previous} onClick={() => publish(true)}>
            Validate &amp; roll back
          </button>
        </div>
      )}
    </section>
  )
}
