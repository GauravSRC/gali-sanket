import { test, expect, type Page } from '@playwright/test'
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
const dir = 'apps/web/public/models/'
const published = existsSync(dir + 'current.json')
  ? JSON.parse(readFileSync(dir + 'current.json', 'utf8')).active
  : null
const file =
  process.env.GALI_TEST_BUNDLE || (published ? dir + published + '.zip' : '')
const bytes = file ? readFileSync(file) : Buffer.alloc(0)
const id = createHash('sha256').update(bytes).digest('hex')
const pointer = { active: id, runtime: '1.23.2/v1' }
test.use({ serviceWorkers: 'block' })
test('reject malformed archives and show a download error separately', async ({
  page,
}) => {
  await page.route('**/models/current.json', (route) =>
    route.fulfill({ status: 503 }),
  )
  await page.goto('/model-center')
  const status = page.locator('main [role=status]')
  await expect(status).toContainText('Model download failed')
  await page.getByLabel('Training bundle').setInputFiles({
    name: 'invalid.zip',
    mimeType: 'application/zip',
    buffer: Buffer.alloc(1200),
  })
  await page.getByText('Validate bundle', { exact: true }).click()
  await expect(status).toContainText('Invalid model bundle')
  await expect(page.locator('#validation')).toHaveCount(0)
})
async function serve(page: Page) {
  await page.route('**/models/current.json', (r) =>
    r.fulfill({ json: pointer }),
  )
  await page.route('**/models/' + id + '.zip', (r) =>
    r.fulfill({
      body: bytes,
      contentType: 'application/zip',
      headers: { 'content-length': String(bytes.length) },
    }),
  )
}
test.describe('trained release', () => {
  test.skip(!file, 'Provide GALI_TEST_BUNDLE before first static release')
  test('validate trained ZIP, reject damage, recheck cached and changed versions', async ({
    page,
  }) => {
    test.setTimeout(110000)
    await serve(page)
    await page.goto('/model-center')
    const validate = page.getByText('Validate bundle', { exact: true })
    await page.getByLabel('Training bundle').setInputFiles(file)
    await validate.click()
    await expect(page.locator('#validation')).toContainText(id, {
      timeout: 45000,
    })
    const corrupted = Buffer.from(bytes)
    corrupted[corrupted.length >> 1] ^= 1
    await page.getByLabel('Training bundle').setInputFiles({
      name: 'damaged.zip',
      mimeType: 'application/zip',
      buffer: corrupted,
    })
    await validate.click()
    await expect(page.locator('main [role=status]')).toContainText(
      'CRC mismatch',
    )
    await expect(page.locator('#validation')).toHaveCount(0)
    await page.goto('/evidence')
    const load = page.getByText('Load & verify metrics')
    await page.evaluate(async () => {
      const cache = await caches.open('gali-models')
      await cache.put('/models/old.zip', new Response('old'))
    })
    await load.click()
    await expect(page.locator('.model-grid')).toContainText('15.25%', {
      timeout: 40000,
    })
    expect(
      await page.evaluate(async () =>
        (await (await caches.open('gali-models')).keys()).map(
          (r) => new URL(r.url).pathname,
        ),
      ),
    ).toEqual([])
    await page.route('**/models/*.zip', (r) => r.abort())
    await page.reload()
    await load.click()
    await expect(page.locator('.model-grid')).toContainText('113 / 368', {
      timeout: 40000,
    })
    await page.route('**/models/current.json', (r) =>
      r.fulfill({ json: { ...pointer, active: 'f'.repeat(64) } }),
    )
    await load.click()
    await expect(page.locator('#detector [role=status]')).toContainText(
      'Model validation failed',
      { timeout: 40000 },
    )
    await expect(page.locator('.model-grid')).toHaveCount(0)
    await load.click()
    await expect(page.locator('#detector [role=status]')).toContainText(
      'Model download failed',
    )
  })
  test('local inference with no Cache Storage, thresholds, overlay, cancellation and manual fallback', async ({
    page,
  }) => {
    test.setTimeout(100000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() =>
      Object.defineProperty(window, 'caches', {
        get() {
          throw Error('Storage blocked')
        },
      }),
    )
    await serve(page)
    await page.goto('/report')
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas')
      c.width = 480
      c.height = 360
      const g = c.getContext('2d')!
      g.fillStyle = '#868686'
      g.fillRect(0, 0, 480, 360)
      g.fillStyle = '#353330'
      g.beginPath()
      g.ellipse(200, 200, 85, 38, 0, 0, Math.PI * 2)
      g.fill()
      return c.toDataURL().split(',')[1]
    })
    await page.getByLabel('Photo', { exact: true }).setInputFiles({
      name: 'illustration.png',
      mimeType: 'image/png',
      buffer: Buffer.from(png, 'base64'),
    })
    await page
      .getByLabel('Quality override reason')
      .fill('Synthetic workflow example')
    await page.getByText('Confirm redactions & attach').click()
    const run = page.getByText('Run local detector')
    await run.click()
    await page.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(page.getByText('Cancelled', { exact: true })).toBeVisible()
    await run.click()
    const slider = page.getByLabel(/Display threshold/)
    await expect(slider).toBeVisible({ timeout: 40000 })
    await slider.press('End')
    await expect(
      page.getByText(/No detections at this threshold/),
    ).toBeVisible()
    await slider.press('Home')
    await expect(page.getByText(/candidate suggestions shown/)).toBeVisible()
    await expect
      .poll(() =>
        page
          .locator('canvas[aria-label]')
          .evaluate((canvas: HTMLCanvasElement) => {
            const a = canvas.getContext('2d')!.getImageData(0, 0, 480, 360).data
            return a.some(
              (x, i) => i % 4 === 0 && x === 255 && a[i + 1] === 178,
            )
          }),
      )
      .toBe(true)
    await page.getByText('Use class defaults').click()
    await page.getByText('Road area visible').click()
    await page.locator('textarea').fill('Synthetic manual view')
    await page.evaluate(() => {
      window.createImageBitmap = async () => {
        throw Error('Synthetic decode error')
      }
    })
    await run.click()
    await expect(page.getByText(/Inference failed/)).toBeVisible()
    await expect(page.getByText(/No detections at this threshold/)).toHaveCount(
      0,
    )
    await expect(page.locator('textarea')).toHaveValue('Synthetic manual view')
    await page.getByText(/I checked the details/).click()
    await page.getByText('Save report', { exact: true }).click()
    await expect(page.getByText('Saved on this device')).toBeVisible()
    expect(errors).toEqual([])
  })
  test('report unavailable worker and inference failures without a false empty result', async ({
    page,
  }) => {
    await serve(page)
    await page.addInitScript(() => {
      const NativeWorker = window.Worker
      window.Worker = class extends NativeWorker {
        constructor(url: string | URL, options?: WorkerOptions) {
          if (String(url).includes('cv.worker'))
            throw Error('Worker unavailable')
          super(url, options)
        }
      }
    })
    await page.goto('/evidence')
    await page.getByText('Load & verify metrics').click()
    await expect(page.locator('#detector [role=status]')).toContainText(
      'Browser runtime unsupported',
    )
    await expect(page.locator('.model-grid')).toHaveCount(0)
  })
})
