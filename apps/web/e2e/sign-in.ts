import { expect, type Page } from '@playwright/test'

/**
 * Sign-in needs the API and the mock Google from compose.yaml: CI, or locally
 * `npm run stack` then BASE_URL=http://localhost:18080. Tests that sign in are skipped
 * elsewhere: the web-only preview has no API, and deployed stages use the real Google.
 */
export const canSignIn = process.env.BASE_URL?.startsWith('http://localhost') ?? false

/** The email invited by CI (and by `npm run invite -w @tgd/api -- add teacher@example.test`). */
export const INVITED_TEACHER = 'teacher@example.test'

/** Signs in through the real flow: our /signin page -> mock Google's login form -> back. */
export async function signInAsTeacher(page: Page, email = INVITED_TEACHER, startAt = '/') {
  await page.goto(startAt)
  await expect(page.getByRole('heading', { name: 'Teacher sign-in' })).toBeVisible()
  await page.getByRole('link', { name: 'Sign in with Google' }).click()
  // The mock provider's login form (stands in for Google's).
  await page.locator('input[name="username"]').fill(email)
  await page.getByRole('button', { name: 'Sign-in' }).click()
}
