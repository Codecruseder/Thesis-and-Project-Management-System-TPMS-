import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { fetchStudentDirectory } from '../../api/auth'
import { DashboardLayout } from '../../components/DashboardLayout'
import { UserAvatar } from '../../components/UserAvatar'
import {
  BuildingIcon,
  CalendarIcon,
  GraduationCapIcon,
  SearchIcon,
  XIcon,
} from '../../components/icons'
import { getNavItemsForRole } from '../../constants/navForRole'
import { useAuth } from '../../context/useAuth'
import type { StudentDirectoryMember } from '../../types/auth'
import { formatDepartmentLabel } from '../../utils/profile'

export function StudentDirectoryPage() {
  const { user } = useAuth()
  const navItems = getNavItemsForRole(user?.role)

  const [searchInput, setSearchInput] = useState('')
  const [activeSearch, setActiveSearch] = useState('')
  const [selectedDepartment, setSelectedDepartment] = useState('')
  const [teamStatusFilter, setTeamStatusFilter] = useState<
    '' | 'available' | 'in_team'
  >('')

  const [studentList, setStudentList] = useState<StudentDirectoryMember[]>([])
  const [knownDepartments, setKnownDepartments] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retryNonce, setRetryNonce] = useState(0)

  useEffect(() => {
    const next = searchInput.trim()
    if (next === activeSearch) return
    const timer = window.setTimeout(() => {
      setLoading(true)
      setError(null)
      setActiveSearch(next)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput, activeSearch])

  useEffect(() => {
    const controller = new AbortController()
    fetchStudentDirectory(
      activeSearch,
      selectedDepartment,
      teamStatusFilter,
      controller.signal,
    )
      .then((res) => {
        setStudentList(res.students)
        if (res.departments.length > 0 && !activeSearch && !selectedDepartment) {
          setKnownDepartments(res.departments)
        } else if (knownDepartments.length === 0 && res.departments.length > 0) {
          setKnownDepartments(res.departments)
        }
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load the student directory.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [
    activeSearch,
    knownDepartments.length,
    retryNonce,
    selectedDepartment,
    teamStatusFilter,
  ])

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault()
    const next = searchInput.trim()
    if (next !== activeSearch) {
      setLoading(true)
      setError(null)
      setActiveSearch(next)
    }
  }

  const handleClearFilters = () => {
    setSearchInput('')
    if (activeSearch || selectedDepartment || teamStatusFilter) {
      setLoading(true)
      setError(null)
      setActiveSearch('')
      setSelectedDepartment('')
      setTeamStatusFilter('')
    }
  }

  const hasFilters = Boolean(
    activeSearch || selectedDepartment || teamStatusFilter,
  )

  return (
    <DashboardLayout
      pageTitle="Student Directory"
      breadcrumb="Browse Students"
      navItems={navItems}
    >
      <div className="space-y-6">
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
                Students &amp; Capstone Collaborators
              </p>
              <h2 className="text-xl font-bold text-charcoal sm:text-2xl">
                Browse Students
              </h2>
              <p className="max-w-2xl text-sm text-slate-600">
                Discover active students across the university by name, research
                interest, student ID, or academic department.
              </p>
            </div>

            {!loading && !error && (
              <p className="shrink-0 text-xs font-medium text-slate-500">
                Showing{' '}
                <span className="font-semibold text-charcoal">
                  {studentList.length}
                </span>{' '}
                {studentList.length === 1 ? 'student' : 'students'}
              </p>
            )}
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="mt-5 grid gap-3 sm:grid-cols-12"
          >
            <div className="relative sm:col-span-12 lg:col-span-6">
              <label htmlFor="student-search" className="sr-only">
                Search students by name, interest, or student ID
              </label>
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="student-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by student name, research interest (e.g. TinyML), or student ID..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-9 pl-10 text-sm text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('')
                    if (activeSearch) {
                      setLoading(true)
                      setActiveSearch('')
                    }
                  }}
                  aria-label="Clear search text"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                >
                  <XIcon className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="sm:col-span-6 lg:col-span-3">
              <label htmlFor="student-department-filter" className="sr-only">
                Filter by department
              </label>
              <select
                id="student-department-filter"
                value={selectedDepartment}
                onChange={(e) => {
                  setLoading(true)
                  setError(null)
                  setSelectedDepartment(e.target.value)
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              >
                <option value="">All Departments</option>
                {knownDepartments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-6 lg:col-span-3">
              <label htmlFor="student-team-filter" className="sr-only">
                Filter by team availability
              </label>
              <select
                id="student-team-filter"
                value={teamStatusFilter}
                onChange={(e) => {
                  setLoading(true)
                  setError(null)
                  setTeamStatusFilter(
                    e.target.value as '' | 'available' | 'in_team',
                  )
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              >
                <option value="">All Team Statuses</option>
                <option value="available">Available (No Team)</option>
                <option value="in_team">In a Team</option>
              </select>
            </div>
          </form>
        </section>

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => {
                setLoading(true)
                setError(null)
                setRetryNonce((n) => n + 1)
              }}
              className="cursor-pointer rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
            >
              Retry
            </button>
          </div>
        )}

        {loading && (
          <div
            aria-label="Loading student directory"
            className="grid gap-5 md:grid-cols-2 xl:grid-cols-3"
          >
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="animate-pulse rounded-xl border border-slate-200 bg-white p-6 shadow-2xs"
              >
                <div className="flex items-center gap-3.5">
                  <div className="h-12 w-12 rounded-full bg-slate-200" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-2/3 rounded bg-slate-200" />
                    <div className="h-3 w-1/2 rounded bg-slate-100" />
                  </div>
                </div>
                <div className="mt-4 flex gap-2">
                  <div className="h-6 w-20 rounded bg-university-50" />
                  <div className="h-6 w-24 rounded bg-university-50" />
                </div>
              </div>
            ))}
          </div>
        )}

        {!loading && !error && studentList.length === 0 && (
          <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-2xs">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-university-50 text-university-600">
              <GraduationCapIcon className="h-6 w-6" />
            </span>
            <h3 className="mt-4 text-base font-semibold text-charcoal">
              {hasFilters
                ? 'No matching students found'
                : 'No active students available yet'}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
              {hasFilters
                ? 'Try a different student name, research interest keyword, or department filter.'
                : 'Active student profiles will appear here once registered.'}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="mt-4 cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700"
              >
                Clear search &amp; filters
              </button>
            )}
          </section>
        )}

        {!loading && !error && studentList.length > 0 && (
          <section
            aria-label="Students"
            className="grid gap-5 md:grid-cols-2 xl:grid-cols-3"
          >
            {studentList.map((member) => {
              const visibleInterests = (member.research_interests ?? []).slice(0, 4)
              const remainingCount =
                (member.research_interests ?? []).length - visibleInterests.length

              return (
                <article
                  key={member.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs transition hover:border-university-600/40 hover:shadow-sm"
                >
                  <div>
                    <div className="flex items-start gap-3.5">
                      <UserAvatar
                        src={member.profile_picture}
                        firstName={member.first_name}
                        lastName={member.last_name}
                        fullName={member.full_name}
                        email={member.email}
                        size="md"
                        shape="circle"
                        tone="navy"
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-base font-bold text-charcoal">
                          {member.full_name}
                        </h3>
                        <p className="truncate font-mono text-xs font-semibold text-university-600">
                          ID: {member.student_id}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <BuildingIcon className="h-3.5 w-3.5 text-slate-400" />
                            {formatDepartmentLabel(member.department) ||
                              'Unassigned'}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            <CalendarIcon className="h-3 w-3 text-slate-500" />
                            {member.batch_or_semester}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3">
                      {member.current_team ? (
                        <div
                          className={`inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                            member.current_team.status === 'FORMED'
                              ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                              : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                          }`}
                        >
                          <span className="truncate">
                            Team: {member.current_team.name}
                          </span>
                          <span>&middot;</span>
                          <span>
                            {member.current_team.status === 'FORMED'
                              ? 'Formed'
                              : 'Draft'}
                          </span>
                          <span className="tabular-nums">
                            ({member.current_team.member_count}/
                            {member.current_team.max_members})
                          </span>
                        </div>
                      ) : (
                        <span className="inline-flex items-center rounded-lg bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 ring-1 ring-sky-200">
                          Available &middot; No Team
                        </span>
                      )}
                    </div>

                    <div className="mt-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        Research &amp; Project Interests
                      </p>
                      {visibleInterests.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {visibleInterests.map((interest) => (
                            <span
                              key={interest}
                              className="rounded-md bg-university-50 px-2.5 py-1 text-xs font-medium text-university-600"
                            >
                              {interest}
                            </span>
                          ))}
                          {remainingCount > 0 && (
                            <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">
                              +{remainingCount} more
                            </span>
                          )}
                        </div>
                      ) : (
                        <p className="mt-1.5 text-xs text-slate-400">
                          No research interests listed yet.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 border-t border-slate-100 pt-4">
                    <Link
                      to={`/students/${member.id}`}
                      className="inline-flex w-full items-center justify-center rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700"
                    >
                      View Student Profile
                    </Link>
                  </div>
                </article>
              )
            })}
          </section>
        )}
      </div>
    </DashboardLayout>
  )
}
