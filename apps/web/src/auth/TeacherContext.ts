import { createContext, useContext } from 'react'
import type { Teacher } from '../lib/auth'

export const TeacherContext = createContext<Teacher | null>(null)

/** The signed-in teacher. Only use inside <RequireTeacher>. */
export function useTeacher(): Teacher {
  const teacher = useContext(TeacherContext)
  if (!teacher) throw new Error('useTeacher() must be used inside <RequireTeacher>')
  return teacher
}
