import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ApiError, prefetchCsrfToken } from '../api/client'
import { AuthVideoLayout } from '../components/AuthVideoLayout'
import { EyeIcon, EyeOffIcon, GraduationCapIcon } from '../components/icons'
import { useAuth } from '../context/useAuth'
import { ROLE_DASHBOARD_PATHS } from '../types/auth'

export function LoginPage() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const notice = (location.state as { notice?: string } | null)?.notice ?? null

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    prefetchCsrfToken()
  }, [])

  if (user) {
    return <Navigate to={ROLE_DASHBOARD_PATHS[user.role]} replace />
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!identifier.trim() || !password) {
      setError('Please enter both your email or Student ID and password.')
      return
    }

    setSubmitting(true)
    setUnverifiedEmail(null)
    try {
      const signedInUser = await login({
        identifier: identifier.trim(),
        password,
      })
      navigate(ROLE_DASHBOARD_PATHS[signedInUser.role], { replace: true })
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
        if (err.code === 'EMAIL_NOT_VERIFIED' && err.email) {
          setUnverifiedEmail(err.email)
        }
      } else {
        setError('Unable to sign in. Please verify the API server is running.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthVideoLayout maxWidthClass="max-w-[325px] sm:max-w-[360px]">
      <div className="rounded-2xl border border-white/50 bg-white/90 p-3.5 shadow-2xl backdrop-blur-md sm:p-5">
        <div className="space-y-1 border-b border-slate-200/70 pb-2.5 sm:pb-3.5">
          <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-university-50 text-university-600 sm:h-9 sm:w-9">
            <GraduationCapIcon className="h-4 w-4" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-charcoal">
            Sign in to TPMS
          </h1>
          <p className="text-xs text-slate-600 sm:text-[13px]">
            Access your role-specific Thesis and Project Management System
            workspace.
          </p>
        </div>

        {notice && !error && (
          <div
            role="status"
            className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-900 sm:text-[13px]"
          >
            {notice}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800 sm:text-[13px]"
          >
            <p>{error}</p>
            {unverifiedEmail && (
              <Link
                to={`/verify-email?email=${encodeURIComponent(unverifiedEmail)}`}
                className="mt-1.5 inline-block font-semibold text-university-700 underline"
              >
                Verify email / resend code &rarr;
              </Link>
            )}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-3 space-y-2.5 sm:mt-4 sm:space-y-3">
          <div>
            <label
              htmlFor="login-identifier"
              className="block text-xs font-medium text-charcoal sm:text-[13px]"
            >
              Email or Student ID
            </label>
            <input
              id="login-identifier"
              name="identifier"
              type="text"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="you@gmail.com or CSE-2026-001"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white/95 px-3 py-1.5 text-xs text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none sm:py-2 sm:text-[13px]"
            />
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
              Students can sign in with email (Gmail) or Student ID.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-charcoal sm:text-[13px]"
              >
                Password
              </label>
              <Link
                to="/forgot-password"
                className="text-[11px] font-semibold text-university-600 hover:underline sm:text-xs"
              >
                Forgot Password?
              </Link>
            </div>
            <div className="relative mt-1">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white/95 py-1.5 pr-10 pl-3 text-xs text-charcoal focus:border-university-600 focus:outline-none sm:py-2 sm:text-[13px]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-500 transition hover:bg-slate-100 hover:text-charcoal"
              >
                {showPassword ? (
                  <EyeOffIcon className="h-4 w-4" />
                ) : (
                  <EyeIcon className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full cursor-pointer rounded-lg bg-university-600 px-4 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60 sm:py-2 sm:text-[13px]"
          >
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <p className="mt-2.5 text-center text-xs text-slate-600 sm:mt-3.5">
          Are you a student?{' '}
          <Link
            to="/register"
            className="font-semibold text-university-600 hover:underline"
          >
            Create a student account
          </Link>
        </p>
      </div>
    </AuthVideoLayout>
  )
}
