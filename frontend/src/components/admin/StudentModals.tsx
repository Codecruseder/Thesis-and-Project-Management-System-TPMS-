import { useState, type FormEvent } from 'react'
import {
  createManagedStudent,
  setManagedStudentActive,
  updateManagedStudent,
} from '../../api/auth'
import { ApiError } from '../../api/client'
import { XIcon } from '../icons'
import type { ManagedStudentMember } from '../../types/auth'

interface AddStudentModalProps {
  onClose: () => void
  onCreated: (member: ManagedStudentMember) => void
}

export function AddStudentModal({ onClose, onCreated }: AddStudentModalProps) {
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    student_id: '',
    department: '',
    batch_or_semester: '',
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
      const created = await createManagedStudent({
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        email: form.email.trim(),
        student_id: form.student_id.trim(),
        department: form.department.trim(),
        batch_or_semester: form.batch_or_semester.trim(),
        password: form.password,
      })
      onCreated(created)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
        setFieldErrors(err.fieldErrors)
      } else {
        setError('Unable to create student account.')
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
      aria-labelledby="add-student-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2
              id="add-student-title"
              className="text-lg font-bold text-charcoal"
            >
              Add Student Account
            </h2>
            <p className="text-xs text-slate-500">
              Creates a STUDENT user account and StudentProfile.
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
                htmlFor="stud-add-first-name"
                className="block text-xs font-semibold text-slate-700"
              >
                First Name
              </label>
              <input
                id="stud-add-first-name"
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
                htmlFor="stud-add-last-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Last Name
              </label>
              <input
                id="stud-add-last-name"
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

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="stud-add-email"
                className="block text-xs font-semibold text-slate-700"
              >
                Email Address
              </label>
              <input
                id="stud-add-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="student@gmail.com"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
              {renderFieldError('email')}
            </div>

            <div>
              <label
                htmlFor="stud-add-id"
                className="block text-xs font-semibold text-slate-700"
              >
                Student ID
              </label>
              <input
                id="stud-add-id"
                type="text"
                required
                value={form.student_id}
                onChange={(e) =>
                  setForm((p) => ({ ...p, student_id: e.target.value }))
                }
                placeholder="e.g. 41240103025"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
              {renderFieldError('student_id')}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="stud-add-department"
                className="block text-xs font-semibold text-slate-700"
              >
                Department
              </label>
              <input
                id="stud-add-department"
                type="text"
                required
                value={form.department}
                onChange={(e) =>
                  setForm((p) => ({ ...p, department: e.target.value }))
                }
                placeholder="e.g. CSE"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
              {renderFieldError('department')}
            </div>

            <div>
              <label
                htmlFor="stud-add-batch"
                className="block text-xs font-semibold text-slate-700"
              >
                Batch / Semester
              </label>
              <input
                id="stud-add-batch"
                type="text"
                required
                value={form.batch_or_semester}
                onChange={(e) =>
                  setForm((p) => ({ ...p, batch_or_semester: e.target.value }))
                }
                placeholder="e.g. 9th"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
              {renderFieldError('batch_or_semester')}
            </div>
          </div>

          <div>
            <label
              htmlFor="stud-add-password"
              className="block text-xs font-semibold text-slate-700"
            >
              Initial Password (minimum 8 characters)
            </label>
            <input
              id="stud-add-password"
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
              {submitting ? 'Creating...' : 'Create Student'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

interface EditStudentModalProps {
  member: ManagedStudentMember
  onClose: () => void
  onUpdated: (member: ManagedStudentMember) => void
}

export function EditStudentModal({
  member,
  onClose,
  onUpdated,
}: EditStudentModalProps) {
  const [firstName, setFirstName] = useState(member.first_name)
  const [lastName, setLastName] = useState(member.last_name)
  const [studentId, setStudentId] = useState(member.student_id)
  const [department, setDepartment] = useState(member.department)
  const [batchOrSemester, setBatchOrSemester] = useState(member.batch_or_semester)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const updated = await updateManagedStudent(member.id, {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        student_id: studentId.trim(),
        department: department.trim(),
        batch_or_semester: batchOrSemester.trim(),
      })
      onUpdated(updated)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError('Unable to update student profile.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-student-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2
              id="edit-student-title"
              className="text-lg font-bold text-charcoal"
            >
              Edit Student Profile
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
                htmlFor="stud-edit-first-name"
                className="block text-xs font-semibold text-slate-700"
              >
                First Name
              </label>
              <input
                id="stud-edit-first-name"
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="stud-edit-last-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Last Name
              </label>
              <input
                id="stud-edit-last-name"
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="stud-edit-id"
              className="block text-xs font-semibold text-slate-700"
            >
              Student ID
            </label>
            <input
              id="stud-edit-id"
              type="text"
              required
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="stud-edit-department"
                className="block text-xs font-semibold text-slate-700"
              >
                Department
              </label>
              <input
                id="stud-edit-department"
                type="text"
                required
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="stud-edit-batch"
                className="block text-xs font-semibold text-slate-700"
              >
                Batch / Semester
              </label>
              <input
                id="stud-edit-batch"
                type="text"
                required
                value={batchOrSemester}
                onChange={(e) => setBatchOrSemester(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>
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

interface DeactivateStudentModalProps {
  member: ManagedStudentMember
  onClose: () => void
  onConfirmed: (updated: ManagedStudentMember) => void
}

export function DeactivateStudentModal({
  member,
  onClose,
  onConfirmed,
}: DeactivateStudentModalProps) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleConfirm = async () => {
    setError(null)
    setSubmitting(true)
    try {
      const updated = await setManagedStudentActive(member.id, false)
      onConfirmed(updated)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError('Unable to deactivate student account.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="deactivate-student-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <h2
          id="deactivate-student-title"
          className="text-lg font-bold text-charcoal"
        >
          Deactivate {member.full_name}?
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Deactivating <strong>{member.email}</strong> prevents sign-in while
          preserving all student team memberships and submissions.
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
