import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AppProvider } from './AppContext'
import { useApp } from './useApp'

const setup = () => renderHook(() => useApp(), { wrapper: AppProvider })

describe('AppProvider', () => {
  it('starts with no classes and two sample games', () => {
    const { result } = setup()
    expect(result.current.classes).toEqual([])
    expect(result.current.games).toHaveLength(2)
  })

  it('adds a class with a trimmed name and a URL slug, and saves it', () => {
    const { result } = setup()
    act(() => result.current.addClass('  Spanish 2 Period 3 '))

    const [cls] = result.current.classes
    expect(cls).toMatchObject({ name: 'Spanish 2 Period 3', slug: 'spanish-2-period-3', games: [] })
    expect(JSON.parse(localStorage.getItem('classes') ?? '[]')).toHaveLength(1)
  })

  it('assigns a game to a class once, ignoring duplicates and unknown games', () => {
    const { result } = setup()
    act(() => result.current.addClass('Period 1'))
    const classId = result.current.classes[0]!.id
    const gameId = result.current.games[0]!.id

    act(() => result.current.assignGameToClass(gameId, classId))
    act(() => result.current.assignGameToClass(gameId, classId))
    act(() => result.current.assignGameToClass(999, classId))

    expect(result.current.classes[0]!.games.map(g => g.id)).toEqual([gameId])
  })

  it('logs a student in only when the class slug exists', () => {
    const { result } = setup()
    act(() => result.current.addClass('Period 1'))

    let ok = true
    act(() => { ok = result.current.loginStudent('Ana', 'no-such-class') })
    expect(ok).toBe(false)
    expect(result.current.currentUser).toBeNull()

    act(() => { ok = result.current.loginStudent('Ana', 'period-1') })
    expect(ok).toBe(true)
    expect(result.current.currentUser).toMatchObject({ name: 'Ana', role: 'student', className: 'Period 1' })

    act(() => result.current.logout())
    expect(result.current.currentUser).toBeNull()
    expect(localStorage.getItem('currentUser')).toBeNull()
  })

  it('throws a clear error when used outside the provider', () => {
    expect(() => renderHook(() => useApp())).toThrow('useApp must be used inside <AppProvider>')
  })
})
