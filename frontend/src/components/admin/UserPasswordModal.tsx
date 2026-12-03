import { useState, type FormEvent } from 'react'
import { manageAdminUserPassword } from '../../api/auth'
import { ApiError } from '../../api/client'
import { EyeIcon, EyeOffIcon, LockIcon, XIcon } from '../icons'
import type { AdminPasswordActionResponse, AdminPasswordMode } from '../../types/auth'

export interface PasswordTargetUser {
  userId: number
  fullName: string
  email: string
  roleLabel: string
  isActive: boolean
}

interface UserPasswordModalProps {
  target: PasswordTargetUser
  onClose: () => void
  onCompleted: (result: AdminPasswordActionResponse) => void
}

export function UserPasswordModal({
  target,
  onClose,
  onCompleted,
}: UserPasswordModalProps) {
  const [mode, setMode] = useState<AdminPasswordMode>('set')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPasswords, setShowPasswords] = useState(false)
  const [sendEmail, setSendEmail] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})
  const [result, setResult] = useState<AdminPasswordActionResponse | null>(null)
  const [copiedField, setCopiedField] = useState<'password' | 'link' | null>(null)

  const handleCopy = async (value: string, field: 'password' | 'link') => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedField(field)
      window.setTimeout(() => setCopiedField(null), 2000)
    } catch {
      setCopiedField(null)
    }
  }

  const handleSetSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors({})

    if (newPassword !== confirmPassword) {
      setFieldErrors({ confirm_password: ['Passwords do not match.'] })
      setError('Please fix the highlighted fields.')
      return
    }

    setSubmitting(true)
    try {
      const res = await manageAdminUserPassword(target.userId, {
        mode: 'set',
        new_password: newPassword,
        confirm_password: confirmPassword,
      })
      setResult(res)
      onCompleted(res)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
        setFieldErrors(err.fieldErrors)
      } else {
        setError('Unable to update password.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleRecoveryAction = async (recoveryMode: 'temporary' | 'reset_link') => {
    setError(null)
    setFieldErrors({})
    setSubmitting(true)
    try {
      const res = await manageAdminUserPassword(target.userId, {
        mode: recoveryMode,
        send_email: recoveryMode === 'reset_link' ? sendEmail : false,
      })
      setResult(res)
      onCompleted(res)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
        setFieldErrors(err.fieldErrors)
      } else {
        setError('Unable to process password recovery request.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-password-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-university-50 text-university-600">
              <LockIcon className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2
                id="user-password-modal-title"
                className="text-lg font-bold text-charcoal"
              >
                Password &amp; Recovery
              </h2>
              <p className="text-xs text-slate-500">
                {target.roleLabel}: <strong className="text-charcoal">{target.fullName}</strong> ({target.email})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-6">
          {/* Mode Tabs */}
          <div
            className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-cool-grey p-1 text-xs font-semibold"
            role="tablist"
            aria-label="Password action mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'set'}
              onClick={() => {
                setMode('set')
                setError(null)
                setResult(null)
              }}
              className={`cursor-pointer rounded-lg px-2.5 py-2 transition ${
                mode === 'set'
                  ? 'bg-white text-university-700 shadow-2xs'
                  : 'text-slate-600 hover:text-charcoal'
              }`}
            >
              Set Password
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'temporary'}
              onClick={() => {
                setMode('temporary')
                setError(null)
                setResult(null)
              }}
              className={`cursor-pointer rounded-lg px-2.5 py-2 transition ${
                mode === 'temporary'
                  ? 'bg-white text-university-700 shadow-2xs'
                  : 'text-slate-600 hover:text-charcoal'
              }`}
            >
              Recovery Pass
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'reset_link'}
              onClick={() => {
                setMode('reset_link')
                setError(null)
                setResult(null)
              }}
              className={`cursor-pointer rounded-lg px-2.5 py-2 transition ${
                mode === 'reset_link'
                  ? 'bg-white text-university-700 shadow-2xs'
                  : 'text-slate-600 hover:text-charcoal'
              }`}
            >
              Reset Link
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              {error}
            </div>
          )}

          {result && (
            <div
              role="status"
              className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/90 p-4 text-xs text-emerald-950"
            >
              <p className="font-semibold">{result.detail}</p>

              {result.temporary_password && (
                <div className="rounded-lg border border-emerald-300 bg-white p-3">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Assigned Temporary Password (Copy &amp; Share)
                  </span>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <code className="font-mono text-sm font-bold text-charcoal select-all">
                      {result.temporary_password}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(result.temporary_password!, 'password')
                      }
                      className="cursor-pointer rounded-md border border-slate-300 bg-cool-grey px-2.5 py-1 text-xs font-semibold text-charcoal hover:bg-university-50"
                    >
                      {copiedField === 'password' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}

              {result.reset_url && (
                <div className="rounded-lg border border-emerald-300 bg-white p-3">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Direct Password Recovery URL
                  </span>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <code className="truncate font-mono text-xs text-university-700 select-all">
                      {result.reset_url}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopy(result.reset_url!, 'link')}
                      className="shrink-0 cursor-pointer rounded-md border border-slate-300 bg-cool-grey px-2.5 py-1 text-xs font-semibold text-charcoal hover:bg-university-50"
                    >
                      {copiedField === 'link' ? 'Copied' : 'Copy Link'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {mode === 'set' && (
            <form onSubmit={(e) => void handleSetSubmit(e)} className="space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="admin-new-password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    New Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPasswords((prev) => !prev)}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-university-600 hover:underline"
                  >
                    {showPasswords ? (
                      <>
                        <EyeOffIcon className="h-3.5 w-3.5" />
                        Hide
                      </>
                    ) : (
                      <>
                        <EyeIcon className="h-3.5 w-3.5" />
                        Show
                      </>
                    )}
                  </button>
                </div>
                <input
                  id="admin-new-password"
                  type={showPasswords ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
                />
                {fieldErrors.new_password?.map((msg) => (
                  <p key={msg} className="mt-1 text-xs text-rose-600">
                    {msg}
                  </p>
                ))}
              </div>

              <div>
                <label
                  htmlFor="admin-confirm-password"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Confirm New Password
                </label>
                <input
                  id="admin-confirm-password"
                  type={showPasswords ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
                />
                {fieldErrors.confirm_password?.map((msg) => (
                  <p key={msg} className="mt-1 text-xs text-rose-600">
                    {msg}
                  </p>
                ))}
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          )}

          {mode === 'temporary' && (
            <div className="space-y-4">
              <p className="rounded-xl border border-slate-200 bg-cool-grey/70 p-4 text-xs leading-relaxed text-slate-600">
                Instantly generates a secure temporary recovery password and applies
                it to <strong>{target.email}</strong> so the user can sign in right
                away.
              </p>
              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleRecoveryAction('temporary')}
                  className="cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting
                    ? 'Generating...'
                    : 'Generate & Apply Recovery Password'}
                </button>
              </div>
            </div>
          )}

          {mode === 'reset_link' && (
            <div className="space-y-4">
              <p className="rounded-xl border border-slate-200 bg-cool-grey/70 p-4 text-xs leading-relaxed text-slate-600">
                Creates a single-use password reset link without overwriting the
                account&apos;s current password until the user completes the reset form.
              </p>

              {!target.isActive && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                  This account is inactive. Reactivate it first or use &ldquo;Set
                  Password&rdquo; / &ldquo;Recovery Pass&rdquo;.
                </p>
              )}

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={sendEmail}
                  onChange={(e) => setSendEmail(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-university-600"
                />
                Also dispatch reset link to {target.email}
              </label>

              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={submitting || !target.isActive}
                  onClick={() => void handleRecoveryAction('reset_link')}
                  className="cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? 'Generating...' : 'Generate Direct Reset Link'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
