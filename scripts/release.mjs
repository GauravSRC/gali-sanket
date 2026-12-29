import { browse, canary } from './browser.mjs'
import { capture, python } from './capture.mjs'
import { pitch } from './pitch.mjs'
import {
  existsSync,
  mkdirSync,
  readFileSync as read,
  writeFileSync as write,
  copyFileSync,
  renameSync,
  readdirSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { build, loadEnv } from 'vite'
import { createClient } from '@supabase/supabase-js'

const args = process.argv.slice(2),
  dev = args.includes('--development'),
  hosted = args.includes('--hosted'),
  only = args.includes('--import-only')
const commit = args.includes('--commit'),
  push = args.includes('--push')
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim()
const sha = git('rev-parse', 'HEAD')
const digest = (b) => createHash('sha256').update(b).digest('hex')
const json = (f, obj) => write(f, JSON.stringify(obj, null, 2) + '\n')
const load = (f) => JSON.parse(read(f, 'utf8'))
const env = loadEnv('production', process.cwd(), 'VITE_')
const dir = 'apps/web/public/models',
  channel = env.VITE_PUBLIC_MODEL_CHANNEL
const paths = []
mkdirSync('.cache', { recursive: true })
mkdirSync('submission', { recursive: true })
if (
  dev &&
  (hosted || commit || push || only || existsSync(dir + '/current.json'))
)
  throw Error(
    'Development is isolated. No publication, existing model pointer or commit allowed.',
  )
if (push && !commit) throw Error('Pass --commit with --push')
if (commit) {
  if (git('status', '--porcelain'))
    throw Error(
      'Commit mode needs a clean tree to protect unrelated changes. Move the ZIP outside the repo or use ignored .cache.',
    )
  if (+git('rev-list', '--count', 'HEAD') >= 23)
    throw Error('Commit cap reached')
  if (
    !/^https:\/\/github.com\/GauravSRC\/gali-sanket(?:\.git)?$/.test(
      git('remote', 'get-url', 'origin'),
    ) ||
    git('branch', '--show-current') !== 'main'
  )
    throw Error('Check the main branch and intended origin')
}
let zip = args.find((x) => !x.startsWith('--'))
if (!only)
  try {
    execFileSync(python, [
      '-c',
      'import imageio_ffmpeg as f,subprocess;assert b"subtitles" in subprocess.check_output([f.get_ffmpeg_exe(),"-hide_banner","-filters"])',
    ])
  } catch {
    throw Error(
      'Install Python and imageio-ffmpeg==0.6.0 with subtitle-enabled FFmpeg. See docs/MANUAL_STEPS.md.',
    )
  }
if (hosted) {
  if (
    !channel ||
    channel === 'gali-demo' ||
    !env.VITE_SUPABASE_URL?.startsWith('https://') ||
    !env.VITE_SUPABASE_PUBLISHABLE_KEY
  )
    throw Error('Set the three public VITE values locally first')
  const c = createClient(
    env.VITE_SUPABASE_URL,
    env.VITE_SUPABASE_PUBLISHABLE_KEY,
  )
  const { data: d, error } = await c.rpc('published', { c: channel })
  if (error || !/^[a-f0-9]{64}$/.test(d))
    throw Error('Cannot read the selected published model')
  const { data: blob } = await c.storage
    .from('models')
    .download(channel + '/' + d + '.zip')
  if (!blob || blob.size > 32000000)
    throw Error('Public-safe ZIP missing or over limit')
  const b = Buffer.from(await blob.arrayBuffer())
  if (digest(b) !== d) throw Error('Channel digest mismatch')
  zip = '.cache/hosted.zip'
  write(zip, b)
} else {
  if (!zip || !existsSync(zip))
    throw Error('Supply the downloaded gali-model-bundle.zip or --hosted')
  // Keep previews local and prevent an unrelated configured hosted channel masking this artifact.
  process.env.VITE_PUBLIC_MODEL_CHANNEL = 'gali-demo'
}
if (!dev && !hosted && channel && channel !== 'gali-demo')
  console.warn(
    'Static release. Remove the hosted channel from the production build before deploying this variant.',
  )
const buildLocal = () => build({ logLevel: 'error' })
await buildLocal()
const checked = await browse((p) => canary(zip, p))
const { receipt, metrics, manifest } = checked
const trained = receipt.status === 'trained_evaluated'
if (
  !receipt.passed ||
  !receipt.post.comparable ||
  receipt.post.matches < 0.9 * receipt.post.native ||
  receipt.bundle !== digest(read(zip)) ||
  trained === dev ||
  receipt.runtime !== '1.23.2/v1'
)
  throw Error(
    'Invalid status or parity. Untrained weights are restricted to --development.',
  )
if (!dev && !hosted) {
  mkdirSync(dir, { recursive: true })
  const file = dir + '/' + receipt.bundle + '.zip'
  copyFileSync(zip, file + '.tmp')
  if (digest(read(file + '.tmp')) !== receipt.bundle)
    throw Error('Import checksum mismatch')
  renameSync(file + '.tmp', file)
  json(dir + '/current.json.tmp', {
    active: receipt.bundle,
    runtime: receipt.runtime,
  })
  renameSync(dir + '/current.json.tmp', dir + '/current.json')
  paths.push(file, dir + '/current.json')
  await buildLocal()
} else if (dev) {
  mkdirSync('.cache/development', { recursive: true })
  copyFileSync(zip, '.cache/development/' + receipt.bundle + '.zip')
}
const status = trained
  ? 'Internal RDD2022 holdout · ' +
    metrics.summary.images +
    ' images · mAP ' +
    metrics.summary.mAP.toFixed(3) +
    ' · AP50 ' +
    metrics.summary.AP50.toFixed(3) +
    '.'
  : 'Full training is pending. Browser and CPU checks used development weights.'
const registry = {
  status: trained ? 'measured on public held-out images' : 'smoke_untrained',
  source: manifest.sha,
  hash: receipt.hash,
  timestamp: receipt.at,
  metrics: trained ? metrics.summary : null,
  denominator: metrics.summary?.images ?? 0,
  unit: 'image count and AP fractions',
  definition: 'Internal grouped RDD2022 holdout, AP@[.50:.95] and AP50',
}
json('data/manifests/runtime-validation.json', receipt)
json('data/manifests/model-result.json', registry)
paths.push(
  'data/manifests/runtime-validation.json',
  'data/manifests/model-result.json',
)
const fileList = [
  'README.md',
  'docs/MODEL_CARD.md',
  'submission/SUBMISSION_FIELDS.md',
]
for (const file of fileList) {
  const marker = '<!-- model-status -->',
    block = marker + '\n' + status + '\n<!-- /model-status -->'
  const original = read(file, 'utf8')
  write(
    file,
    original.includes(marker)
      ? original.replace(
          /<!-- model-status -->[\s\S]*?<!-- \/model-status -->/,
          block,
        )
      : original + '\n' + block + '\n',
  )
  paths.push(file)
}
const state = load('BUILD_STATUS.json')
state.model = registry.status
state.trainingRequired = !trained
if (trained)
  state.unexecuted = state.unexecuted.filter(
    (x) =>
      x !== 'Kaggle GPU run' && !(hosted && x === 'trained model publication'),
  )
state.browserReceipt = 'data/manifests/runtime-validation.json'
state.bundle = receipt.bundle
if (!only) {
  const seconds = await capture(trained)
  await pitch(status)
  const names = [
    'Abstract.pdf',
    'Abstract.html',
    'Pitch.pdf',
    'Pitch.html',
    'Pitch.pptx',
    'Summary.pdf',
    'Summary.html',
    'Summary.pptx',
    'demo.srt',
    'GaliSanket.mp4',
    'SUBMISSION_FIELDS.md',
    ...readdirSync('submission/screenshots')
      .filter((n) => /^0[1-9]-[a-z-]+\.png$/.test(n))
      .map((n) => 'screenshots/' + n),
  ]
  const assets = names.map((name) => {
    const bytes = read('submission/' + name)
    return { name, bytes: bytes.length, sha256: digest(bytes) }
  })
  state.submission = { seconds, captions: true, trained, source: sha }
  json('submission/release-manifest.json', {
    source: sha,
    model: receipt.hash,
    receipt,
    registry,
    simulation: load('apps/web/public/results.json').source,
    seconds,
    assets,
    publication: dev
      ? 'isolated development preview'
      : hosted
        ? 'hosted channel'
        : 'static import awaiting deployment',
  })
  write(
    'submission/RELEASE.md',
    '# Release report\n\n' +
      status +
      '\n\nSource ' +
      sha +
      ' · ' +
      seconds.toFixed(2) +
      ' second silent video. See release-manifest.json for checksums. ' +
      (dev
        ? 'Development preview only. No model activated.'
        : hosted
          ? 'Verified hosted bundle.'
          : 'Static files ready. Deploy after review.') +
      '\n',
  )
  paths.push(
    'docs/DEMO_SCRIPT.md',
    'submission/RELEASE.md',
    'submission/release-manifest.json',
    ...names.filter((n) => !n.endsWith('mp4')).map((n) => 'submission/' + n),
  )
}
json('BUILD_STATUS.json', state)
paths.push('BUILD_STATUS.json')
if (commit) {
  const files = [...new Set(paths)]
  git('add', '--', ...files)
  if (+git('rev-list', '--count', 'HEAD') >= 23)
    throw Error('Commit cap reached')
  if (git('diff', '--cached', '--name-only', '--', ...files))
    git(
      'commit',
      '-m',
      'Refresh verified model and release evidence',
      '--',
      ...files,
    )
  if (push) git('push', 'origin', 'main')
}
console.log(
  status,
  'Browser receipt:',
  receipt.bundle,
  only ? 'Import ready' : 'See submission/RELEASE.md',
)
