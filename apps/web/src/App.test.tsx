import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { AppProvider } from './context/AppContext'

const TEACHER = { id: '0190-teacher', email: 'teacher@school.example', displayName: 'Ms. Teacher' }

/** Fakes the API: /api/me answers as signed in (or not), and records every call. */
function fakeApi({ signedIn = true, meStatus }: { signedIn?: boolean; meStatus?: number } = {}) {
  const calls: { url: string; method: string }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET' })
      if (url === '/api/me') {
        const status = meStatus ?? (signedIn ? 200 : 401)
        return new Response(status === 200 ? JSON.stringify(TEACHER) : '{}', { status })
      }
      if (url === '/api/auth/logout') return new Response(null, { status: 204 })
      return new Response('{}', { status: 404 })
    }),
  )
  return calls
}

const renderApp = (path = '/') => {
  window.history.pushState({}, '', path)
  return render(<AppProvider><App /></AppProvider>)
}

beforeEach(() => fakeApi())
afterEach(() => vi.unstubAllGlobals())

describe('App', () => {
  it('shows the teacher dashboard with an empty state', async () => {
    renderApp()
    expect(await screen.findByRole('heading', { level: 1, name: 'Español con Negrin' })).toBeInTheDocument()
    expect(screen.getByText('No classes yet / No hay clases')).toBeInTheDocument()
  })

  it('creates a class from the dashboard', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.click(await screen.findByRole('button', { name: /New Class/ }))
    await user.type(screen.getByPlaceholderText('e.g. Spanish 101'), 'Period 3')
    await user.click(screen.getByRole('button', { name: 'Crear / Create' }))

    expect(await screen.findByText('Period 3')).toBeInTheDocument()
  })
})

describe('teacher sign-in', () => {
  it('sends a signed-out visitor to /signin, remembering where they were going', async () => {
    fakeApi({ signedIn: false })
    renderApp('/teacher/games')
    expect(await screen.findByRole('heading', { name: 'Teacher sign-in' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/signin')
    expect(screen.getByRole('link', { name: 'Sign in with Google' })).toHaveAttribute(
      'href',
      '/api/auth/google/start?returnTo=%2Fteacher%2Fgames',
    )
  })

  it.each([
    ['not_invited', /isn't invited yet/],
    ['cancelled', /cancelled/],
    ['something-unknown', /Something went wrong/],
  ])('explains why sign-in failed (?error=%s)', async (error, message) => {
    renderApp(`/signin?error=${error}`)
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })

  it('shows who is signed in, and signs out on the server', async () => {
    const calls = fakeApi()
    const user = userEvent.setup()
    renderApp('/')
    expect(await screen.findByText('Ms. Teacher')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Sign out/ }))
    expect(await screen.findByRole('heading', { name: 'Teacher sign-in' })).toBeInTheDocument()
    expect(calls).toContainEqual({ url: '/api/auth/logout', method: 'POST' })
  })

  it("offers a retry when the API can't be reached, instead of sending a signed-in teacher to sign in", async () => {
    fakeApi({ meStatus: 503 })
    const user = userEvent.setup()
    renderApp('/')
    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the server")
    fakeApi()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Español con Negrin' })).toBeInTheDocument()
  })

  it('student pages need no teacher sign-in', async () => {
    const calls = fakeApi({ signedIn: false })
    renderApp('/class/period-3')
    expect(await screen.findByText(/Welcome to/)).toBeInTheDocument()
    expect(calls.some((c) => c.url === '/api/me')).toBe(false)
  })
})
