import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync as read, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
const root = process.argv[2] || '.'
const load = (file) => JSON.parse(read(join(root, file), 'utf8'))
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const m = load('submission/release-manifest.json')
const approved = JSON.parse(
  read('data/manifests/artifact.json', 'utf8'),
).approved
const model = load('data/manifests/model-result.json')
const state = load('BUILD_STATUS.json')
assert.equal(m.source, state.applicationSource)
assert.equal(m.trainingSource, approved.trainingSource)
assert.equal(m.trainingSource, model.source)
assert.equal(m.bundle, approved.bundle)
assert.equal(m.model, approved.model)
assert.equal(m.bundle, state.bundle)
assert.equal(m.model, state.modelHash)
assert.equal(m.bundle, model.bundle)
assert.equal(m.model, model.hash)
assert.deepEqual(load('data/manifests/runtime-validation.json'), m.receipt)
assert.deepEqual(m.registry, model)
assert.equal(m.receipt.passed, true)
assert.equal(m.receipt.bundle, m.bundle)
assert.equal(m.receipt.hash, m.model)
assert.equal(m.receipt.status, 'trained_evaluated')
assert.ok(
  m.receipt.post.comparable &&
    m.receipt.post.matches >=
      0.9 * Math.max(m.receipt.post.native, m.receipt.post.browser),
)
assert.equal(
  m.simulation,
  JSON.parse(read('apps/web/public/results.json', 'utf8')).source,
)
if (m.publication === 'static') {
  const base = 'apps/web/public/models/'
  assert.deepEqual(load(base + 'current.json'), {
    active: m.bundle,
    runtime: m.receipt.runtime,
  })
  assert.equal(hash(read(join(root, base + m.bundle + '.zip'))), m.bundle)
}
assert.ok(m.seconds >= 120 && m.seconds <= 180)
const unique = new Set()
for (const asset of m.assets) {
  assert.match(asset.name, /^(?:screenshots\/)?[\w.-]+$/)
  assert.ok(!unique.has(asset.name))
  unique.add(asset.name)
  const bytes = read(join(root, 'submission', asset.name))
  assert.equal(bytes.length, asset.bytes, asset.name)
  assert.equal(hash(bytes), asset.sha256, asset.name)
}
for (const name of [
  'Pitch.pdf',
  'Pitch.pptx',
  'Summary.pdf',
  'Summary.pptx',
  'Abstract.pdf',
  'GaliSanket.mp4',
  'SUBMISSION_FIELDS.md',
  'demo.srt',
  'RELEASE.md',
  'screenshots/11-detector.png',
  'screenshots/12-architecture.png',
  'screenshots/13-policy-chart.png',
])
  assert.ok(unique.has(name), name)
for (const name of [
  'README.md',
  'docs/VERIFICATION.md',
  'docs/MODEL_CARD.md',
  'submission/SUBMISSION_FIELDS.md',
]) {
  const text = read(join(root, name), 'utf8')
  assert.ok(text.includes(model.summaryText), name)
  for (const [, link] of text.matchAll(/\]\(([^)]+)\)/g)) {
    if (/^(https?:|#)/.test(link)) continue
    const file = join(name, '..', link.split('#')[0])
    assert.ok(existsSync(join(root, file)) || existsSync(file), file)
  }
}
if (!process.argv[2])
  execFileSync('git', ['merge-base', '--is-ancestor', m.source, 'HEAD'])
console.log(
  'Verified release',
  m.bundle,
  unique.size,
  'assets',
  m.seconds,
  'seconds',
)
