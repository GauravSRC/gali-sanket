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
  mkdtempSync,
  statSync,
  unlinkSync,
} from 'node:fs'
import { dirname, resolve } from 'node:path'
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
const dry = args.includes('--dry-run')
if (
  args.some(
    (x) =>
      x.startsWith('--') &&
      ![
        '--import-only',
        '--development',
        '--commit',
        '--push',
        '--hosted',
        '--dry-run',
      ].includes(x),
  )
)
  throw Error('Unknown release option')
if ((dry || only) && (commit || push))
  throw Error('Only full releases can commit')
if (!dev && !dry && git('status', '--porcelain'))
  throw Error(
    'A clean tree is required. Use --dry-run to validate a candidate during development.',
  )
const paths = []
mkdirSync('.cache', { recursive: true })
const stage = mkdtempSync('.cache/release-').replaceAll('\\', '/')
const dist = stage + '/dist'
const target = (name) => stage + '/' + name
function stageFile(name, content) {
  mkdirSync(dirname(target(name)), { recursive: true })
  if (typeof content === 'string' || Buffer.isBuffer(content))
    write(target(name), content)
  else json(target(name), content)
  paths.push(name)
}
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
  if (+git('rev-list', '--count', 'HEAD') >= 29)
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
  zip = target('hosted.zip')
  write(zip, b)
} else {
  if (!zip || !existsSync(zip))
    throw Error('Supply the downloaded gali-model-bundle.zip or --hosted')
  // Keep previews local and prevent an unrelated configured hosted channel masking this artifact.
  process.env.VITE_PUBLIC_MODEL_CHANNEL = 'gali-demo'
}
if (!dev && !hosted && channel && channel !== 'gali-demo')
  throw Error('Disable the hosted model channel for a static release')
if (statSync(zip).size > 32000000) throw Error('Bundle exceeds 32 MB')
const input = read(zip),
  bundle = digest(input)
const approved = load('data/manifests/artifact.json').approved
if (!dev && bundle !== approved.bundle)
  throw Error(
    'Unapproved ZIP digest. Review the artifact and update the approval record first.',
  )
const snapshot = target('input.zip')
write(snapshot, input)
await build({ logLevel: 'error', build: { outDir: resolve(dist) } })
const { receipt, metrics, manifest, cal } = await browse(
  (p) => canary(snapshot, p),
  {},
  dist,
)
const trained = receipt.status === 'trained_evaluated'
if (
  !receipt.passed ||
  !receipt.post.comparable ||
  receipt.post.matches <
    0.9 * Math.max(receipt.post.native, receipt.post.browser) ||
  receipt.bundle !== bundle ||
  trained === dev ||
  receipt.runtime !== '1.23.2/v1'
)
  throw Error(
    'Invalid status or numerical parity. Smoke ZIPs cannot be released.',
  )
if (
  trained &&
  (receipt.hash !== approved.model ||
    manifest.sha !== approved.trainingSource ||
    manifest.split !== load('data/manifests/rdd-splits.json').hash)
)
  throw Error('Model, training revision or split mismatch')
const pointer = dir + '/current.json'
if (!dev && !hosted) {
  const filename = bundle + '.zip'
  stageFile(dir + '/' + filename, input)
  stageFile(pointer, { active: bundle, runtime: receipt.runtime })
  mkdirSync(dist + '/models', { recursive: true })
  copyFileSync(target(dir + '/' + filename), dist + '/models/' + filename)
  copyFileSync(target(pointer), dist + '/models/current.json')
}
if (dev) {
  stageFile('data/manifests/runtime-validation.json', receipt)
  console.log('Isolated smoke validation', receipt, stage)
}
const pct = (x) => (x * 100).toFixed(2) + '%'
const summary = metrics.summary
const best = trained
  ? metrics.history.reduce((a, b) => (b.val_ap50 > a.val_ap50 ? b : a))
  : null
const short = trained
  ? 'India holdout · ' +
    summary.images +
    ' images · AP50 ' +
    pct(summary.AP50) +
    ' · mAP@50:95 ' +
    pct(summary.mAP) +
    '. D10 AP50 ' +
    pct(metrics.classes.D10.AP50) +
    '.'
  : 'Development preview only. No evaluated model active.'
const report = trained
  ? [
      '**' + short + '**',
      'The grouped RDD2022 test contains ' +
        summary.groups +
        ' groups. At the class cutoffs, ' +
        summary.false_alarm_images +
        ' of ' +
        summary.negatives +
        ' negative images triggered a false alarm. A human must check every suggestion.',
      'Training source `' +
        manifest.sha +
        '` · best validation epoch ' +
        best.epoch +
        ' of ' +
        metrics.history.length +
        ' completed. Browser parity matched ' +
        receipt.post.matches +
        '/' +
        receipt.post.native +
        ' native boxes. This checks implementation consistency only.',
    ].join('\n\n')
  : short
const registry = {
  status: receipt.status,
  source: manifest.sha,
  hash: receipt.hash,
  bundle,
  split: manifest.split,
  timestamp: receipt.at,
  summaryText: short,
  metrics: trained ? summary : null,
  classes: metrics.classes,
  history: metrics.history,
  bestEpoch: best?.epoch,
  calibration: cal,
  denominator: summary?.images ?? 0,
  unit: 'images, groups and AP fractions',
  definition: 'Internal grouped RDD2022 India holdout, AP@[.50:.95] and AP50',
}
const patch = (file, body) => {
  const pattern = /<!-- model-status -->[\s\S]*?<!-- \/model-status -->/
  const original = read(file, 'utf8')
  if (!pattern.test(original)) throw Error('Missing model marker in ' + file)
  stageFile(
    file,
    original.replace(
      pattern,
      '<!-- model-status -->\n' + body + '\n<!-- /model-status -->',
    ),
  )
}
if (!dev) stageFile('data/manifests/runtime-validation.json', receipt)
stageFile('data/manifests/model-result.json', registry)
for (const name of [
  'README.md',
  'docs/MODEL_CARD.md',
  'docs/VERIFICATION.md',
  'submission/SUBMISSION_FIELDS.md',
]) {
  let detail = report
  if (name === 'docs/MODEL_CARD.md' && trained) {
    detail +=
      '\n\n| Label | Test boxes | Selected predictions | AP50 | Raw cutoff | Presence fit |\n|---|---:|---:|---:|---:|---|\n'
    for (const label of manifest.classes.slice(1)) {
      const m = metrics.classes[label],
        c = cal.classes[label]
      detail +=
        '| ' +
        [
          label,
          m.truth,
          m.predictions,
          pct(m.AP50),
          c.threshold.toFixed(4),
          c.weights ? 'Yes' : 'No',
        ].join(' | ') +
        ' |\n'
    }
  }
  if (name === 'docs/VERIFICATION.md' || name === 'docs/MODEL_CARD.md') {
    detail +=
      '\n\n' +
      receipt.provider +
      ' · startup ' +
      receipt.init.toFixed(1) +
      ' ms · first inference ' +
      receipt.cold.toFixed(1) +
      ' ms · ' +
      receipt.runs +
      ' warm inferences, median ' +
      receipt.p50.toFixed(1) +
      ' ms and p95 ' +
      receipt.p95.toFixed(1) +
      ' ms. Desktop Chromium canary only.\n\nZIP `' +
      receipt.bundle +
      '`\n\nONNX `' +
      receipt.hash +
      '`'
  }
  if (trained && name === 'submission/SUBMISSION_FIELDS.md')
    detail =
      short +
      ' ' +
      summary?.false_alarm_images +
      ' of ' +
      summary?.negatives +
      ' negative images triggered false alarms. All findings require human review.'
  if (name === 'README.md' && trained)
    detail +=
      '\n\n[Watch the silent captioned walkthrough](submission/GaliSanket.mp4) · [Browser evidence](https://gali-sanket.vercel.app/evidence)'
  patch(name, detail)
}
const state = load('BUILD_STATUS.json')
state.model = receipt.status
state.trainingRequired = !trained
state.trainingSource = manifest.sha
state.applicationSource = sha
state.browserReceipt = 'data/manifests/runtime-validation.json'
state.bundle = bundle
state.modelHash = receipt.hash
state.channel = dev ? 'development' : hosted ? 'hosted' : 'static'
if (trained) {
  state.unexecuted = state.unexecuted.filter(
    (x) => !['Kaggle GPU run', 'trained model publication'].includes(x),
  )
  state.tested = [
    ...new Set([
      ...state.tested,
      'Kaggle T4 run from supplied notebook and ZIP',
      'Trained browser WASM parity',
    ]),
  ]
}
if (!only) {
  const seconds = await capture(trained, stage, dist)
  await pitch(short, target('submission'))
  const screens = readdirSync(target('submission/screenshots')).filter((n) =>
    /^\d{2}-[a-z-]+\.png$/.test(n),
  )
  if (trained && screens.length !== 13) throw Error('Incomplete screenshot set')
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
    'RELEASE.md',
    ...screens.map((n) => 'screenshots/' + n),
  ]
  state.submission = { seconds, captions: true, trained, source: sha }
  stageFile(
    'submission/RELEASE.md',
    '# Release report\n\n' +
      report +
      '\n\nApplication source `' +
      sha +
      '`. The packaging commit follows this revision. ' +
      seconds.toFixed(2) +
      '-second silent walkthrough with burned-in captions. Synthetic incidents only. See [manifest](release-manifest.json) for digests and the WASM receipt.\n\n' +
      (dev
        ? 'Isolated preview.'
        : hosted
          ? 'Hosted channel.'
          : 'Static model packaged for Vercel. Deployment and video upload are separate actions.') +
      '\n',
  )
  const assets = names.map((name) => {
    const path = 'submission/' + name
    const bytes = read(target(path))
    if (!bytes.length) throw Error('Empty release asset ' + name)
    paths.push(path)
    return { name, bytes: bytes.length, sha256: digest(bytes) }
  })
  paths.push('docs/DEMO_SCRIPT.md')
  stageFile('submission/release-manifest.json', {
    source: sha,
    trainingSource: manifest.sha,
    bundle,
    model: receipt.hash,
    receipt,
    registry,
    simulation: load('apps/web/public/results.json').source,
    seconds,
    assets,
    publication: state.channel,
    verification: {
      browserParity: receipt.passed,
      boxMatches: receipt.post.matches,
      trained,
      captionedWalkthrough: true,
    },
  })
} else state.submission = { needsRefresh: true }
stageFile('BUILD_STATUS.json', state)
if (trained && !only)
  execFileSync(process.execPath, ['scripts/verify-release.mjs', stage], {
    stdio: 'inherit',
  })
console.log('Validated', receipt, stage)
if (!dry && !dev) {
  if (git('status', '--porcelain') || git('rev-parse', 'HEAD') !== sha)
    throw Error('Tree changed during rendering. Candidate retained at ' + stage)
  const files = [...new Set(paths.filter((x) => x !== pointer))]
  if (paths.includes(pointer)) files.push(pointer)
  const previous = new Map()
  try {
    for (const name of files) {
      const next = read(target(name))
      previous.set(name, existsSync(name) ? read(name) : null)
      mkdirSync(dirname(name), { recursive: true })
      const tmp = name + '.release.tmp'
      write(tmp, next, { flag: 'wx' })
      if (digest(read(tmp)) !== digest(next))
        throw Error('Write verification failed for ' + name)
      renameSync(tmp, name)
    }
    if (!only)
      for (const a of load('submission/release-manifest.json').assets) {
        if (digest(read('submission/' + a.name)) !== a.sha256)
          throw Error('Asset mismatch ' + a.name)
      }
  } catch (e) {
    for (const [name, data] of [...previous].reverse())
      if (data) write(name, data)
      else if (existsSync(name)) unlinkSync(name)
    throw e
  }
  if (commit) {
    if (
      +git('rev-list', '--count', 'HEAD') >= 29 ||
      git('branch', '--show-current') !== 'main'
    )
      throw Error('History guard')
    git('add', '--', ...files.filter((x) => x !== 'submission/GaliSanket.mp4'))
    git('add', '-f', '--', 'submission/GaliSanket.mp4')
    if (git('diff', '--cached', '--name-only'))
      git(
        'commit',
        '-m',
        'Publish validated Kaggle model and refreshed submission evidence',
        '--',
        ...files,
      )
    if (push) git('push', 'origin', 'main')
  }
  console.log(
    short,
    only
      ? 'Import ready. Refresh submission before publishing.'
      : 'See submission/RELEASE.md',
  )
}
