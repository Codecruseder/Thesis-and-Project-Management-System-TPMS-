import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  resendEmailVerification,
  updatePendingRegistrationEmail,
  verifyEmail,
} from '../api/auth'
import { ApiError, prefetchCsrfToken } from '../api/client'
import { AuthVideoLayout } from '../components/AuthVideoLayout'
import { CheckCircleIcon, MailIcon } from '../components/icons'
import { useAuth } from '../context/useAuth'
import { validateGmailAddress } from '../utils/profile'

interface VerifyLocationState {
  email?: string
  notice?: string
}

export function VerifyEmailPage() {
  const { user, refreshUser } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const state = (location.state as VerifyLocationState | null) ?? null

  const tokenParam = searchParams.get('token')?.trim() ?? ''
  const emailParam = searchParams.get('email')?.trim() ?? ''

  const [email, setEmail] = useState(emailParam || state?.email || '')
  const [code, setCode] = useState('')
  const [statusMessage, setStatusMessage] = useState<string | null>(
    state?.notice ?? null,
  )
  const [error, setError] = useState<string | null>(null)
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null)
  const [verifiedPurpose, setVerifiedPurpose] = useState<'REGISTER' | 'CHANGE_EMAIL' | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [resending, setResending] = useState(false)
  const [autoVerifying, setAutoVerifying] = useState(Boolean(tokenParam))

  const [showFixEmail, setShowFixEmail] = useState(false)
  const [fixPassword, setFixPassword] = useState('')
  const [correctedEmail, setCorrectedEmail] = useState('')
  const [fixingEmail, setFixingEmail] = useState(false)

  const autoTriedRef = useRef(false)

  useEffect(() => {
    prefetchCsrfToken()
  }, [])

  useEffect(() => {
    if (!tokenParam || autoTriedRef.current) return
    autoTriedRef.current = true
    verifyEmail({ token: tokenParam })
      .then(async (res) => {
        setVerifiedEmail(res.email)
        setVerifiedPurpose(res.purpose)
        setStatusMessage(res.detail)
        setError(null)
        if (user) {
          await refreshUser()
        }
      })
      .catch((err: unknown) => {
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to verify this link. Please enter your 6-digit code instead.',
        )
      })
      .finally(() => {
        setAutoVerifying(false)
      })
  }, [refreshUser, tokenParam, user])

  const handleVerifyCode = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setStatusMessage(null)

    const trimmedEmail = email.trim().toLowerCase()
    const trimmedCode = code.trim()
    if (!trimmedEmail || !trimmedCode) {
      setError('Please enter both your email address and the 6-digit verification code.')
      return
    }
    if (!/^\d{6}$/.test(trimmedCode)) {
      setError('Verification code must be exactly 6 digits.')
      return
    }

    setSubmitting(true)
    try {
      const res = await verifyEmail({ email: trimmedEmail, code: trimmedCode })
      setVerifiedEmail(res.email)
      setVerifiedPurpose(res.purpose)
      setStatusMessage(res.detail)
      if (user) {
        await refreshUser()
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to verify code. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleResend = async () => {
    setError(null)
    setStatusMessage(null)
    const trimmedEmail = email.trim().toLowerCase()
    if (!trimmedEmail) {
      setError('Enter your email address above before requesting a new code.')
      return
    }
    setResending(true)
    try {
      const detail = await resendEmailVerification(trimmedEmail)
      setStatusMessage(detail)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to resend verification email right now.',
      )
    } finally {
      setResending(false)
    }
  }

  const handleFixEmail = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setStatusMessage(null)

    if (!email.trim() || !correctedEmail.trim() || !fixPassword) {
      setError('Enter your current mistyped email, corrected Gmail, and password.')
      return
    }
    const gmailErr = validateGmailAddress(correctedEmail, 'Corrected Gmail')
    if (gmailErr) {
      setError(gmailErr)
      return
    }

    setFixingEmail(true)
    try {
      const res = await updatePendingRegistrationEmail({
        current_email: email.trim().toLowerCase(),
        new_email: correctedEmail.trim().toLowerCase(),
        password: fixPassword,
      })
      setEmail(res.email)
      setCorrectedEmail('')
      setFixPassword('')
      setCode('')
      setShowFixEmail(false)
      setStatusMessage(res.detail)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to update your pending email address.',
      )
    } finally {
      setFixingEmail(false)
    }
  }

  return (
    <AuthVideoLayout maxWidthClass="max-w-[340px] sm:max-w-[440px]">
      <div className="rounded-2xl border border-white/50 bg-white/92 p-4 shadow-2xl backdrop-blur-md sm:p-6">
        <div className="space-y-1 border-b border-slate-200/70 pb-3">
          <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-university-50 text-university-600">
            {verifiedEmail ? (
              <CheckCircleIcon className="h-5 w-5 text-emerald-600" />
            ) : (
              <MailIcon className="h-5 w-5" />
            )}
          </div>
          <h1 className="text-xl font-bold tracking-tight text-charcoal">
            {verifiedEmail ? 'Email Verified!' : 'Verify Your Email'}
          </h1>
          <p className="text-xs text-slate-600 sm:text-[13px]">
            {verifiedEmail
              ? statusMessage ?? 'Your email address has been verified.'
              : 'Enter the 6-digit verification code sent to your email, or click the verification link in your inbox.'}
          </p>
        </div>

        {autoVerifying && (
          <div className="mt-4 rounded-lg border border-university-100 bg-university-50 px-3.5 py-3 text-xs font-medium text-university-700">
            Verifying your link...
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
          >
            {error}
          </div>
        )}

        {!verifiedEmail && statusMessage && (
          <div
            role="status"
            className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900"
          >
            {statusMessage}
          </div>
        )}

        {verifiedEmail ? (
          <div className="mt-5 space-y-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 text-center text-xs text-emerald-900">
              Verified address: <strong className="font-mono">{verifiedEmail}</strong>
            </div>
            <button
              type="button"
              onClick={() =>
                navigate(
                  verifiedPurpose === 'CHANGE_EMAIL' && user ? '/profile' : '/login',
                  {
                    replace: true,
                    state: {
                      notice:
                        verifiedPurpose === 'CHANGE_EMAIL'
                          ? undefined
                          : `Email verified (${verifiedEmail}). Sign in to continue.`,
                    },
                  },
                )
              }
              className="w-full cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-university-700"
            >
              {verifiedPurpose === 'CHANGE_EMAIL' && user
                ? 'Back to Profile'
                : 'Continue to Sign In'}
            </button>
          </div>
        ) : (
          <>
            <form onSubmit={(e) => void handleVerifyCode(e)} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="verify-email-input"
                  className="block text-xs font-medium text-slate-700 sm:text-[13px]"
                >
                  Email Address
                </label>
                <input
                  id="verify-email-input"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@university.edu"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-university-600 focus:outline-none sm:text-[13px]"
                />
              </div>

              <div>
                <label
                  htmlFor="verify-code-input"
                  className="block text-xs font-medium text-slate-700 sm:text-[13px]"
                >
                  6-Digit Verification Code
                </label>
                <input
                  id="verify-code-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-center font-mono text-lg font-bold tracking-[0.35em] text-slate-900 focus:border-university-600 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-university-700 disabled:opacity-60"
              >
                {submitting ? 'Verifying...' : 'Verify Email & Activate'}
              </button>
            </form>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                disabled={resending}
                onClick={() => void handleResend()}
                className="cursor-pointer font-semibold text-university-600 hover:underline disabled:opacity-60"
              >
                {resending ? 'Sending...' : 'Resend code'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowFixEmail((prev) => !prev)
                  setError(null)
                }}
                className="cursor-pointer font-semibold text-slate-600 hover:text-charcoal hover:underline"
              >
                {showFixEmail ? 'Hide email fix' : 'Entered wrong email?'}
              </button>
            </div>

            {showFixEmail && (
              <form
                onSubmit={(e) => void handleFixEmail(e)}
                className="mt-3 space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3.5"
              >
                <p className="text-xs font-semibold text-amber-900">
                  Fix mistyped registration email
                </p>
                <input
                  type="email"
                  required
                  value={correctedEmail}
                  onChange={(e) => setCorrectedEmail(e.target.value)}
                  placeholder="correctname@gmail.com"
                  className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-university-600 focus:outline-none"
                />
                <input
                  type="password"
                  required
                  value={fixPassword}
                  onChange={(e) => setFixPassword(e.target.value)}
                  placeholder="Account password to confirm"
                  className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-university-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={fixingEmail}
                  className="w-full cursor-pointer rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
                >
                  {fixingEmail ? 'Updating...' : 'Update Email & Send New Code'}
                </button>
              </form>
            )}

            <p className="mt-3 text-center text-xs text-slate-600">
              Already verified?{' '}
              <Link to="/login" className="font-semibold text-university-600 hover:underline">
                Sign in
              </Link>
            </p>
          </>
        )}
      </div>
    </AuthVideoLayout>
  )
}
