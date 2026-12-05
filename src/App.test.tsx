import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App'
import { AppProvider } from './context/AppContext'

const renderApp = () => render(<AppProvider><App /></AppProvider>)

describe('App', () => {
  it('shows the teacher dashboard with an empty state', () => {
    renderApp()
    expect(screen.getByRole('heading', { level: 1, name: 'Español con Negrin' })).toBeInTheDocument()
    expect(screen.getByText('No classes yet / No hay clases')).toBeInTheDocument()
  })

  it('creates a class from the dashboard', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.click(screen.getByRole('button', { name: /New Class/ }))
    await user.type(screen.getByPlaceholderText('e.g. Spanish 101'), 'Period 3')
    await user.click(screen.getByRole('button', { name: 'Crear / Create' }))

    expect(await screen.findByText('Period 3')).toBeInTheDocument()
  })
})
