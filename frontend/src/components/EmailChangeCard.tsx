import { useState, type FormEvent } from 'react'
import {
  cancelEmailChange,
  requestEmailChange,
  resendEmailVerification,
  verifyEmail,
} from '../api/auth'
import { ApiError } from '../api/client'
import { useAuth } from '../context/useAuth'
import { validateGmailAddress } from '../utils/profile'
import { CheckCircleIcon, MailIcon } from './icons'

export function EmailChangeCard() {
  const { user, setUser, refreshUser } = useAuth()

  const [newEmail, setNewEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [pendingEmail, setPendingEmail] = useState<string | null>(
    user?.pending_email_change ?? null,
  )
  const [submitting, setSubmitting] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [resending, setResending] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!user) return null

  const activePending = pendingEmail ?? user.pending_email_change ?? null

  const handleRequestChange = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setNotice(null)

    const trimmedEmail = newEmail.trim().toLowerCase()
    if (!trimmedEmail || !password) {
      setError('Enter both your new Gmail address and your current password.')
      return
    }
    const gmailErr = validateGmailAddress(trimmedEmail, 'New Login Gmail')
    if (gmailErr) {
      setError(gmailErr)
      return
    }

    setSubmitting(true)
    try {
      const res = await requestEmailChange({
        new_email: trimmedEmail,
        password,
      })
      setPendingEmail(res.pending_email_change)
      setUser({ ...user, pending_email_change: res.pending_email_change })
      setPassword('')
      setNewEmail('')
      setCode('')
      setNotice(res.detail)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to start email change right now.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleVerifyPending = async (e: FormEvent) => {
    e.preventDefault()
    if (!activePending) return
    setError(null)
    setNotice(null)

    const trimmedCode = code.trim()
    if (!/^\d{6}$/.test(trimmedCode)) {
      setError('Enter the 6-digit verification code sent to your new email.')
      return
    }

    setVerifying(true)
    try {
      const res = await verifyEmail({
        email: activePending,
        code: trimmedCode,
      })
      setPendingEmail(null)
      setCode('')
      setNotice(res.detail)
      if (res.user) {
        setUser(res.user)
      } else {
        await refreshUser()
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to verify code. Please try again.',
      )
    } finally {
      setVerifying(false)
    }
  }

  const handleResend = async () => {
    if (!activePending) return
    setError(null)
    setNotice(null)
    setResending(true)
    try {
      const detail = await resendEmailVerification(activePending)
      setNotice(detail)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to resend code right now.',
      )
    } finally {
      setResending(false)
    }
  }

  const handleCancel = async () => {
    setError(null)
    setNotice(null)
    setCancelling(true)
    try {
      const res = await cancelEmailChange()
      setPendingEmail(null)
      setCode('')
      setUser({ ...user, pending_email_change: null })
      setNotice(res.detail)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to cancel email change.',
      )
    } finally {
      setCancelling(false)
    }
  }

  return (
    <section
      id="change-login-email"
      className="scroll-mt-24 rounded-2xl border border-university-200/80 bg-white p-6 shadow-xs sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-university-50 text-university-600">
            <MailIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-charcoal">
              Login Email Address
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Your current login email is{' '}
              <strong className="font-mono text-charcoal">{user.email}</strong>.
              Any change requires verifying the new email before switching.
            </p>
          </div>
        </div>
        {user.is_email_verified !== false && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
            <CheckCircleIcon className="h-3.5 w-3.5" />
            Verified
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900"
        >
          {notice}
        </div>
      )}

      {activePending ? (
        <div className="mt-5 space-y-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
              Verification Pending
            </p>
            <p className="mt-1 text-sm text-amber-950">
              Enter the 6-digit code (or click the link) sent to{' '}
              <strong className="font-mono">{activePending}</strong> to complete
              your email change.
            </p>
          </div>

          <form
            onSubmit={(e) => void handleVerifyPending(e)}
            className="flex flex-wrap items-end gap-3"
          >
            <div className="min-w-[180px] flex-1">
              <label
                htmlFor="email-change-code"
                className="block text-xs font-medium text-amber-900"
              >
                6-Digit Verification Code
              </label>
              <input
                id="email-change-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-center font-mono text-base font-bold tracking-[0.3em] text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={verifying}
              className="cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-university-700 disabled:opacity-60"
            >
              {verifying ? 'Verifying...' : 'Confirm New Email'}
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <button
              type="button"
              disabled={resending}
              onClick={() => void handleResend()}
              className="cursor-pointer font-semibold text-university-700 hover:underline disabled:opacity-60"
            >
              {resending ? 'Resending...' : 'Resend code'}
            </button>
            <button
              type="button"
              disabled={cancelling}
              onClick={() => void handleCancel()}
              className="cursor-pointer font-semibold text-rose-700 hover:underline disabled:opacity-60"
            >
              {cancelling ? 'Cancelling...' : 'Cancel change'}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void handleRequestChange(e)} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="new-login-email"
                className="block text-sm font-medium text-slate-700"
              >
                New Login Email (Gmail)
              </label>
              <input
                id="new-login-email"
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="yournewname@gmail.com"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="email-change-password"
                className="block text-sm font-medium text-slate-700"
              >
                Current Password
              </label>
              <input
                id="email-change-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Confirm with your password"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="cursor-pointer rounded-xl bg-navy-950 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-900 disabled:opacity-60"
            >
              {submitting ? 'Sending Verification...' : 'Send Verification Code'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
