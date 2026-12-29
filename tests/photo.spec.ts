import { test, expect } from '@playwright/test'
test('EXIF orientation, quality override, private derivative and local retrieval', async ({
  page,
}) => {
  await page.goto('/report')
  const jpeg = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 96
    c.height = 48
    const g = c.getContext('2d')!
    g.fillStyle = '#929292'
    g.fillRect(0, 0, 96, 48)
    const rgb = Array.from(atob(c.toDataURL('image/jpeg').split(',')[1]), (s) =>
      s.charCodeAt(0),
    )
    // Synthetic EXIF IFD with Orientation = 6 (90 degrees clockwise).
    return [
      255,
      216,
      255,
      225,
      0,
      34,
      69,
      120,
      105,
      102,
      0,
      0,
      77,
      77,
      0,
      42,
      0,
      0,
      0,
      8,
      0,
      1,
      1,
      18,
      0,
      3,
      0,
      0,
      0,
      1,
      0,
      6,
      0,
      0,
      0,
      0,
      0,
      0,
      ...rgb.slice(2),
    ]
  })
  await page
    .getByLabel('Photo', { exact: true })
    .setInputFiles({
      name: 'synthetic.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from(jpeg),
    })
  const canvas = page.locator('canvas').first()
  await expect(canvas).toHaveAttribute('width', '48')
  await expect(canvas).toHaveAttribute('height', '96')
  await expect(page.getByText('Confirm redactions & attach')).toBeDisabled()
  await page
    .getByLabel('Quality override reason')
    .fill('Synthetic orientation test')
  await page.getByText('Confirm redactions & attach').click()
  await page.getByText('Road area visible').click()
  await page.locator('textarea').fill('Synthetic manual view')
  await page.getByText(/I checked the details/).click()
  await page.getByText('Save report', { exact: true }).click()
  await page.getByText('Review record').click()
  const photo = page.getByAltText(/Edited evidence/)
  await expect(photo).toBeVisible()
  expect(
    await photo.evaluate(async (el) => {
      const b = await (await fetch((el as HTMLImageElement).src)).arrayBuffer()
      return new TextDecoder().decode(b).includes('Exif')
    }),
  ).toBe(false)
})
