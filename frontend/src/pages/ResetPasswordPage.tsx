import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { completePasswordReset, confirmPasswordResetToken } from '../api/auth'
import { ApiError } from '../api/client'
import {
  CheckCircleIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
} from '../components/icons'

export function ResetPasswordPage() {
  const { uid = '', token = '' } = useParams<{ uid: string; token: string }>()
  const missingParams = !uid.trim() || !token.trim()

  const [validating, setValidating] = useState(!missingParams)
  const [tokenValid, setTokenValid] = useState(false)
  const [tokenError, setTokenError] = useState<string | null>(
    missingParams ? 'This password reset link is invalid or incomplete.' : null,
  )

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  useEffect(() => {
    if (missingParams) return
    const controller = new AbortController()

    confirmPasswordResetToken(uid, token, controller.signal)
      .then((isValid) => {
        setTokenValid(isValid)
        if (!isValid) {
          setTokenError('This password reset link is invalid or has expired.')
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return
        }
        setTokenValid(false)
        if (err instanceof ApiError && err.status === 429) {
          setTokenError(
            'Too many reset verification attempts. Please wait a bit before trying again.',
          )
        } else if (err instanceof ApiError) {
          setTokenError(err.message)
        } else {
          setTokenError('Unable to verify password reset link. Please try again.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setValidating(false)
        }
      })

    return () => controller.abort()
  }, [missingParams, uid, token])

  const meetsMinLength = newPassword.length >= 6
  const passwordsMatch =
    newPassword.length > 0 && newPassword === confirmPassword

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors({})

    if (!meetsMinLength) {
      setFieldErrors({
        new_password: ['Password must be at least 6 characters long.'],
      })
      setError('Please enter a stronger password that meets the requirements.')
      return
    }

    if (!passwordsMatch) {
      setFieldErrors({
        confirm_password: ['Passwords do not match.'],
      })
      setError('Passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      const detail = await completePasswordReset({
        uid,
        token,
        new_password: newPassword,
        confirm_password: confirmPassword,
      })
      setSuccessMessage(detail)
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setError(
            'Too many password reset attempts. Please wait before trying again.',
          )
        } else {
          setError(err.message)
          setFieldErrors(err.fieldErrors)
        }
      } else {
        setError('Unable to reset password. Please try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const renderFieldError = (name: string) =>
    fieldErrors[name]?.map((msg) => (
      <p key={msg} className="mt-1 text-xs text-rose-600">
        {msg}
      </p>
    ))

  return (
    <main className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs sm:p-8">
        <div className="space-y-2 border-b border-slate-100 pb-5">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-university-50 text-university-600">
            <LockIcon className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-charcoal">
            Reset Password
          </h1>
          <p className="text-sm text-slate-600">
            Choose a strong new password for your TPMS account.
          </p>
        </div>

        {validating && (
          <div
            aria-label="Verifying reset link"
            className="mt-6 animate-pulse space-y-3"
          >
            <div className="h-4 w-2/3 rounded bg-slate-200" />
            <div className="h-10 w-full rounded-lg bg-slate-100" />
            <div className="h-10 w-full rounded-lg bg-slate-100" />
            <p className="pt-1 text-xs text-slate-500">
              Verifying your password reset link...
            </p>
          </div>
        )}

        {!validating && !tokenValid && !successMessage && (
          <div className="mt-6 space-y-5">
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
            >
              <p className="font-semibold">Reset Link Unavailable</p>
              <p className="mt-1">
                {tokenError ||
                  'This password reset link is invalid, expired, or has already been used.'}
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <Link
                to="/forgot-password"
                className="inline-flex w-full items-center justify-center rounded-lg bg-university-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700"
              >
                Request a New Reset Link
              </Link>
              <Link
                to="/login"
                className="inline-flex w-full items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Return to Sign In
              </Link>
            </div>
          </div>
        )}

        {!validating && successMessage && (
          <div className="mt-6 space-y-5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <div className="flex items-start gap-3">
                <CheckCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <div className="space-y-1">
                  <p className="font-semibold">Password Updated</p>
                  <p className="text-emerald-800">{successMessage}</p>
                </div>
              </div>
            </div>

            <Link
              to="/login"
              className="inline-flex w-full items-center justify-center rounded-lg bg-university-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700"
            >
              Sign In with New Password
            </Link>
          </div>
        )}

        {!validating && tokenValid && !successMessage && (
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
                  htmlFor="reset-new-password"
                  className="block text-sm font-medium text-charcoal"
                >
                  New Password
                </label>
                <div className="relative mt-1">
                  <input
                    id="reset-new-password"
                    name="new_password"
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 py-2.5 pr-11 pl-3.5 text-sm text-charcoal focus:border-university-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={
                      showNewPassword ? 'Hide new password' : 'Show new password'
                    }
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-500 transition hover:bg-slate-100 hover:text-charcoal"
                  >
                    {showNewPassword ? (
                      <EyeOffIcon className="h-4 w-4" />
                    ) : (
                      <EyeIcon className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {renderFieldError('new_password')}
              </div>

              <div>
                <label
                  htmlFor="reset-confirm-password"
                  className="block text-sm font-medium text-charcoal"
                >
                  Confirm New Password
                </label>
                <div className="relative mt-1">
                  <input
                    id="reset-confirm-password"
                    name="confirm_password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 py-2.5 pr-11 pl-3.5 text-sm text-charcoal focus:border-university-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={
                      showConfirmPassword
                        ? 'Hide confirm password'
                        : 'Show confirm password'
                    }
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-500 transition hover:bg-slate-100 hover:text-charcoal"
                  >
                    {showConfirmPassword ? (
                      <EyeOffIcon className="h-4 w-4" />
                    ) : (
                      <EyeIcon className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {renderFieldError('confirm_password')}
              </div>

              <div className="rounded-lg border border-slate-200 bg-cool-grey/70 p-3 text-xs">
                <p className="font-semibold text-charcoal">
                  Password validation requirements
                </p>
                <ul className="mt-1.5 space-y-1">
                  <li
                    className={`flex items-center gap-2 ${
                      meetsMinLength ? 'text-emerald-700' : 'text-slate-600'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        meetsMinLength ? 'bg-emerald-600' : 'bg-slate-400'
                      }`}
                    />
                    <span>At least 6 characters long (avoid common passwords)</span>
                  </li>
                  <li
                    className={`flex items-center gap-2 ${
                      passwordsMatch ? 'text-emerald-700' : 'text-slate-600'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        passwordsMatch ? 'bg-emerald-600' : 'bg-slate-400'
                      }`}
                    />
                    <span>New password and confirmation match</span>
                  </li>
                </ul>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full cursor-pointer rounded-lg bg-university-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? 'Resetting Password...' : 'Reset Password'}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  )
}
