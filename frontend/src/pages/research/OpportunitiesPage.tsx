import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { fetchOpenOpportunities } from '../../api/research'
import { DashboardLayout } from '../../components/DashboardLayout'
import {
  BookOpenIcon,
  BuildingIcon,
  SearchIcon,
  UsersIcon,
  XIcon,
} from '../../components/icons'
import { STUDENT_NAV_ITEMS } from '../../constants/studentNav'
import type { ResearchOpportunity } from '../../types/auth'

export function OpportunitiesPage() {
  const [searchInput, setSearchInput] = useState('')
  const [activeSearch, setActiveSearch] = useState('')
  const [selectedDepartment, setSelectedDepartment] = useState('')

  const [opportunities, setOpportunities] = useState<ResearchOpportunity[]>([])
  const [departments, setDepartments] = useState<string[]>([])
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
    fetchOpenOpportunities(
      { search: activeSearch, department: selectedDepartment },
      controller.signal,
    )
      .then((res) => {
        setOpportunities(res.opportunities)
        setDepartments(res.departments)
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load research opportunities.',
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

  const handleClearFilters = () => {
    setSearchInput('')
    if (activeSearch || selectedDepartment) {
      setLoading(true)
      setError(null)
      setActiveSearch('')
      setSelectedDepartment('')
    }
  }

  const hasFilters = Boolean(activeSearch || selectedDepartment)

  return (
    <DashboardLayout
      pageTitle="Research Opportunities"
      breadcrumb="Explore Research"
      navItems={STUDENT_NAV_ITEMS}
    >
      <div className="space-y-6">
        {/* Search & Filter Header */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
                Faculty Research Topics
              </p>
              <h2 className="text-xl font-bold text-charcoal sm:text-2xl">
                Explore Open Research Opportunities
              </h2>
              <p className="max-w-2xl text-sm text-slate-600">
                Browse active thesis and capstone topics published by faculty
                members. Search by title, research area, required skills, or
                faculty name.
              </p>
            </div>

            {!loading && !error && (
              <p className="shrink-0 text-xs font-medium text-slate-500">
                Showing{' '}
                <span className="font-semibold text-charcoal">
                  {opportunities.length}
                </span>{' '}
                open {opportunities.length === 1 ? 'opportunity' : 'opportunities'}
              </p>
            )}
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="mt-5 grid gap-3 sm:grid-cols-12"
          >
            <div className="relative sm:col-span-7 lg:col-span-8">
              <label htmlFor="opportunity-search" className="sr-only">
                Search opportunities by title, research area, skills, or faculty name
              </label>
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="opportunity-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by title, research area, required skill, or faculty name..."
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
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <XIcon className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="sm:col-span-5 lg:col-span-4">
              <label htmlFor="opportunity-department-filter" className="sr-only">
                Filter by faculty department
              </label>
              <select
                id="opportunity-department-filter"
                value={selectedDepartment}
                onChange={(e) => {
                  setLoading(true)
                  setError(null)
                  setSelectedDepartment(e.target.value)
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              >
                <option value="">All Departments</option>
                {departments.map((dept) => (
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
              onClick={() => {
                setLoading(true)
                setError(null)
                setRetryNonce((n) => n + 1)
              }}
              className="cursor-pointer rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div
            aria-label="Loading research opportunities"
            className="grid gap-5 md:grid-cols-2"
          >
            {[1, 2].map((item) => (
              <div
                key={item}
                className="animate-pulse rounded-xl border border-slate-200 bg-white p-6 shadow-2xs"
              >
                <div className="h-4 w-24 rounded bg-university-50" />
                <div className="mt-3 h-5 w-3/4 rounded bg-slate-200" />
                <div className="mt-3 space-y-2">
                  <div className="h-3 w-full rounded bg-slate-100" />
                  <div className="h-3 w-5/6 rounded bg-slate-100" />
                </div>
                <div className="mt-4 flex gap-2">
                  <div className="h-6 w-20 rounded bg-slate-100" />
                  <div className="h-6 w-20 rounded bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && opportunities.length === 0 && (
          <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-2xs">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-university-50 text-university-600">
              <BookOpenIcon className="h-6 w-6" />
            </span>
            <h3 className="mt-4 text-base font-semibold text-charcoal">
              {hasFilters
                ? 'No matching research opportunities found'
                : 'No open research opportunities available yet'}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
              {hasFilters
                ? 'Try adjusting your search keywords or selecting a different department.'
                : 'Open research topics published by faculty members will appear here.'}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="mt-4 cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white hover:bg-university-700"
              >
                Clear search &amp; filters
              </button>
            )}
          </section>
        )}

        {/* Opportunity Cards Grid */}
        {!loading && !error && opportunities.length > 0 && (
          <section
            aria-label="Open research opportunities"
            className="grid gap-5 md:grid-cols-2"
          >
            {opportunities.map((opp) => (
              <article
                key={opp.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs transition hover:border-university-600/40 hover:shadow-sm"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-md bg-university-50 px-2.5 py-1 text-xs font-semibold text-university-600">
                      {opp.research_area}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                      {opp.status_display}
                    </span>
                  </div>

                  <h3 className="mt-3 text-lg font-bold text-charcoal">
                    {opp.title}
                  </h3>

                  <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">
                    {opp.description}
                  </p>

                  {/* Required Skills */}
                  <div className="mt-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Required Skills
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {opp.required_skills.slice(0, 5).map((skill) => (
                        <span
                          key={skill}
                          className="rounded-md border border-slate-200 bg-cool-grey px-2.5 py-0.5 text-xs font-medium text-charcoal"
                        >
                          {skill}
                        </span>
                      ))}
                      {opp.required_skills.length > 5 && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                          +{opp.required_skills.length - 5} more
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Faculty Info & Footer Actions */}
                <div className="mt-5 space-y-4 border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-cool-grey/70 p-3 text-xs">
                    <div className="min-w-0">
                      <Link
                        to={`/faculty/${opp.faculty.id}`}
                        className="font-semibold text-university-600 hover:underline"
                      >
                        {opp.faculty.full_name}
                      </Link>
                      <p className="mt-0.5 flex items-center gap-1 text-slate-500">
                        <BuildingIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate">
                          {opp.faculty.designation || 'Faculty'} &middot;{' '}
                          {opp.faculty.department || 'Department not set'}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 font-semibold text-charcoal">
                      <UsersIcon className="h-3.5 w-3.5 text-university-600" />
                      <span>
                        Max {opp.max_teams}{' '}
                        {opp.max_teams === 1 ? 'team' : 'teams'}
                      </span>
                    </div>
                  </div>

                  <Link
                    to={`/opportunities/${opp.id}`}
                    className="inline-flex w-full items-center justify-center rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700"
                  >
                    View Opportunity Details
                  </Link>
                </div>
              </article>
            ))}
          </section>
        )}
      </div>
    </DashboardLayout>
  )
}
