import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { fetchMe, type Teacher } from '../lib/auth'
import { TeacherContext } from './TeacherContext'

type State = { status: 'loading' } | { status: 'signed-in'; teacher: Teacher } | { status: 'signed-out' } | { status: 'error' }

/** Shows its children only to a signed-in teacher; otherwise sends them to /signin and back. */
export function RequireTeacher({ children }: { children: ReactNode }) {
  const location = useLocation()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    fetchMe()
      .then((teacher) => !cancelled && setState(teacher ? { status: 'signed-in', teacher } : { status: 'signed-out' }))
      .catch(() => !cancelled && setState({ status: 'error' }))
    return () => {
      cancelled = true
    }
  }, [attempt])

  if (state.status === 'loading') {
    return <div className="min-h-screen bg-brand-cream" aria-busy="true" />
  }
  if (state.status === 'signed-out') {
    const returnTo = location.pathname + location.search
    return <Navigate to={`/signin?returnTo=${encodeURIComponent(returnTo)}`} replace />
  }
  if (state.status === 'error') {
    return (
      <div className="min-h-screen bg-brand-cream flex flex-col items-center justify-center gap-4 p-4" role="alert">
        <p className="text-slate-600">Can't reach the server right now.</p>
        <button
          className="btn-primary"
          onClick={() => {
            setState({ status: 'loading' })
            setAttempt((n) => n + 1)
          }}
        >
          Try again
        </button>
      </div>
    )
  }
  return <TeacherContext.Provider value={state.teacher}>{children}</TeacherContext.Provider>
}
