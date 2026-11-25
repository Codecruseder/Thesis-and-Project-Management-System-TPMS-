import { useState, type FormEvent } from 'react'
import { updateCurrentProfile, updateFacultyProfile } from '../api/auth'
import { ApiError } from '../api/client'
import { useAuth } from '../context/useAuth'
import { ROLE_LABELS } from '../types/auth'

export function ProfilePage() {
  const { user, setUser, refreshUser } = useAuth()

  const [firstName, setFirstName] = useState(user?.first_name ?? '')
  const [lastName, setLastName] = useState(user?.last_name ?? '')
  const [studentDept, setStudentDept] = useState(
    user?.student_profile?.department ?? '',
  )
  const [batchOrSemester, setBatchOrSemester] = useState(
    user?.student_profile?.batch_or_semester ?? '',
  )

  const [facultyDept, setFacultyDept] = useState(
    user?.faculty_profile?.department ?? '',
  )
  const [designation, setDesignation] = useState(
    user?.faculty_profile?.designation ?? '',
  )
  const [biography, setBiography] = useState(
    user?.faculty_profile?.biography ?? '',
  )
  const [researchInterestsText, setResearchInterestsText] = useState(
    (user?.faculty_profile?.research_interests ?? []).join(', '),
  )

  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!user) return null

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setSuccess(null)
    setError(null)

    try {
      const updatedUser = await updateCurrentProfile({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        ...(user.role === 'STUDENT'
          ? {
              department: studentDept.trim(),
              batch_or_semester: batchOrSemester.trim(),
            }
          : {}),
      })

      if (user.role === 'FACULTY') {
        const interests = researchInterestsText
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
        await updateFacultyProfile({
          department: facultyDept.trim(),
          designation: designation.trim(),
          biography: biography.trim(),
          research_interests: interests,
        })
        await refreshUser()
      } else {
        setUser(updatedUser)
      }

      setSuccess('Your profile has been updated.')
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError('Unable to update profile. Please try again.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-10">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h1 className="text-2xl font-bold text-slate-900">Account &amp; Profile</h1>
        <p className="mt-1 text-sm text-slate-600">
          Review your role and update your personal academic profile. Roles and
          account privileges are managed by administrators.
        </p>

        <dl className="mt-5 grid gap-4 rounded-lg border border-slate-100 bg-slate-50 p-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs font-medium text-slate-500">Email</dt>
            <dd className="mt-0.5 font-medium text-slate-900">{user.email}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Role</dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {ROLE_LABELS[user.role]}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Joined</dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {new Date(user.date_joined).toLocaleDateString()}
            </dd>
          </div>
        </dl>

        {success && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {success}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="profile-first-name"
                className="block text-sm font-medium text-slate-700"
              >
                First Name
              </label>
              <input
                id="profile-first-name"
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="profile-last-name"
                className="block text-sm font-medium text-slate-700"
              >
                Last Name
              </label>
              <input
                id="profile-last-name"
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {user.role === 'STUDENT' && user.student_profile && (
            <div className="space-y-4 border-t border-slate-100 pt-4">
              <h2 className="text-sm font-semibold text-slate-900">
                Student Academic Details
              </h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700">
                    Student ID
                  </label>
                  <input
                    type="text"
                    disabled
                    value={user.student_profile.student_id}
                    className="mt-1 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="student-dept"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Department
                  </label>
                  <input
                    id="student-dept"
                    type="text"
                    required
                    value={studentDept}
                    onChange={(e) => setStudentDept(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="student-batch"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Batch / Semester
                  </label>
                  <input
                    id="student-batch"
                    type="text"
                    required
                    value={batchOrSemester}
                    onChange={(e) => setBatchOrSemester(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {user.role === 'FACULTY' && (
            <div className="space-y-4 border-t border-slate-100 pt-4">
              <h2 className="text-sm font-semibold text-slate-900">
                Faculty Profile &amp; Research Interests
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="faculty-dept"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Department
                  </label>
                  <input
                    id="faculty-dept"
                    type="text"
                    value={facultyDept}
                    onChange={(e) => setFacultyDept(e.target.value)}
                    placeholder="e.g. Computer Science"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="faculty-designation"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Designation
                  </label>
                  <input
                    id="faculty-designation"
                    type="text"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g. Associate Professor"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="faculty-interests"
                  className="block text-sm font-medium text-slate-700"
                >
                  Research Interests (comma-separated)
                </label>
                <input
                  id="faculty-interests"
                  type="text"
                  value={researchInterestsText}
                  onChange={(e) => setResearchInterestsText(e.target.value)}
                  placeholder="Machine Learning, Distributed Systems, Cybersecurity"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="faculty-bio"
                  className="block text-sm font-medium text-slate-700"
                >
                  Biography
                </label>
                <textarea
                  id="faculty-bio"
                  rows={4}
                  value={biography}
                  onChange={(e) => setBiography(e.target.value)}
                  placeholder="Share your research focus and advising preferences..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? 'Saving Changes...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </section>
    </main>
  )
}
