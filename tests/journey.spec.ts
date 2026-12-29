import { test, expect } from '@playwright/test'
test('judge route, offline reload, review and conflict', async ({
  page,
  context,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/demo')
  await expect(page.getByText('Shift budget')).toBeVisible()
  await page.getByLabel('Policy').selectOption('0')
  await expect(page.getByText('Show GaliSanket')).toBeVisible()
  await page.getByText('Show GaliSanket').click()
  await page.getByText('Start inspection').click()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await page
    .getByRole('combobox', { name: 'Observation', exact: true })
    .selectOption('observed_defect')
  await page.locator('textarea').fill('Crack remains at crossing')
  await page.getByText(/I checked the details/).click()
  await page.getByText('Save observation').press('Enter')
  await page.getByText('Review record').click()
  await expect(page.getByText('Crack remains at crossing')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Crack remains at crossing')).toBeVisible()
  await context.setOffline(false)
  await page.getByText('Simulate stale update').click()
  await expect(page.getByText('Request action')).toBeDisabled()
  await page.getByText('Keep latest revision').click()
  await page.locator('textarea').fill('Follow up with inspector')
  page.on('dialog', (d) => d.accept())
  await page.getByText('Request action').press('Enter')
  await expect(
    page.getByText('Follow up with inspector', { exact: true }),
  ).toBeVisible()
  await expect(page.getByText('Record repair claim')).toBeVisible()
  expect(errors).toEqual([])
})
// A service worker can intercept the request before Playwright's 404 route on WebKit.
test.describe('simulated missing model', () => {
  test.use({ serviceWorkers: 'block' })
  test('typed report, language, keyboard, planner, registry and manual mode', async ({
    page,
  }) => {
    await page.route('**/models/current.json', (route) =>
      route.fulfill({ status: 404, body: '' }),
    )
    for (const route of [
      '/',
      '/demo',
      '/plan',
      '/coverage',
      '/evidence',
      '/model-center',
      '/settings',
      '/workspace',
      '/report',
    ]) {
      await page.goto(route)
      await page.locator('h1').first().waitFor()
      await page.evaluate(() => document.fonts.ready)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        route,
      ).toBe(true)
      if (route === '/plan') {
        const slider = page.getByRole('slider')
        await slider.press('ArrowRight')
        await expect(slider).toBeFocused()
        await slider.press('ArrowLeft')
        await expect(slider).toHaveValue('60')
        await expect(page.getByText('Approve plan')).toBeEnabled()
        await page.getByLabel('Move later').first().press('Enter')
        await expect(page.getByText('Approve plan')).toBeDisabled()
        await page.getByLabel('Move later').first().press('Enter')
        await expect(page.getByText('Approve plan')).toBeEnabled()
        await page.getByText('Approve plan').press('Enter')
        await expect(page.getByText('Plan saved locally')).toBeVisible()
      }
      if (route === '/evidence')
        await expect(page.getByText('Reserve 10%')).toBeVisible()
      if (route === '/model-center')
        await expect(page.getByText(/Model not installed/)).toBeVisible()
    }
    await page.getByText('हिन्दी', { exact: true }).press('Enter')
    await expect(
      page.getByRole('heading', { name: 'सड़क की समस्या दर्ज करें' }),
    ).toBeVisible()
    await page.getByText('EN', { exact: true }).press('Enter')
    await page.locator('textarea').fill('gaddha hai near market')
    await page.getByText('Suggest details').press('Enter')
    await expect(page.getByLabel('Category')).toHaveValue('D40')
    await page.getByRole('checkbox').press('Space')
    await page.getByText('Save report').press('Enter')
    await expect(page.getByText('Saved on this device')).toBeVisible()
  })
})

test('required visits, queue gaps, reserve, endpoint and dark theme', async ({
  page,
}) => {
  await page.goto('/plan')
  await page.getByRole('button', { name: 'Switch theme' }).click()
  await expect(page.locator('body')).toHaveClass(/dark/)
  await page.getByRole('button', { name: /Gaps [0-9]/ }).click()
  const first = page.getByLabel('Required').first()
  await first.check()
  await page.getByLabel('Exploration').selectOption('0.3')
  await page.getByLabel('End point').selectOption('1')
  await page.getByRole('slider', { name: 'Shift budget' }).press('Home')
  await expect(page.getByText('Approve plan')).toBeDisabled()
  await page.getByRole('slider', { name: 'Shift budget' }).press('End')
  await expect(page.getByText('Approve plan')).toBeEnabled()
  await expect(first).toBeChecked()
  await expect(page.getByText(/0.0 return/)).toBeVisible()
  await page.reload()
  await expect(page.locator('body')).toHaveClass(/dark/)
})

test.describe('interrupted first visit', () => {
  test.use({ serviceWorkers: 'block' })
  test('the same route remains available when a planner worker fails or stalls', async ({
    page,
  }) => {
    await page.goto('/plan')
    const gaps = page.getByRole('button', { name: /Gaps [0-9]/ })
    const expected = await gaps.innerText()
    const route = await page
      .getByText(/travel \(/)
      .first()
      .innerText()
    await page.addInitScript(() => {
      const original = window.Worker
      window.Worker = class extends original {
        constructor(url: string | URL, options?: WorkerOptions) {
          if (String(url).includes('plan.worker')) {
            if (location.search.includes('fail'))
              throw new Error('Worker unavailable')
            super(
              URL.createObjectURL(
                new Blob(['self.onmessage = () => {}'], {
                  type: 'text/javascript',
                }),
              ),
            )
          } else super(url, options)
        }
      }
    })
    for (const mode of ['fail', 'stall']) {
      await page.goto('/plan?' + mode)
      await expect(gaps).toHaveText(expected)
      await expect(page.getByText(/travel \(/).first()).toHaveText(route)
      await expect(page.getByText('Approve plan')).toBeEnabled()
    }
  })
  test('reload the same deep link after an interrupted script download', async ({
    page,
  }) => {
    await page.route(
      '**/assets/index-*.js',
      (route) => route.abort('connectionfailed'),
      { times: 1 },
    )
    await page.goto('/plan')
    const retry = page.getByRole('link', { name: 'reload this page' })
    await expect(retry).toBeVisible()
    await retry.press('Enter')
    await expect(page).toHaveURL(/\/plan$/)
    await expect(
      page.getByRole('heading', { name: 'Plan a shift' }),
    ).toBeVisible()
    await expect(retry).toHaveCount(0)
  })
})
