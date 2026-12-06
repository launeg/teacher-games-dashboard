import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { signOut } from '../lib/auth'
import { useTeacher } from './TeacherContext'

/** "Signed in as … · Sign out". Place it in a teacher page's header. */
export function SignOutButton() {
  const teacher = useTeacher()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)

  return (
    <div className="flex items-center gap-3 text-sm text-slate-500">
      <span>{teacher.displayName ?? teacher.email}</span>
      <button
        className="underline hover:text-brand-blue disabled:opacity-50"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await signOut()
          } finally {
            navigate('/signin', { replace: true })
          }
        }}
      >
        Sign out / Cerrar sesión
      </button>
    </div>
  )
}
