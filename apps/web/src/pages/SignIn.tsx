import { useSearchParams } from 'react-router-dom'
import { SIGN_IN_ERRORS, signInHref } from '../lib/auth'

/** Teacher sign-in. A plain page for now; Laura will restyle it. */
function SignIn() {
  const [params] = useSearchParams()
  const error = params.get('error')
  const returnTo = params.get('returnTo') ?? '/'

  return (
    <div className="min-h-screen bg-brand-cream flex items-center justify-center p-4">
      <div className="bg-white p-8 rounded-3xl shadow-xl w-full max-w-md text-center">
        <h1 className="text-3xl font-extrabold text-brand-blue mb-2">Teacher sign-in</h1>
        <p className="text-slate-500 mb-8">Inicia sesión / Sign in to manage your classes.</p>
        {error && (
          <p role="alert" className="mb-6 rounded-xl bg-amber-50 p-4 text-amber-900">
            {SIGN_IN_ERRORS[error] ?? SIGN_IN_ERRORS.failed}
          </p>
        )}
        {/* A real link, not fetch: the browser must navigate to Google and back. */}
        <a className="btn-primary inline-block" href={signInHref(returnTo)}>
          Sign in with Google
        </a>
        <p className="mt-6 text-xs text-slate-400">Students don't sign in here; use your class link.</p>
      </div>
    </div>
  )
}

export default SignIn
