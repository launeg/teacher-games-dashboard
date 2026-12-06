import { expect, test } from '@playwright/test'
import { canSignIn, signInAsTeacher } from './sign-in'

test.describe('teacher sign-in', () => {
  test.skip(!canSignIn, 'needs mock sign-in')

  test('an invited teacher signs in, stays signed in across reloads, and signs out', async ({ page }) => {
    await signInAsTeacher(page)
    await expect(page.getByRole('heading', { level: 1, name: 'Español con Negrin' })).toBeVisible()
    await expect(page.getByText('Test teacher@example.test')).toBeVisible()

    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Español con Negrin' })).toBeVisible()

    await page.getByRole('button', { name: /Sign out/ }).click()
    await expect(page.getByRole('heading', { name: 'Teacher sign-in' })).toBeVisible()
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Teacher sign-in' })).toBeVisible()
  })

  test('an uninvited account is told so, and gets no session', async ({ page }) => {
    await signInAsTeacher(page, 'stranger@example.test')
    await expect(page).toHaveURL(/\/signin\?error=not_invited/)
    await expect(page.getByRole('alert')).toContainText("isn't invited yet")
    const me = await page.request.get('/api/me')
    expect(me.status()).toBe(401)
  })

  test('the session cookie is HttpOnly, so page scripts cannot read it', async ({ page, context }) => {
    await signInAsTeacher(page)
    await expect(page.getByRole('heading', { level: 1, name: 'Español con Negrin' })).toBeVisible()
    const session = (await context.cookies()).find((c) => c.name.endsWith('tgd_session'))
    expect(session?.httpOnly).toBe(true)
    expect(session?.sameSite).toBe('Lax')
    expect(await page.evaluate('document.cookie')).not.toContain('tgd_session')
  })
})
