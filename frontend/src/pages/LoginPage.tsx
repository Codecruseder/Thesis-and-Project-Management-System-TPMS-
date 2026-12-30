import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
import { AuthVideoLayout } from '../components/AuthVideoLayout'
import { EyeIcon, EyeOffIcon, GraduationCapIcon } from '../components/icons'
import { useAuth } from '../context/useAuth'
import { ROLE_DASHBOARD_PATHS } from '../types/auth'

export function LoginPage() {
  const { user, login } = useAuth()
  const navigate = useNavigate()

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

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
    try {
      const signedInUser = await login({
        identifier: identifier.trim(),
        password,
      })
      navigate(ROLE_DASHBOARD_PATHS[signedInUser.role], { replace: true })
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError('Unable to sign in. Please verify the API server is running.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthVideoLayout maxWidthClass="max-w-md">
      <div className="rounded-2xl border border-white/50 bg-white/90 p-6 shadow-2xl backdrop-blur-md sm:p-8">
        <div className="space-y-2 border-b border-slate-200/70 pb-5">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-university-50 text-university-600">
            <GraduationCapIcon className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-charcoal">
            Sign in to TPMS
          </h1>
          <p className="text-sm text-slate-600">
            Access your role-specific Thesis and Project Management System
            workspace.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="login-identifier"
              className="block text-sm font-medium text-charcoal"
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
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white/95 px-3.5 py-2.5 text-sm text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none"
            />
            <p className="mt-1 text-xs text-slate-500">
              Students can sign in with either their email (Gmail) or Student ID.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-charcoal"
              >
                Password
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-semibold text-university-600 hover:underline"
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
                className="w-full rounded-lg border border-slate-300 bg-white/95 py-2.5 pr-11 pl-3.5 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-500 transition hover:bg-slate-100 hover:text-charcoal"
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
            className="w-full cursor-pointer rounded-lg bg-university-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-600">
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
