import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { fetchFacultyDirectory } from '../../api/auth'
import { DashboardLayout } from '../../components/DashboardLayout'
import { UserAvatar } from '../../components/UserAvatar'
import { FacultyQuotaBadge } from '../../components/projects/ProjectStatusBadge'
import { QuotaProgressBar } from '../../components/projects/QuotaProgressBar'
import {
  BuildingIcon,
  SearchIcon,
  UsersIcon,
  XIcon,
} from '../../components/icons'
import { getNavItemsForRole } from '../../constants/navForRole'
import { useAuth } from '../../context/useAuth'
import type { FacultyDirectoryMember } from '../../types/auth'
import { formatDepartmentLabel, formatTitleCase } from '../../utils/profile'

export function FacultyDirectoryPage() {
  const { user } = useAuth()
  const [searchInput, setSearchInput] = useState('')
  const [activeSearch, setActiveSearch] = useState('')
  const [selectedDepartment, setSelectedDepartment] = useState('')

  const [facultyList, setFacultyList] = useState<FacultyDirectoryMember[]>([])
  const [knownDepartments, setKnownDepartments] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retryNonce, setRetryNonce] = useState(0)

  // Debounce live search input so typing updates results smoothly without spamming the API.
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
    fetchFacultyDirectory(activeSearch, selectedDepartment, controller.signal)
      .then((members) => {
        setFacultyList(members)
        setError(null)
        if (!activeSearch && !selectedDepartment) {
          const depts = Array.from(
            new Set(members.map((m) => m.department.trim()).filter(Boolean)),
          ).sort((a, b) => a.localeCompare(b))
          setKnownDepartments(depts)
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return
        }
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load the faculty directory.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [activeSearch, selectedDepartment, retryNonce])

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault()
    const next = searchInput.trim()
    if (next !== activeSearch) {
      setLoading(true)
      setError(null)
      setActiveSearch(next)
    }
  }

  const handleDepartmentChange = (dept: string) => {
    setLoading(true)
    setError(null)
    setSelectedDepartment(dept)
  }

  const handleClearFilters = () => {
    setSearchInput('')
    if (activeSearch || selectedDepartment) {
      setLoading(true)
      setError(null)
      setActiveSearch('')
      setSelectedDepartment('')
    }
  }

  const handleRetry = () => {
    setLoading(true)
    setError(null)
    setRetryNonce((n) => n + 1)
  }

  const hasFilters = Boolean(activeSearch || selectedDepartment)

  return (
    <DashboardLayout
      pageTitle="Faculty Directory"
      breadcrumb="Browse Faculty"
      navItems={getNavItemsForRole(user?.role)}
    >
      <div className="space-y-6">
        {/* Directory Header & Search Bar */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
                Academic Advisors &amp; Supervisors
              </p>
              <h2 className="text-xl font-bold text-charcoal sm:text-2xl">
                Discover Faculty Members
              </h2>
              <p className="max-w-2xl text-sm text-slate-600">
                Browse active faculty profiles by name, research interest, or
                department to connect with colleagues and thesis supervisors.
              </p>
            </div>

            {!loading && !error && (
              <p className="shrink-0 text-xs font-medium text-slate-500">
                Showing{' '}
                <span className="font-semibold text-charcoal">
                  {facultyList.length}
                </span>{' '}
                {facultyList.length === 1 ? 'faculty member' : 'faculty members'}
              </p>
            )}
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="mt-5 grid gap-3 sm:grid-cols-12"
          >
            <div className="relative sm:col-span-7 lg:col-span-8">
              <label htmlFor="faculty-search" className="sr-only">
                Search faculty by name or research interest
              </label>
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="faculty-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by faculty name or research interest (e.g. Machine Learning)..."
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

            <div className="sm:col-span-5 lg:col-span-4">
              <label htmlFor="faculty-department-filter" className="sr-only">
                Filter by department
              </label>
              <select
                id="faculty-department-filter"
                value={selectedDepartment}
                onChange={(e) => handleDepartmentChange(e.target.value)}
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
          </form>
        </section>

        {/* Error State */}
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={handleRetry}
              className="cursor-pointer rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div
            aria-label="Loading faculty directory"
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
                <div className="mt-4 space-y-2">
                  <div className="h-3 w-full rounded bg-slate-100" />
                  <div className="h-3 w-5/6 rounded bg-slate-100" />
                </div>
                <div className="mt-4 flex gap-2">
                  <div className="h-6 w-20 rounded bg-university-50" />
                  <div className="h-6 w-24 rounded bg-university-50" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && facultyList.length === 0 && (
          <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-2xs">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-university-50 text-university-600">
              <UsersIcon className="h-6 w-6" />
            </span>
            <h3 className="mt-4 text-base font-semibold text-charcoal">
              {hasFilters
                ? 'No matching faculty members found'
                : 'No faculty profiles available yet'}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
              {hasFilters
                ? `No active faculty profiles matched your current filter${
                    activeSearch ? ` ("${activeSearch}")` : ''
                  }. Try a different name or research topic.`
                : 'Faculty accounts are provisioned by administrators. Once active faculty profiles are added, they will appear here.'}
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

        {/* Faculty Cards Grid */}
        {!loading && !error && facultyList.length > 0 && (
          <section
            aria-label="Faculty members"
            className="grid gap-5 md:grid-cols-2 xl:grid-cols-3"
          >
            {facultyList.map((member) => {
              const visibleInterests = member.research_interests.slice(0, 4)
              const remainingCount =
                member.research_interests.length - visibleInterests.length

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
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <h3 className="truncate text-base font-bold text-charcoal">
                            {member.full_name}
                          </h3>
                          <FacultyQuotaBadge
                            availableSlots={member.available_slots}
                            maxQuota={member.max_supervision_quota}
                            confirmedLoad={member.confirmed_load}
                            reservedLoad={member.reserved_load}
                            usedSlots={member.used_slots}
                          />
                        </div>
                        <p className="truncate text-xs font-semibold text-university-600">
                          {formatTitleCase(member.designation) || 'Faculty Member'}
                        </p>
                        <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-slate-500">
                          <BuildingIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="truncate">
                            {formatDepartmentLabel(member.department) ||
                              'Department not specified'}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="mt-3.5 rounded-lg border border-slate-200/70 bg-slate-50/75 px-3 py-2 ring-1 ring-slate-900/5">
                      <QuotaProgressBar
                        confirmed={member.confirmed_load ?? 0}
                        reserved={member.reserved_load ?? 0}
                        max={member.max_supervision_quota ?? 5}
                        compact
                        showLegend
                      />
                    </div>

                    <p className="mt-3.5 line-clamp-3 text-sm leading-relaxed text-slate-600">
                      {member.biography
                        ? member.biography
                        : 'No biography provided yet.'}
                    </p>

                    <div className="mt-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        Research Interests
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
                      to={`/faculty/${member.id}`}
                      className="inline-flex w-full items-center justify-center rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700"
                    >
                      View Full Profile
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
