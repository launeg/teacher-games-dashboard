import { expect, test } from '@playwright/test'

// The website's own origin serves the API (nginx forwards /api/* to the API service).
// Needs the full stack: the web image with API_ORIGIN pointing at a running API
// (CI's e2e job, or BASE_URL=<deployed stage>). Plain `npm run e2e` runs `vite preview`
// with no API, so it skips these.
test.skip(!process.env.BASE_URL, 'needs the web and API containers running together')

test('the API answers on the website origin', async ({ request }) => {
  const res = await request.get('/api/health')
  expect(res.status()).toBe(200)
  expect(await res.json()).toMatchObject({ status: 'ok' })
})

test('unknown API paths get an API error, not the web page', async ({ request }) => {
  const res = await request.get('/api/does-not-exist')
  expect(res.status()).toBe(404)
  expect(res.headers()['content-type']).toBe('application/problem+json')
  expect(await res.json()).toMatchObject({ code: 'not_found' })
})
