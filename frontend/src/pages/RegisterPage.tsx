import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ApiError, prefetchCsrfToken } from '../api/client'
import { AuthVideoLayout } from '../components/AuthVideoLayout'
import { EyeIcon, EyeOffIcon, GraduationCapIcon } from '../components/icons'
import { useAuth } from '../context/useAuth'
import { ROLE_DASHBOARD_PATHS } from '../types/auth'
import { validateGmailAddress } from '../utils/profile'

export function RegisterPage() {
  const { user, register } = useAuth()
  const navigate = useNavigate()

  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    recovery_email: '',
    student_id: '',
    department: '',
    batch_or_semester: '',
    password: '',
    confirm_password: '',
  })
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    prefetchCsrfToken()
  }, [])

  if (user) {
    return <Navigate to={ROLE_DASHBOARD_PATHS[user.role]} replace />
  }

  const updateField = (field: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev }
        delete next[field]
        return next
      })
    }
  }

  const validateEmailFieldOnBlur = (field: 'email' | 'recovery_email') => {
    const raw = form[field]
    if (field === 'recovery_email' && !raw.trim()) {
      setFieldErrors((prev) => {
        const next = { ...prev }
        delete next.recovery_email
        return next
      })
      return
    }
    const err = validateGmailAddress(
      raw,
      field === 'email' ? 'Login Gmail' : 'Recovery Gmail',
    )
    setFieldErrors((prev) => {
      const next = { ...prev }
      if (err) {
        next[field] = [err]
      } else {
        delete next[field]
      }
      return next
    })
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors({})

    const nextFieldErrors: Record<string, string[]> = {}
    const emailErr = validateGmailAddress(form.email, 'Login Gmail')
    if (emailErr) nextFieldErrors.email = [emailErr]
    if (form.recovery_email.trim()) {
      const recErr = validateGmailAddress(form.recovery_email, 'Recovery Gmail')
      if (recErr) nextFieldErrors.recovery_email = [recErr]
    }
    if (form.password.length < 6) {
      nextFieldErrors.password = ['Password must be at least 6 characters long.']
    }
    if (form.password !== form.confirm_password) {
      nextFieldErrors.confirm_password = ['Passwords do not match.']
    }
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors)
      setError('Please fix the highlighted fields.')
      return
    }

    setSubmitting(true)
    try {
      const result = await register(form)
      navigate(`/verify-email?email=${encodeURIComponent(result.email)}`, {
        replace: true,
        state: {
          email: result.email,
          notice: result.detail,
        },
      })
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
        setFieldErrors(err.fieldErrors)
      } else {
        setError('Unable to complete registration. Please try again.')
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
    <AuthVideoLayout maxWidthClass="max-w-[340px] sm:max-w-[490px]">
      <div className="rounded-2xl border border-white/50 bg-white/90 p-3.5 shadow-2xl backdrop-blur-md sm:p-5">
        <div className="space-y-1 border-b border-slate-200/70 pb-2.5 sm:pb-3.5">
          <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-university-50 text-university-600 sm:h-9 sm:w-9">
            <GraduationCapIcon className="h-4 w-4" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-charcoal">
            Student Registration
          </h1>
          <p className="text-xs text-slate-600 sm:text-[13px]">
            Create your TPMS student account. Staff and faculty accounts are
            provisioned by administrators.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800 sm:text-[13px]"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-3 space-y-2.5 sm:mt-4 sm:space-y-3">
          <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3">
            <div>
              <label
                htmlFor="first_name"
                className="block text-xs font-medium text-slate-700 sm:text-[13px]"
              >
                First Name
              </label>
              <input
                id="first_name"
                name="first_name"
                type="text"
                required
                value={form.first_name}
                onChange={(e) => updateField('first_name', e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white/95 px-3 py-1.5 text-xs text-slate-900 focus:border-university-600 focus:outline-none sm:py-2 sm:text-[13px]"
              />
              {renderFieldError('first_name')}
            </div>

            <div>
              <label
                htmlFor="last_name"
                className="block text-xs font-medium text-slate-700 sm:text-[13px]"
              >
                Last Name
              </label>
              <input
                id="last_name"
                name="last_name"
                type="text"
                required
                value={form.last_name}
                onChange={(e) => updateField('last_name', e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white/95 px-3 py-1.5 text-xs text-slate-900 focus:border-university-600 focus:outline-none sm:py-2 sm:text-[13px]"
              />
              {renderFieldError('last_name')}
            </div>
          </div>

          <div>
            <label
              htmlFor="email"
              className="block text-xs font-medium text-slate-700 sm:text-[13px]"
            >
              Email Address (Gmail)
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              value={form.email}
              onChange={(e) => updateField('email', e.target.value)}
              onBlur={() => validateEmailFieldOnBlur('email')}
              placeholder="yourname@gmail.com"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white/95 px-3 py-1.5 text-xs text-slate-900 focus:border-university-600 focus:outline-none sm:py-2 sm:text-[13px]"
            />
            {renderFieldError('email')}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="recovery_email"
                className="block text-xs font-medium text-slate-700 sm:text-[13px]"
              >
                Recovery Email (Gmail)
              </label>
              <span className="text-xs text-slate-400">Optional</span>
            </div>
            <input
              id="recovery_email"
              name="recovery_email"
              type="email"
              autoComplete="email"
              value={form.recovery_email}
              onChange={(e) => updateField('recovery_email', e.target.value)}
              onBlur={() => validateEmailFieldOnBlur('recovery_email')}
              placeholder="yourname@gmail.com"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white/95 px-3 py-1.5 text-xs text-slate-900 focus:border-university-600 focus:outline-none sm:py-2 sm:text-[13px]"
            />
            <p className="mt-1 text-xs text-slate-500">
              Used to receive password reset links if you forget your password. Leave blank to use your login email.
            </p>
            {renderFieldError('recovery_email')}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3">
            <div>
              <label
                htmlFor="student_id"
                className="block text-xs font-medium text-slate-700 sm:text-[13px]"
              >
                Student ID
              </label>
              <input
                id="student_id"
                name="student_id"
                type="text"
                required
                value={form.student_id}
                onChange={(e) => updateField('student_id', e.target.value)}
                placeholder="e.g. CSE-2026-001"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white/95 px-3 py-1.5 text-xs text-slate-900 focus:border-university-600 focus:outline-none sm:py-2 sm:text-[13px]"
              />
              {renderFieldError('student_id')}
            </div>

            <div>
              <label
                htmlFor="batch_or_semester"
                className="block text-xs font-medium text-slate-700 sm:text-[13px]"
              >
                Batch / Semester
              </label>
              <input
                id="batch_or_semester"
                name="batch_or_semester"
                type="text"
                required
                value={form.batch_or_semester}
                onChange={(e) => updateField('batch_or_semester', e.target.value)}
                placeholder="e.g. Fall 2026"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white/95 px-3 py-1.5 text-xs text-slate-900 focus:border-university-600 focus:outline-none sm:py-2 sm:text-[13px]"
              />
              {renderFieldError('batch_or_semester')}
            </div>
          </div>

          <div>
            <label
              htmlFor="department"
              className="block text-xs font-medium text-slate-700 sm:text-[13px]"
            >
              Department
            </label>
            <input
              id="department"
              name="department"
              type="text"
              required
              value={form.department}
              onChange={(e) => updateField('department', e.target.value)}
              placeholder="e.g. Computer Science & Engineering"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white/95 px-3 py-1.5 text-xs text-slate-900 focus:border-university-600 focus:outline-none sm:py-2 sm:text-[13px]"
            />
            {renderFieldError('department')}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3">
            <div>
              <label
                htmlFor="password"
                className="block text-xs font-medium text-slate-700 sm:text-[13px]"
              >
                Password
              </label>
              <div className="relative mt-1">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) => updateField('password', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white/95 py-1.5 pr-10 pl-3 text-xs text-slate-900 focus:border-university-600 focus:outline-none sm:py-2 sm:text-[13px]"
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
              {renderFieldError('password')}
            </div>

            <div>
              <label
                htmlFor="confirm_password"
                className="block text-xs font-medium text-slate-700 sm:text-[13px]"
              >
                Confirm Password
              </label>
              <div className="relative mt-1">
                <input
                  id="confirm_password"
                  name="confirm_password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={form.confirm_password}
                  onChange={(e) => updateField('confirm_password', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white/95 py-1.5 pr-10 pl-3 text-xs text-slate-900 focus:border-university-600 focus:outline-none sm:py-2 sm:text-[13px]"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={
                    showConfirmPassword
                      ? 'Hide confirm password'
                      : 'Show confirm password'
                  }
                  className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-500 transition hover:bg-slate-100 hover:text-charcoal"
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
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full cursor-pointer rounded-lg bg-university-600 px-4 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60 sm:py-2 sm:text-[13px]"
          >
            {submitting ? 'Creating Student Account...' : 'Create Student Account'}
          </button>
        </form>

        <p className="mt-2.5 text-center text-xs text-slate-600 sm:mt-3.5">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-university-600 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </AuthVideoLayout>
  )
}
