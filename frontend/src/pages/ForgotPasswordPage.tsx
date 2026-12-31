import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { requestPasswordReset } from '../api/auth'
import { ApiError } from '../api/client'
import { AuthVideoLayout } from '../components/AuthVideoLayout'
import { ArrowLeftIcon, CheckCircleIcon, MailIcon } from '../components/icons'
import { useAuth } from '../context/useAuth'
import { ROLE_DASHBOARD_PATHS } from '../types/auth'

export function ForgotPasswordPage() {
  const { user } = useAuth()

  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (user) {
    return <Navigate to={ROLE_DASHBOARD_PATHS[user.role]} replace />
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccessMessage(null)

    const trimmedEmail = email.trim()
    if (!trimmedEmail) {
      setError('Please enter your recovery Gmail or account email address.')
      return
    }

    setSubmitting(true)
    try {
      const detail = await requestPasswordReset(trimmedEmail)
      setSuccessMessage(detail)
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setError(
            'Too many password reset attempts. Please wait before requesting another link.',
          )
        } else {
          setError(err.message)
        }
      } else {
        setError('Unable to process password reset request. Please try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthVideoLayout maxWidthClass="max-w-[340px] sm:max-w-[440px]">
      <div className="rounded-2xl border border-white/50 bg-white/92 p-4 shadow-2xl backdrop-blur-md sm:p-6">
        <div className="space-y-2 border-b border-slate-100 pb-5">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-university-50 text-university-600">
            <MailIcon className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-charcoal">
            Forgot Password
          </h1>
          <p className="text-sm text-slate-600">
            Enter your recovery Gmail (or your account email if no separate
            recovery email is set) and we will send you a secure, single-use
            link to reset your password.
          </p>
        </div>

        {successMessage ? (
          <div className="mt-6 space-y-5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <div className="flex items-start gap-3">
                <CheckCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <div className="space-y-1.5">
                  <p className="font-semibold">Check your email</p>
                  <p className="leading-relaxed text-emerald-800">
                    {successMessage}
                  </p>
                  <p className="text-xs text-emerald-700">
                    If you do not see the email within a few minutes, check your
                    spam folder or contact your TPMS administrator.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <Link
                to="/login"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-university-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700"
              >
                <ArrowLeftIcon className="h-4 w-4" />
                Return to Sign In
              </Link>
              <button
                type="button"
                onClick={() => setSuccessMessage(null)}
                className="w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Send to a different email
              </button>
            </div>
          </div>
        ) : (
          <>
            {error && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                {error}
              </div>
            )}

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="mt-6 space-y-4"
            >
              <div>
                <label
                  htmlFor="forgot-email"
                  className="block text-sm font-medium text-charcoal"
                >
                  Recovery Email (Gmail)
                </label>
                <input
                  id="forgot-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="yourname@gmail.com"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none"
                />
                <p className="mt-1 text-xs text-slate-500">
                  We send a one-time reset link to this address (expires in 1 hour). Your login email also works if you haven&apos;t set a separate recovery Gmail.
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full cursor-pointer rounded-lg bg-university-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? 'Sending Reset Link...' : 'Send Reset Link'}
              </button>
            </form>

            <p className="mt-5 text-center text-sm text-slate-600">
              Remembered your password?{' '}
              <Link
                to="/login"
                className="whitespace-nowrap font-semibold text-university-600 hover:underline"
              >
                Return to Sign In
              </Link>
            </p>
          </>
        )}
      </div>
    </AuthVideoLayout>
  )
}
