import { useEffect, useState, useRef } from 'react'
import { cloud, configured, rpc } from './cloud'
import { digest, runtime } from './bundle'
import { useApp, fmt } from './state'
import type { Calibration } from './decoder'
import { visibleCandidates } from './decoder'
import type { ModelSuggestion } from '@gali/domain'
import Dexie from 'dexie'
const channel = import.meta.env.VITE_PUBLIC_MODEL_CHANNEL
const hosted = configured && channel && channel !== 'gali-demo'
const db = new Dexie('gali-validation')
db.version(1).stores({ receipts: 'bundle' })
db.version(2).stores({ releases: 'id' })
const releases = db.table<{ id: string; bundle: string; bytes: Uint8Array }>(
  'releases',
)
export async function clearModelCache() {
  await releases.clear()
  if (typeof caches !== 'undefined') await caches.delete('gali-models')
}
// WebKit may lack OffscreenCanvas inside a worker. Send only the bounded edited pixels.
async function pixels(file: Blob) {
  if (file.size > 10000000) throw Error('Photo too large')
  const b = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const canvas = document.createElement('canvas')
    if (b.width > 1280 || b.height > 1280)
      throw Error('Use an edited photo up to 1280 px')
    canvas.width = b.width
    canvas.height = b.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(b, 0, 0)
    return ctx.getImageData(0, 0, b.width, b.height)
  } finally {
    b.close()
  }
}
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
  metrics: {
    summary?: {
      images: number
      mAP: number
      AP50: number
      negatives: number
      false_alarm_images: number
    }
  }
  card: string
  cal: Calibration
  manifest: { sha: string }
  photo?: {
    detections: ModelSuggestion[]
    presence: { category: string; probability: number | null }[]
    width: number
    height: number
    pre: number
    inference: number
    post: number
  }
}
const missing = 'Model not installed'
const unavailable = 'Browser runtime unsupported'
const failed = 'Model validation failed'
const bad = 'Invalid model bundle'
const download = 'Model download failed'
const inference = 'Inference failed'
function problem(kind: string, reason: unknown) {
  return new Error(kind + ' · ' + String(reason).slice(0, 240))
}
export async function pointer(signal?: AbortSignal): Promise<string | null> {
  let active: unknown
  if (hosted) active = await rpc('published', { c: channel })
  else {
    const res = await fetch('/models/current.json', {
      cache: 'no-store',
      signal,
    })
    if (res.status === 404) return null
    if (!res.ok) throw Error('Channel HTTP ' + res.status)
    if (!res.headers.get('content-type')?.includes('json'))
      throw Error('Invalid channel response')
    const data = await res.json()
    if (data.runtime !== runtime) throw Error('Channel runtime mismatch')
    active = data.active
  }
  if (hosted && active === null) return null
  if (typeof active !== 'string' || !/^[a-f0-9]{64}$/.test(active))
    throw Error('Invalid channel hash')
  return active
}
async function load(
  d: string,
  progress: (s: string) => void,
  signal: AbortSignal,
  c = channel,
) {
  if (!/^[a-f0-9]{64}$/.test(d)) throw Error('Invalid channel hash')
  const path = '/models/' + d + '.zip'
  // Private rollback bundles require fresh owner authorization.
  const remote = !!(hosted || (c && c !== 'gali-demo'))
  if (!remote) {
    const cached = await releases.get('active').catch(() => undefined)
    if (
      cached &&
      cached.bundle === d &&
      cached.bytes.length <= 32000000 &&
      (await digest(cached.bytes)) === d
    )
      return cached.bytes
    if (cached) await releases.clear().catch(() => {})
  }
  signal.throwIfAborted()
  const auth = remote
    ? (await (await cloud()).auth.getSession()).data.session
    : null
  const base = import.meta.env.VITE_SUPABASE_URL,
    key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  const url = remote
    ? base + '/storage/v1/object/authenticated/models/' + c + '/' + d + '.zip'
    : path
  const t = performance.now()
  const r = await fetch(url, {
    signal,
    headers: remote
      ? {
          apikey: key,
          ...(auth || key.startsWith('eyJ')
            ? { Authorization: 'Bearer ' + (auth?.access_token ?? key) }
            : {}),
        }
      : {},
  })
  if (!r.ok || !r.body) throw Error('HTTP ' + r.status)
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
    progress(
      'Downloading model · ' +
        (n / 1e6).toFixed(1) +
        (size ? ' / ' + (size / 1e6).toFixed(1) : '') +
        ' MB',
    )
  }
  const bytes = new Uint8Array(n)
  let offset = 0
  for (const v of chunks) {
    bytes.set(v, offset)
    offset += v.length
  }
  signal.throwIfAborted()
  if ((await digest(bytes)) !== d)
    throw problem(bad, 'Pointer checksum mismatch')
  progress(
    'Downloaded ' + n + ' bytes in ' + fmt(performance.now() - t) + ' ms',
  )
  return bytes
}
export function check(
  bytes: Uint8Array,
  file?: ImageData,
  signal?: AbortSignal,
): Promise<Result> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Error('Cancelled'))
    let worker: Worker
    try {
      worker = new Worker(new URL('./cv.worker.ts', import.meta.url), {
        type: 'module',
      })
    } catch (e) {
      return reject(problem(unavailable, e))
    }
    const timer = setTimeout(
      () => end(problem(file ? inference : failed, 'Timed out')),
      90000,
    )
    const abort = () => end(Error('Cancelled'))
    function end(error?: Error) {
      worker.terminate()
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      if (error) reject(error)
    }
    signal?.addEventListener('abort', abort, { once: true })
    worker.onerror = (e) =>
      end(problem(unavailable, e.message || 'Worker unavailable'))
    worker.onmessageerror = () =>
      end(problem(file ? inference : failed, 'Invalid worker response'))
    worker.onmessage = ({ data }) => {
      if (data.error) return end(problem(data.phase || failed, data.error))
      if (!data.receipt?.passed || data.receipt.runtime !== runtime)
        return end(Error(failed))
      if (file && !Array.isArray(data.photo?.detections))
        return end(Error(inference))
      end()
      resolve(data)
    }
    try {
      worker.postMessage({ bytes, file }, file ? [file.data.buffer] : [])
    } catch (e) {
      end(problem(unavailable, e))
    }
  })
}
function useModel() {
  const [active, set] = useState<string | null>(),
    [msg, info] = useState(''),
    [busy, working] = useState(false),
    [result, done] = useState<Result>(),
    ctrl = useRef<AbortController | null>(null)
  useEffect(() => {
    const initial = new AbortController()
    pointer(initial.signal)
      .then((value) => {
        if (!initial.signal.aborted) set(value)
      })
      .catch((e) => {
        if (!initial.signal.aborted && !ctrl.current)
          info(problem(download, e).message)
      })
    return () => {
      initial.abort()
      ctrl.current?.abort()
      ctrl.current = null
    }
  }, [])
  function cancel() {
    ctrl.current?.abort()
    ctrl.current = null
    working(false)
    info('Cancelled')
  }
  async function run(file?: Blob, zip?: File, override?: string, c?: string) {
    ctrl.current?.abort()
    const ac = new AbortController()
    ctrl.current = ac
    const signal = ac.signal
    const progress = (text: string) => {
      if (!signal.aborted) info(text)
    }
    progress('Reading bundle…')
    working(true)
    done(undefined)
    let phase = zip ? bad : download
    try {
      if (
        typeof WebAssembly === 'undefined' ||
        !globalThis.crypto?.subtle ||
        typeof Worker === 'undefined'
      )
        throw Error(unavailable)
      if (zip && zip.size > 32000000) throw Error('Bundle too large')
      if (!zip && !override && !active) throw Error(missing)
      const bytes = zip
        ? new Uint8Array(await zip.arrayBuffer())
        : await load(override || active!, progress, signal, c)
      signal.throwIfAborted()
      phase = inference
      const image = file ? await pixels(file) : undefined
      signal.throwIfAborted()
      phase = failed
      progress('Checking files and running WASM canaries…')
      const result = await check(bytes, image, signal)
      signal.throwIfAborted()
      if (!zip && !override) {
        phase = download
        const current = await pointer(signal)
        signal.throwIfAborted()
        phase = failed
        if (current !== result.receipt.bundle) {
          set(current)
          throw Error('Model channel changed. Verify the new version.')
        }
      }
      if (!zip && result.receipt.status !== 'trained_evaluated')
        throw Error('Untrained channel rejected')
      if (!zip && !override && !hosted) {
        try {
          if ((await releases.get('active'))?.bundle !== result.receipt.bundle)
            await releases.put({
              id: 'active',
              bundle: result.receipt.bundle,
              bytes,
            })
          await caches.delete('gali-models')
        } catch {
          /* Private browsing can prevent persistent caching. */
        }
      }
      signal.throwIfAborted()
      const saved = await db
        .table('receipts')
        .put(result.receipt)
        .then(
          () => true,
          () => false,
        )
      signal.throwIfAborted()
      done(result)
      info(
        'Browser validation passed' +
          (saved ? '' : ' · Receipt storage unavailable'),
      )
      return result
    } catch (e) {
      const error = signal.aborted
        ? Error('Cancelled')
        : e instanceof Error &&
            [
              missing,
              unavailable,
              failed,
              bad,
              download,
              inference,
              'Cancelled',
            ].some((x) => e.message.startsWith(x))
          ? e
          : problem(phase, e)
      progress(error.message + ' · Manual entry remains available.')
      throw error
    } finally {
      if (ctrl.current === ac) {
        ctrl.current = null
        working(false)
      }
    }
  }
  const validate = (zip?: File) =>
    run(undefined, zip).catch(() => {
      /* run displays the failure */
    })
  return {
    active,
    set,
    result,
    msg,
    info,
    run,
    cancel,
    validate,
    busy,
    reset: () => {
      cancel()
      info('')
      done(undefined)
    },
  }
}
function Limits() {
  const { t } = useApp()
  return (
    <p className="model-notice">
      {t(
        'AI suggestions are experimental. The detector may miss road damage or flag healthy surfaces. Verify observations manually. D10 (transverse cracks) had zero AP50 and no useful detection in this evaluation.',
        'एआई के सुझाव प्रयोगात्मक हैं। क्षति छूट सकती है या गलत चेतावनी मिल सकती है। स्वयं जाँच करें। इस परीक्षण में D10 (आड़ी दरार) की AP50 शून्य थी।',
      )}
    </p>
  )
}
function channelLabel(active?: string | null) {
  return active ? 'Active model' : active === null ? missing : 'Model channel'
}
export function ActiveEvidence() {
  const m = useModel(),
    s = m.result?.metrics.summary
  return (
    <section className="panel detector" id="detector">
      <div className="eyebrow">SSDLite 320 · Browser inference</div>
      <h2>Detector · {channelLabel(m.active)}</h2>
      {m.active ? (
        <>
          <Limits />
          <div className="row">
            <button
              className="primary"
              disabled={m.busy}
              onClick={() => m.validate()}
            >
              Load &amp; verify metrics
            </button>
            {m.busy && <button onClick={m.cancel}>Cancel</button>}
            <code title={m.active}>ZIP {m.active.slice(0, 12)}…</code>
          </div>
        </>
      ) : (
        <p>Manual observation only. No measured image results loaded.</p>
      )}
      <p role="status">{m.msg}</p>
      {s && (
        <>
          <p>
            Measured on public held-out images · RDD2022 India · {s.images}{' '}
            internal test images
          </p>
          <div className="model-grid">
            <div>
              AP50<strong>{(s.AP50 * 100).toFixed(2)}%</strong>
            </div>
            <div>
              mAP@50:95<strong>{(s.mAP * 100).toFixed(2)}%</strong>
            </div>
            <div>
              False alarms on negatives
              <strong>
                {s.false_alarm_images} / {s.negatives}
              </strong>
            </div>
          </div>
          <p>
            WASM consistency checks compare browser output with Python. Field
            performance is unknown.
          </p>
          <details>
            <summary>Class results, calibration and thresholds</summary>
            <pre>{m.result?.card}</pre>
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
    [threshold, set] = useState<number | null>(null)
  const visible = p
    ? visibleCandidates(p.detections, m.result!.cal, threshold)
    : []
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!p) return
    let stale = false
    createImageBitmap(file, { imageOrientation: 'from-image' })
      .then((b) => {
        try {
          const c = ref.current?.getContext('2d')
          if (!c || stale) return
          c.drawImage(b, 0, 0)
          c.strokeStyle = '#ffb200'
          c.lineWidth = 3
          for (const {
            box: [x, y, X, Y],
          } of visible)
            c.strokeRect(x, y, X - x, Y - y)
        } finally {
          b.close()
        }
      })
      .catch(() => {
        if (!stale)
          m.info('Overlay unavailable. Verify the edited photo manually.')
      })
    return () => {
      stale = true
    }
  }, [p, file, threshold])
  async function detect() {
    try {
      const result = await m.run(file)
      set(null)
      onResult(visibleCandidates(result.photo!.detections, result.cal, null))
    } catch {
      /* Preserve saved suggestions on failure or cancellation. */
    }
  }
  return (
    <div className="guide">
      {m.active ? (
        <>
          <Limits />
          <button type="button" disabled={m.busy} onClick={detect}>
            Run local detector
          </button>{' '}
          {m.busy && (
            <button type="button" onClick={m.cancel}>
              Cancel
            </button>
          )}
        </>
      ) : (
        channelLabel(m.active) + ' · use manual assessment.'
      )}
      <p role="status">{m.msg}</p>
      {p && (
        <>
          <strong role="status">
            {visible.length
              ? visible.length + ' candidate suggestions shown'
              : 'No detections at this threshold. This does not establish road safety.'}
          </strong>
          <canvas
            ref={ref}
            width={p.width}
            height={p.height}
            aria-label="Candidate boxes on the edited image"
          />
          <label>
            Display threshold{' '}
            {threshold === null ? '· class defaults' : threshold.toFixed(2)}
            <input
              type="range"
              min=".01"
              max="1"
              step=".01"
              value={threshold ?? 0.5}
              onChange={(e) => set(+e.target.value)}
            />
          </label>
          <button type="button" onClick={() => set(null)}>
            Use class defaults
          </button>
          <p>
            Preview up to ten boxes. Saved suggestions always use the validation
            cutoffs. Scores are raw.
          </p>
          {visible.map((v, i) => (
            <span key={i}>
              {v.category} · raw {v.raw.toFixed(3)}{' '}
            </span>
          ))}
          <details>
            <summary>Class cutoffs and image-level estimates</summary>
            {p.presence.map((x) => (
              <p key={x.category}>
                {x.category} · cutoff{' '}
                {m.result?.cal.classes?.[x.category].threshold.toFixed(3)} ·{' '}
                {x.probability === null
                  ? 'uncalibrated'
                  : 'image presence estimate ' + x.probability.toFixed(3)}
              </p>
            ))}
          </details>
          <p>
            WASM · {fmt(p.pre)} ms preprocessing · {fmt(p.inference)} ms
            inference · {fmt(p.post)} ms decoding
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
      local ||
      role !== 'owner' ||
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
        {m.active ? 'Published ID · ' + m.active : channelLabel(m.active)} ·{' '}
        {own ? 'Owner channel ' + own.id : 'Private local preview'}
      </p>
      <p>
        Only upload the safe ZIP from the training pipeline. Validation checks
        the model contract, file hashes, pixels, raw heads and decoding in
        single-thread WASM. Smoke weights cannot be activated.
      </p>
      {m.active && <Limits />}
      <input
        type="file"
        aria-label="Training bundle"
        accept=".zip"
        onChange={(e) => {
          m.reset()
          select(e.target.files?.[0])
        }}
      />
      <div className="row">
        <button
          className="primary"
          disabled={!file || m.busy}
          onClick={() => m.validate(file)}
        >
          Validate bundle
        </button>
        {m.busy && <button onClick={m.cancel}>Cancel</button>}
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
