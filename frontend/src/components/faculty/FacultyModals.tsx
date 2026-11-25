import { useState, type FormEvent } from 'react'
import {
  createManagedFaculty,
  setManagedFacultyActive,
  updateManagedFaculty,
} from '../../api/auth'
import { ApiError } from '../../api/client'
import { XIcon } from '../icons'
import type { ManagedFacultyMember } from '../../types/auth'

interface AddFacultyModalProps {
  authorizedDepartment: string | null
  onClose: () => void
  onCreated: (member: ManagedFacultyMember) => void
}

export function AddFacultyModal({
  authorizedDepartment,
  onClose,
  onCreated,
}: AddFacultyModalProps) {
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    department: authorizedDepartment ?? '',
    designation: '',
    password: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors({})

    if (form.password.length < 6) {
      setFieldErrors({
        password: ['Password must be at least 6 characters long.'],
      })
      setError('Please fix the highlighted fields.')
      return
    }

    setSubmitting(true)
    try {
      const created = await createManagedFaculty({
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        email: form.email.trim(),
        department: (authorizedDepartment ?? form.department).trim(),
        designation: form.designation.trim(),
        password: form.password,
      })
      onCreated(created)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
        setFieldErrors(err.fieldErrors)
      } else {
        setError('Unable to create faculty account.')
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
      aria-labelledby="add-faculty-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2
              id="add-faculty-title"
              className="text-lg font-bold text-charcoal"
            >
              Add Faculty Account
            </h2>
            <p className="text-xs text-slate-500">
              Creates a FACULTY user account and its FacultyProfile.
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
                htmlFor="add-first-name"
                className="block text-xs font-semibold text-slate-700"
              >
                First Name
              </label>
              <input
                id="add-first-name"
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
                htmlFor="add-last-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Last Name
              </label>
              <input
                id="add-last-name"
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
              htmlFor="add-email"
              className="block text-xs font-semibold text-slate-700"
            >
              Official University Email
            </label>
            <input
              id="add-email"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              placeholder="faculty@university.edu"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
            />
            {renderFieldError('email')}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="add-department"
                className="block text-xs font-semibold text-slate-700"
              >
                Department
              </label>
              <input
                id="add-department"
                type="text"
                required
                disabled={Boolean(authorizedDepartment)}
                value={authorizedDepartment ?? form.department}
                onChange={(e) =>
                  setForm((p) => ({ ...p, department: e.target.value }))
                }
                placeholder="e.g. Computer Science"
                className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                  authorizedDepartment
                    ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-600'
                    : 'border-slate-300 text-charcoal focus:border-university-600'
                }`}
              />
              {renderFieldError('department')}
            </div>

            <div>
              <label
                htmlFor="add-designation"
                className="block text-xs font-semibold text-slate-700"
              >
                Designation
              </label>
              <input
                id="add-designation"
                type="text"
                required
                value={form.designation}
                onChange={(e) =>
                  setForm((p) => ({ ...p, designation: e.target.value }))
                }
                placeholder="e.g. Assistant Professor"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
              {renderFieldError('designation')}
            </div>
          </div>

          <div>
            <label
              htmlFor="add-password"
              className="block text-xs font-semibold text-slate-700"
            >
              Initial Password (minimum 6 characters)
            </label>
            <input
              id="add-password"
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
              {submitting ? 'Creating...' : 'Create Faculty'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

interface EditFacultyModalProps {
  member: ManagedFacultyMember
  authorizedDepartment: string | null
  onClose: () => void
  onUpdated: (member: ManagedFacultyMember) => void
}

export function EditFacultyModal({
  member,
  authorizedDepartment,
  onClose,
  onUpdated,
}: EditFacultyModalProps) {
  const [firstName, setFirstName] = useState(member.first_name)
  const [lastName, setLastName] = useState(member.last_name)
  const [department, setDepartment] = useState(member.department)
  const [designation, setDesignation] = useState(member.designation)
  const [biography, setBiography] = useState(member.biography)
  const [interestsText, setInterestsText] = useState(
    member.research_interests.join(', '),
  )
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const research_interests = interestsText
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
      const updated = await updateManagedFaculty(member.id, {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        department: (authorizedDepartment ?? department).trim(),
        designation: designation.trim(),
        biography: biography.trim(),
        research_interests,
      })
      onUpdated(updated)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError('Unable to update faculty profile.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-faculty-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2
              id="edit-faculty-title"
              className="text-lg font-bold text-charcoal"
            >
              Edit Faculty Profile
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

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-first-name"
                className="block text-xs font-semibold text-slate-700"
              >
                First Name
              </label>
              <input
                id="edit-first-name"
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="edit-last-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Last Name
              </label>
              <input
                id="edit-last-name"
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-department"
                className="block text-xs font-semibold text-slate-700"
              >
                Department
              </label>
              <input
                id="edit-department"
                type="text"
                required
                disabled={Boolean(authorizedDepartment)}
                value={authorizedDepartment ?? department}
                onChange={(e) => setDepartment(e.target.value)}
                className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                  authorizedDepartment
                    ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-600'
                    : 'border-slate-300 text-charcoal focus:border-university-600'
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="edit-designation"
                className="block text-xs font-semibold text-slate-700"
              >
                Designation
              </label>
              <input
                id="edit-designation"
                type="text"
                required
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-interests"
              className="block text-xs font-semibold text-slate-700"
            >
              Research Interests (comma-separated)
            </label>
            <input
              id="edit-interests"
              type="text"
              value={interestsText}
              onChange={(e) => setInterestsText(e.target.value)}
              placeholder="Distributed Systems, Machine Learning"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="edit-biography"
              className="block text-xs font-semibold text-slate-700"
            >
              Biography
            </label>
            <textarea
              id="edit-biography"
              rows={4}
              value={biography}
              onChange={(e) => setBiography(e.target.value)}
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

interface DeactivateConfirmModalProps {
  member: ManagedFacultyMember
  onClose: () => void
  onConfirmed: (updated: ManagedFacultyMember) => void
}

export function DeactivateConfirmModal({
  member,
  onClose,
  onConfirmed,
}: DeactivateConfirmModalProps) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleConfirm = async () => {
    setError(null)
    setSubmitting(true)
    try {
      const updated = await setManagedFacultyActive(member.id, false)
      onConfirmed(updated)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError('Unable to deactivate faculty account.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="deactivate-faculty-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <h2
          id="deactivate-faculty-title"
          className="text-lg font-bold text-charcoal"
        >
          Deactivate {member.full_name}?
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Deactivating <strong>{member.email}</strong> prevents sign-in and
          hides them from the Student Faculty Directory. Their user account,
          faculty profile, and academic records remain preserved and can be
          reactivated at any time.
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
