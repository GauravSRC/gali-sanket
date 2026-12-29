import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
export async function browse(action, options = {}, outDir) {
  const server = await preview({
    ...(outDir ? { build: { outDir: resolve(outDir) } } : {}),
    preview: { host: '127.0.0.1', port: 4328, strictPort: true },
  })
  let browser
  try {
    browser = await chromium.launch()
    const context = await browser.newContext({
      baseURL: 'http://127.0.0.1:4328',
      viewport: { width: 1440, height: 960 },
      reducedMotion: 'reduce',
      ...options,
    })
    const page = await context.newPage()
    page.on('pageerror', (e) => console.error(e.message))
    try {
      return await action(page, context)
    } finally {
      await context.close()
    }
  } finally {
    await browser?.close()
    await server.close()
  }
}
export async function canary(zip, page) {
  await page.goto('/model-center')
  await page.getByLabel('Training bundle').setInputFiles(resolve(zip))
  await page.getByRole('button', { name: 'Validate bundle' }).click()
  await page.waitForFunction(
    () =>
      document.querySelector('#validation') ||
      /Error|failed|unavailable/i.test(
        document.querySelector('main [role=status]')?.textContent,
      ),
    null,
    { timeout: 100000 },
  )
  if (!(await page.locator('#validation').count()))
    throw Error(await page.locator('main [role=status]').innerText())
  const r = JSON.parse(await page.locator('#validation').innerText())
  if (!r.receipt.passed) throw Error('Parity failed')
  return r
}
if (process.argv[1]?.endsWith('browser.mjs')) {
  mkdirSync('.cache', { recursive: true })
  await browse(async (page) => {
    for (const path of [
      '',
      'demo',
      'plan',
      'report',
      'inspect/4b14f6da-c56d-4cf1-8de3-000000000201',
    ]) {
      await page.goto('/' + path)
      await page.waitForTimeout(1000)
      await page.screenshot({
        path: '.cache/' + (path.split('/')[0] || 'home') + '.png',
      })
    }
    const r = await canary(
      process.argv[2] || '.cache/dev/gali-model-bundle.zip',
      page,
    )
    console.log(r.receipt)
  })
}
