import { useState, type FormEvent } from 'react'
import {
  createManagedAdmin,
  setManagedAdminActive,
  updateManagedAdmin,
} from '../../api/auth'
import { ApiError } from '../../api/client'
import { XIcon } from '../icons'
import type { ManagedAdminMember } from '../../types/auth'

interface AddAdminModalProps {
  onClose: () => void
  onCreated: (member: ManagedAdminMember) => void
}

export function AddAdminModal({ onClose, onCreated }: AddAdminModalProps) {
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    password: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors({})

    if (form.password.length < 8) {
      setFieldErrors({
        password: ['Password must be at least 8 characters long.'],
      })
      setError('Please fix the highlighted fields.')
      return
    }

    setSubmitting(true)
    try {
      const created = await createManagedAdmin({
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        email: form.email.trim(),
        password: form.password,
      })
      onCreated(created)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
        setFieldErrors(err.fieldErrors)
      } else {
        setError('Unable to create administrator account.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const renderFieldError = (key: string) =>
    fieldErrors[key]?.map((msg) => (
      <p key={msg} className="mt-1 text-xs text-rose-600">
        {msg}
      </p>
    ))

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-admin-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2
              id="add-admin-title"
              className="text-lg font-bold text-charcoal"
            >
              Add Administrator Account
            </h2>
            <p className="text-xs text-slate-500">
              Creates a privileged ADMIN account for TPMS platform governance.
            </p>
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

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              {error}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="admin-add-first-name"
                className="block text-xs font-semibold text-slate-700"
              >
                First Name
              </label>
              <input
                id="admin-add-first-name"
                type="text"
                required
                value={form.first_name}
                onChange={(e) =>
                  setForm((p) => ({ ...p, first_name: e.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
              {renderFieldError('first_name')}
            </div>

            <div>
              <label
                htmlFor="admin-add-last-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Last Name
              </label>
              <input
                id="admin-add-last-name"
                type="text"
                required
                value={form.last_name}
                onChange={(e) =>
                  setForm((p) => ({ ...p, last_name: e.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
              {renderFieldError('last_name')}
            </div>
          </div>

          <div>
            <label
              htmlFor="admin-add-email"
              className="block text-xs font-semibold text-slate-700"
            >
              Administrator Email
            </label>
            <input
              id="admin-add-email"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              placeholder="admin@university.edu"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
            />
            {renderFieldError('email')}
          </div>

          <div>
            <label
              htmlFor="admin-add-password"
              className="block text-xs font-semibold text-slate-700"
            >
              Initial Password (minimum 8 characters)
            </label>
            <input
              id="admin-add-password"
              type="password"
              required
              autoComplete="new-password"
              value={form.password}
              onChange={(e) =>
                setForm((p) => ({ ...p, password: e.target.value }))
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
            />
            {renderFieldError('password')}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Creating...' : 'Create Administrator'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

interface EditAdminModalProps {
  member: ManagedAdminMember
  onClose: () => void
  onUpdated: (member: ManagedAdminMember) => void
}

export function EditAdminModal({
  member,
  onClose,
  onUpdated,
}: EditAdminModalProps) {
  const [firstName, setFirstName] = useState(member.first_name)
  const [lastName, setLastName] = useState(member.last_name)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const updated = await updateManagedAdmin(member.id, {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
      })
      onUpdated(updated)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError('Unable to update administrator account.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-admin-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2
              id="edit-admin-title"
              className="text-lg font-bold text-charcoal"
            >
              Edit Administrator
            </h2>
            <p className="text-xs text-slate-500">{member.email}</p>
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

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="admin-edit-first-name"
              className="block text-xs font-semibold text-slate-700"
            >
              First Name
            </label>
            <input
              id="admin-edit-first-name"
              type="text"
              required
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-edit-last-name"
              className="block text-xs font-semibold text-slate-700"
            >
              Last Name
            </label>
            <input
              id="admin-edit-last-name"
              type="text"
              required
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

interface DeactivateAdminModalProps {
  member: ManagedAdminMember
  onClose: () => void
  onConfirmed: (updated: ManagedAdminMember) => void
}

export function DeactivateAdminModal({
  member,
  onClose,
  onConfirmed,
}: DeactivateAdminModalProps) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleConfirm = async () => {
    setError(null)
    setSubmitting(true)
    try {
      const updated = await setManagedAdminActive(member.id, false)
      onConfirmed(updated)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError('Unable to deactivate administrator account.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="deactivate-admin-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <h2
          id="deactivate-admin-title"
          className="text-lg font-bold text-charcoal"
        >
          Deactivate {member.full_name}?
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Deactivating <strong>{member.email}</strong> revokes administrator sign-in
          until reactivated.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
          >
            {error}
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={submitting}
            className="cursor-pointer rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Deactivating...' : 'Confirm Deactivate'}
          </button>
        </div>
      </div>
    </div>
  )
}
