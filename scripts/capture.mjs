import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { browse } from './browser.mjs'
export const python = existsSync('.venv/Scripts/python.exe')
  ? '.venv/Scripts/python.exe'
  : existsSync('.venv/bin/python')
    ? '.venv/bin/python'
    : 'python'
const pad = (x) => String(x).padStart(2, '0')
function stamp(n) {
  return (
    '00:' +
    pad(Math.floor(n / 60)) +
    ':' +
    pad(Math.floor(n % 60)) +
    ',' +
    String(Math.floor((n % 1) * 1000)).padStart(3, '0')
  )
}
export async function capture(trained = false, root = '.', outDir) {
  const dir = root + '/submission',
    shots = dir + '/screenshots'
  mkdirSync(root + '/docs', { recursive: true })
  mkdirSync(shots, { recursive: true })
  const ffmpeg = execFileSync(
    python,
    ['-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'],
    { encoding: 'utf8' },
  ).trim()
  const cues = []
  let video
  const width = 1440,
    height = 960
  await browse(
    async (p, context) => {
      p.setDefaultTimeout(14000)
      const start = performance.now()
      const elapsed = () => (performance.now() - start) / 1000
      const button = (name) => p.getByRole('button', { name, exact: true })
      const text = (s) => p.getByText(s, { exact: true })
      const shot = (name) => p.screenshot({ path: shots + '/' + name + '.png' })
      const wait = async (until, caption, step) => {
        console.log('Capture', Math.round(elapsed()), caption)
        cues.push({ from: elapsed(), caption })
        await step()
        await p.waitForTimeout(Math.max(1400, (until - elapsed()) * 1000))
      }
      const scroll = (selector) =>
        p
          .locator(selector)
          .first()
          .evaluate((el) => el.scrollIntoView({ block: 'center' }))
      const body = () => p.locator('main').innerText()
      await p.goto('/')
      await p.getByText('4 planned visits').waitFor()
      await p.evaluate(() => document.fonts.ready)
      await wait(
        9,
        'One supervisor has a single crew. Which streets should they inspect before the shift ends?',
        () => shot('01-home'),
      )
      await wait(
        18,
        'Six illustrative zones. Reports cluster near the market. Amber points have old or missing observations.',
        async () => {
          await text('Try demo').click()
          await p.getByText('Start inspection').waitFor()
          await shot('02-desk')
        },
      )
      await wait(
        23,
        'At 80 minutes the crew can visit more checkpoints. The planner recalculates the return trip.',
        async () => {
          const budget = p.getByRole('slider', { name: 'Shift budget' })
          for (let i = 0; i < 4; i++) await budget.press('ArrowRight')
          await p.getByText('80 min', { exact: true }).first().waitFor()
          await text('Start inspection').waitFor()
          await shot('10-budget')
        },
      )
      await wait(
        28,
        'Back to 60 minutes. Repeated reports can describe one concern.',
        async () => {
          const budget = p.getByRole('slider', { name: 'Shift budget' })
          for (let i = 0; i < 4; i++) await budget.press('ArrowLeft')
          await text('Start inspection').waitFor()
          await button('Reports 8').click()
          await scroll('.mapbox')
        },
      )
      await wait(
        35,
        'Complaint first spends this same hour on known concerns. Both routes include time to return.',
        async () => {
          await p.getByLabel('Policy').selectOption('0')
          await p.locator('.tabs button').first().click()
          await text('Start inspection').waitFor()
          await shot('03-complaints')
        },
      )
      await wait(
        45,
        'Now reserve 20% of the remaining shift for exploration. Travel and visit times count against the budget.',
        async () => {
          await p.getByLabel('Policy').selectOption('6')
          await text('Start inspection').waitFor()
          await scroll('.compare')
          await shot('04-comparison')
        },
      )
      await wait(
        54,
        'A feasible insertion can exceed the target. The comparison names which visits give up their places.',
        async () => {
          await p.locator('.compare details').evaluate((d) => (d.open = true))
          await scroll('.compare')
        },
      )
      await wait(
        64,
        'A repair was claimed at Station Road. The crew needs a fresh, independent look at that checkpoint.',
        async () => {
          await text('Start inspection').click()
          await p.getByRole('heading', { name: /Inspect Station/ }).waitFor()
          await p.evaluate(async () => {
            await navigator.serviceWorker.ready
          })
          await p.waitForFunction(() => !!navigator.serviceWorker.controller)
        },
      )
      await wait(
        74,
        'The browser is now offline. Record the visible area and what was actually observed.',
        async () => {
          await context.setOffline(true)
          await p
            .locator('textarea')
            .pressSequentially('Pothole remains visible at the crossing.', {
              delay: 55,
            })
          await p
            .getByRole('combobox', { name: 'Category' })
            .selectOption('D40')
          await p
            .getByRole('combobox', { name: 'Observation', exact: true })
            .selectOption('observed_defect')
          await p.getByText(/I independently inspected/).click()
          await p.evaluate(() => window.scrollTo(0, 0))
          await shot('05-offline')
        },
      )
      await wait(
        83,
        'The observation is saved to this browser. No cloud receipt is claimed.',
        async () => {
          await p.getByText(/I checked the details/).click()
          await text('Save observation').click()
          await text('Saved on this device').waitFor()
        },
      )
      const connected =
        !(await body()).includes('no cloud sync') &&
        (await button('Sync now').isVisible())
      await wait(
        92,
        'Reloading offline restores the record from IndexedDB, including its scope and device time.',
        async () => {
          if (!connected) {
            await text('Review record').click()
            await p.locator('article').first().waitFor()
            await p.reload()
            await text('Pothole remains visible at the crossing.').waitFor()
            await shot('06-restored')
          } else await p.reload()
        },
      )
      const outcome = p.url()
      await wait(
        101,
        connected
          ? 'Reconnect and request a server receipt in the private test workspace.'
          : 'Connectivity is back. This local rehearsal shows how a stale closure is blocked.',
        async () => {
          await context.setOffline(false)
          if (connected) {
            await button('Sync now').click()
            await text('Server records refreshed').waitFor()
          } else {
            await button('Simulate stale update').click()
            await button('Keep latest revision').waitFor()
            await scroll('.warn')
          }
        },
      )
      await wait(
        111,
        'Keep the latest observation. A human reviewer gives a reason before requesting follow-up.',
        async () => {
          if (!connected) await button('Keep latest revision').click()
          await p
            .locator('textarea')
            .pressSequentially(
              'Request a follow-up visit. The reported defect is still visible.',
              { delay: 40 },
            )
          p.once('dialog', (d) => d.accept())
          await button('Request action').click()
          await button('Record repair claim').waitFor()
        },
      )
      await wait(
        121,
        trained
          ? 'The browser checks the trained model. It missed every D10 test crack. Manual review is essential.'
          : 'Manual mode is active. There is no trained detector installed and no invented prediction.',
        async () => {
          await p.goto(trained ? '/evidence' : '/model-center')
          if (trained) {
            await button('Load & verify metrics').click()
            await p.getByText(/Measured on public held-out/).waitFor()
            await scroll('#detector')
            await p.evaluate(() => document.fonts.ready)
            await shot('11-detector')
          } else await p.getByText(/Model not installed/).waitFor()
        },
      )
      await wait(
        132,
        'Measured in simulation. The default reserve found fewer defects per shift than complaint first.',
        async () => {
          await p.goto('/evidence')
          await text('Reserve 10%').waitFor()
          await shot('07-evidence')
        },
      )
      await wait(
        142,
        'Recent coverage rose. The supervisor can inspect the tradeoff across budgets and scenario families.',
        async () => {
          await p.getByLabel('Outcome').selectOption('coverage')
          await p.waitForTimeout(400)
          await shot('08-coverage-chart')
        },
      )
      await wait(
        152,
        'The outcome is an action request with a reason and history. It cannot certify a repair or physical safety.',
        async () => {
          await p.goto(outcome)
          await button('Record repair claim').waitFor()
          await scroll('article')
          await shot('09-outcome')
        },
      )
      await wait(
        162,
        'GaliSanket by Gaurav Singh, team outlier. We propose a small pilot. github.com/GauravSRC/gali-sanket',
        async () => {
          await p.goto('/')
          await p.locator('footer').waitFor()
          await scroll('footer')
        },
      )
      video = p.video()
    },
    {
      viewport: { width, height },
      recordVideo: { dir: '.cache/video', size: { width, height } },
    },
    outDir,
  )
  const srt = cues
    .map(
      (x, i) =>
        i +
        1 +
        '\n' +
        stamp(x.from) +
        ' --> ' +
        stamp(cues[i + 1]?.from || 163) +
        '\n' +
        x.caption +
        '\n',
    )
    .join('\n')
  writeFileSync(dir + '/demo.srt', srt)
  writeFileSync(
    root + '/docs/DEMO_SCRIPT.md',
    '# Optional narration · silent capture\n\n' +
      cues
        .map((c) => stamp(c.from).slice(3, 8) + ' — ' + c.caption)
        .join('\n\n') +
      '\n',
  )
  const file = await video.path()
  const dest = dir + '/GaliSanket.mp4'
  execFileSync(
    ffmpeg,
    [
      '-loglevel',
      'error',
      '-y',
      '-i',
      file,
      '-vf',
      'pad=1440:1090:0:0:color=0x102f39,subtitles=' +
        dir +
        "/demo.srt:force_style='FontName=Arial,FontSize=8,MarginV=6,Outline=0,Shadow=0,Alignment=2'",
      '-an',
      '-vcodec',
      'libx264',
      '-preset',
      'veryfast',
      '-threads',
      '3',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      dest,
    ],
    { stdio: 'inherit' },
  )
  const seconds = Number(
    execFileSync(
      python,
      [
        '-c',
        'import imageio_ffmpeg as f,sys; print(next(f.read_frames(sys.argv[1]))["duration"])',
        dest,
      ],
      { encoding: 'utf8' },
    ),
  )
  if (seconds < 150 || seconds > 180)
    throw Error('Unexpected demo duration ' + seconds)
  return seconds
}
if (process.argv[1]?.endsWith('capture.mjs'))
  console.log(await capture(existsSync('apps/web/public/models/current.json')))
