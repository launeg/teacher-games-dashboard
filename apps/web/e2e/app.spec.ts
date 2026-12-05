import { expect, test } from '@playwright/test'

// These run locally and in CI against the production Docker image. They can also target a
// deployed stage (BASE_URL=...). Data lives in each test's own browser storage today, so
// that's safe; once there's a backend, use dedicated test accounts.

test('teacher creates a class and a student joins, plays, and logs out', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Español con Negrin' })).toBeVisible()

  await page.getByRole('button', { name: /New Class/ }).click()
  await page.getByPlaceholder('e.g. Spanish 101').fill('Period 3')
  await page.getByRole('button', { name: 'Crear / Create' }).click()

  await expect(page.getByRole('heading', { name: 'Period 3' })).toBeVisible()
  await expect(page.getByText('/class/period-3')).toBeVisible()

  await page.getByRole('link', { name: /Open/ }).click()
  await expect(page).toHaveURL(/\/class\/period-3$/)
  await page.getByPlaceholder('e.g. Noah').fill('Ana')
  await page.getByPlaceholder('e.g. K').fill('B')
  await page.getByRole('button', { name: /Entrar/ }).click()

  await expect(page).toHaveURL(/\/class\/period-3\/dashboard$/)
  await expect(page.getByRole('heading', { name: /Hola, Ana B/ })).toBeVisible()

  await page.getByRole('button', { name: 'Logout' }).click()
  await expect(page).toHaveURL(/\/class\/period-3$/)
  await expect(page.getByPlaceholder('e.g. Noah')).toBeVisible()
})

test('a student using a link for a class that does not exist is told so', async ({ page }) => {
  await page.goto('/class/not-a-real-class')
  await page.getByPlaceholder('e.g. Noah').fill('Ana')
  await page.getByPlaceholder('e.g. K').fill('B')

  // The app uses a browser alert(), which blocks the page until it's handled.
  let alertText = ''
  page.once('dialog', dialog => {
    alertText = dialog.message()
    void dialog.dismiss()
  })
  await page.getByRole('button', { name: /Entrar/ }).click()

  await expect.poll(() => alertText).toContain('Class not found')
  await expect(page).toHaveURL(/\/class\/not-a-real-class$/)
})

test('deep links and reloads work (server falls back to the app)', async ({ page }) => {
  const response = await page.goto('/teacher/games')
  expect(response?.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1, name: 'Gemini Game Studio' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Gemini Game Studio' })).toBeVisible()
})

test('unknown pages show the not-found page with a way home', async ({ page }) => {
  await page.goto('/this/page/does/not/exist')
  await expect(page.getByRole('heading', { name: /Page Not Found/ })).toBeVisible()

  await page.getByRole('link', { name: /Go Home/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Español con Negrin' })).toBeVisible()
})
