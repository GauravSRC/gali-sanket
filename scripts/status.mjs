import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim()
const sha = git('rev-parse', '--verify', '--quiet', 'HEAD^{commit}') || ''
const count = Number(git('rev-list', '--count', 'HEAD'))
const mode = process.argv[2]
console.log({ sha, count, remaining: 29 - count, node: process.version })
if (mode === 'guard' && count >= 29) throw Error('29 commits reached')
if (mode !== 'guard') {
  for (const f of [
    'package-lock.json',
    'node_modules/vite/package.json',
    'notebooks/GaliSanket_Kaggle.ipynb',
    'apps/web/public/results.json',
    'supabase/migrations/202612290001_setup.sql',
  ])
    console.log(f, existsSync(f) ? 'available' : 'missing')
  const py = existsSync('.venv/Scripts/python.exe')
    ? '.venv/Scripts/python.exe'
    : existsSync('.venv/bin/python')
      ? '.venv/bin/python'
      : 'python'
  try {
    console.log(
      execFileSync(
        py,
        [
          '-c',
          'import sys,importlib.util as u;print(sys.version.split()[0],{k:bool(u.find_spec(k)) for k in ["torch","torchvision","onnx","onnxruntime","imageio_ffmpeg"]})',
        ],
        { encoding: 'utf8' },
      ).trim(),
    )
  } catch {
    console.warn('Python missing. Needed for local detector tests and video.')
  }
  console.log(
    'Local environment file present',
    existsSync('.env.local'),
    'Python environment',
    existsSync('.venv'),
  )
  if (process.versions.node.split('.')[0] !== '22')
    console.warn('Use Node 22.14+ (22.x)')
  if (mode === 'handoff') {
    const note =
      'GALI_REPO_COMMIT=' +
      sha +
      '\nFollow docs/MANUAL_STEPS.md. Verify the public branch contains this commit.\n'
    writeFileSync('handoff.local', note)
    console.log(note)
  }
}
