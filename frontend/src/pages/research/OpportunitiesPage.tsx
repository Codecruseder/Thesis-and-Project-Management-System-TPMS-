import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError } from '../../api/client'
import {
  deleteStudentOpportunity,
  fetchMyApplications,
  fetchOpenOpportunities,
  fetchReceivedApplications,
  fetchStudentOpportunities,
  setStudentOpportunityStatus,
  withdrawApplication,
} from '../../api/research'
import { DashboardLayout } from '../../components/DashboardLayout'
import { UserAvatar } from '../../components/UserAvatar'
import {
  BookOpenIcon,
  BuildingIcon,
  GraduationCapIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
  UsersIcon,
  XIcon,
} from '../../components/icons'
import { OpportunityApplyModal } from '../../components/research/OpportunityApplyModal'
import {
  OpportunityDeleteConfirmModal,
  OpportunityFormModal,
} from '../../components/research/OpportunityModals'
import { ReceivedApplicationsPanel } from '../../components/research/ReceivedApplicationsPanel'
import { getNavItemsForRole } from '../../constants/navForRole'
import { useAuth } from '../../context/useAuth'
import type {
  OpportunityApplication,
  OpportunityPosterRole,
  OpportunityStatus,
  ResearchOpportunity,
  ResearchOpportunityCounts,
} from '../../types/auth'

type StudentViewTab = 'all' | 'mine' | 'applied' | 'received'

export function OpportunitiesPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const isStudent = user?.role === 'STUDENT'
  const isFaculty = user?.role === 'FACULTY'
  const isAdmin = user?.role === 'ADMIN'
  const navItems = getNavItemsForRole(user?.role)

  const initialTabParam = searchParams.get('tab')
  const [viewMode, setViewMode] = useState<StudentViewTab>(
    initialTabParam === 'mine' ||
      initialTabParam === 'applied' ||
      initialTabParam === 'received'
      ? initialTabParam
      : 'all',
  )
  const [searchInput, setSearchInput] = useState('')
  const [activeSearch, setActiveSearch] = useState('')
  const [selectedDepartment, setSelectedDepartment] = useState('')
  const [posterFilter, setPosterFilter] = useState<'ALL' | OpportunityPosterRole>('ALL')
  const [adminStatusFilter, setAdminStatusFilter] = useState<'ALL' | OpportunityStatus>('ALL')

  const [opportunities, setOpportunities] = useState<ResearchOpportunity[]>([])
  const [myOpportunities, setMyOpportunities] = useState<ResearchOpportunity[]>([])
  const [myApplications, setMyApplications] = useState<OpportunityApplication[]>([])
  const [receivedApplications, setReceivedApplications] = useState<
    OpportunityApplication[]
  >([])
  const [departments, setDepartments] = useState<string[]>([])
  const [counts, setCounts] = useState<ResearchOpportunityCounts | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [retryNonce, setRetryNonce] = useState(0)

  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingOpportunity, setEditingOpportunity] =
    useState<ResearchOpportunity | null>(null)
  const [adminEditingOpportunity, setAdminEditingOpportunity] =
    useState<ResearchOpportunity | null>(null)
  const [adminDeletingOpportunity, setAdminDeletingOpportunity] =
    useState<ResearchOpportunity | null>(null)
  const [applyingOpportunity, setApplyingOpportunity] =
    useState<ResearchOpportunity | null>(null)
  const [togglingId, setTogglingId] = useState<number | null>(null)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [withdrawingId, setWithdrawingId] = useState<number | null>(null)

  const switchViewMode = (nextMode: StudentViewTab) => {
    setViewMode(nextMode)
    setLoading(true)
    if (nextMode === 'all') {
      setSearchParams({})
    } else {
      setSearchParams({ tab: nextMode })
    }
  }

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
    const requests: Promise<void>[] = []

    if (viewMode === 'all') {
      requests.push(
        fetchOpenOpportunities(
          {
            search: activeSearch,
            department: selectedDepartment,
            poster_role: posterFilter,
            ...(isAdmin
              ? {
                  status: adminStatusFilter,
                  include_closed: adminStatusFilter === 'ALL',
                }
              : {}),
          },
          controller.signal,
        ).then((res) => {
          setOpportunities(res.opportunities)
          setDepartments(res.departments)
          setCounts(res.counts ?? null)
        }),
      )
    }

    if (isStudent) {
      requests.push(
        fetchStudentOpportunities(controller.signal).then((items) => {
          setMyOpportunities(items)
        }),
      )
      requests.push(
        fetchMyApplications(controller.signal).then((res) => {
          setMyApplications(res.applications)
        }),
      )
      requests.push(
        fetchReceivedApplications(undefined, controller.signal).then((items) => {
          setReceivedApplications(items)
        }),
      )
    }

    Promise.all(requests)
      .then(() => {
        if (!controller.signal.aborted) {
          setError(null)
        }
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
  }, [
    activeSearch,
    adminStatusFilter,
    isAdmin,
    isStudent,
    posterFilter,
    retryNonce,
    selectedDepartment,
    viewMode,
  ])

  const triggerReload = () => {
    setLoading(true)
    setError(null)
    setRetryNonce((n) => n + 1)
  }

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
    if (activeSearch || selectedDepartment || posterFilter !== 'ALL') {
      setLoading(true)
      setError(null)
      setActiveSearch('')
      setSelectedDepartment('')
      setPosterFilter('ALL')
    }
  }

  const handleToggleStudentStatus = async (opp: ResearchOpportunity) => {
    const nextStatus = opp.status === 'OPEN' ? 'CLOSED' : 'OPEN'
    setTogglingId(opp.id)
    setError(null)
    setSuccessMessage(null)
    try {
      const updated = await setStudentOpportunityStatus(opp.id, nextStatus)
      setSuccessMessage(
        updated.status === 'CLOSED'
          ? `Closed "${updated.title}". It is hidden from open discovery.`
          : `Reopened "${updated.title}". It is now visible in open discovery.`,
      )
      triggerReload()
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to update opportunity status.',
      )
    } finally {
      setTogglingId(null)
    }
  }

  const handleDeleteStudentOpportunity = async (opp: ResearchOpportunity) => {
    setDeletingId(opp.id)
    setError(null)
    setSuccessMessage(null)
    try {
      await deleteStudentOpportunity(opp.id)
      setSuccessMessage(`Removed "${opp.title}".`)
      triggerReload()
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to delete research opportunity.',
      )
    } finally {
      setDeletingId(null)
    }
  }

  const handleWithdraw = async (app: OpportunityApplication) => {
    setWithdrawingId(app.id)
    setError(null)
    setSuccessMessage(null)
    try {
      await withdrawApplication(app.id)
      setSuccessMessage(`Withdrew your application for "${app.opportunity_title}".`)
      triggerReload()
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to withdraw application.',
      )
    } finally {
      setWithdrawingId(null)
    }
  }

  const hasFilters = Boolean(
    activeSearch || selectedDepartment || posterFilter !== 'ALL',
  )
  const visibleItems = viewMode === 'mine' ? myOpportunities : opportunities

  return (
    <DashboardLayout
      pageTitle="Research Opportunities"
      breadcrumb="Explore Research"
      navItems={navItems}
    >
      <div className="space-y-6">
        {/* Search & Filter Header */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
                Faculty &amp; Student Research Topics
              </p>
              <h2 className="text-xl font-bold text-charcoal sm:text-2xl">
                Explore Open Research Opportunities
              </h2>
              <p className="max-w-2xl text-sm text-slate-600">
                Browse thesis and capstone topics published by faculty advisors
                and student proposers. Filter by author role, department, or
                apply directly.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {isStudent && (
                <button
                  type="button"
                  onClick={() => {
                    setSuccessMessage(null)
                    setShowCreateModal(true)
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-university-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700"
                >
                  <PlusIcon className="h-4 w-4" />
                  Post Research Opportunity
                </button>
              )}

              {isFaculty && (
                <Link
                  to="/faculty/opportunities"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-university-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700"
                >
                  Manage My Opportunities
                </Link>
              )}
            </div>
          </div>

          {isStudent && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <div
                className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-cool-grey p-1 text-xs font-semibold"
                role="tablist"
                aria-label="Research view scope"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'all'}
                  onClick={() => switchViewMode('all')}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                    viewMode === 'all'
                      ? 'bg-white text-university-700 shadow-2xs'
                      : 'text-slate-600 hover:text-charcoal'
                  }`}
                >
                  All Open Posts
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'mine'}
                  onClick={() => switchViewMode('mine')}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                    viewMode === 'mine'
                      ? 'bg-white text-university-700 shadow-2xs'
                      : 'text-slate-600 hover:text-charcoal'
                  }`}
                >
                  My Student Posts ({myOpportunities.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'applied'}
                  onClick={() => switchViewMode('applied')}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                    viewMode === 'applied'
                      ? 'bg-white text-university-700 shadow-2xs'
                      : 'text-slate-600 hover:text-charcoal'
                  }`}
                >
                  My Applications ({myApplications.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'received'}
                  onClick={() => switchViewMode('received')}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                    viewMode === 'received'
                      ? 'bg-white text-university-700 shadow-2xs'
                      : 'text-slate-600 hover:text-charcoal'
                  }`}
                >
                  Received ({receivedApplications.length})
                </button>
              </div>
            </div>
          )}

          {viewMode === 'all' && (
            <>
              <form
                onSubmit={handleSearchSubmit}
                className="mt-4 grid gap-3 sm:grid-cols-12"
              >
                <div className="relative sm:col-span-6 lg:col-span-6">
                  <label htmlFor="opportunity-search" className="sr-only">
                    Search opportunities by title, research area, skills, or author name
                  </label>
                  <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="opportunity-search"
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search by title, area, skill, or faculty/student name..."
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

                <div className="sm:col-span-3 lg:col-span-3">
                  <label htmlFor="opportunity-poster-filter" className="sr-only">
                    Filter by poster role
                  </label>
                  <select
                    id="opportunity-poster-filter"
                    value={posterFilter}
                    onChange={(e) => {
                      setLoading(true)
                      setError(null)
                      setPosterFilter(
                        e.target.value as 'ALL' | OpportunityPosterRole,
                      )
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-charcoal focus:border-university-600 focus:outline-none"
                  >
                    <option value="ALL">
                      All Posts{counts ? ` (${counts.all})` : ''}
                    </option>
                    <option value="FACULTY">
                      Faculty Posts{counts ? ` (${counts.faculty})` : ''}
                    </option>
                    <option value="STUDENT">
                      Student Posts{counts ? ` (${counts.student})` : ''}
                    </option>
                  </select>
                </div>

                <div className="sm:col-span-3 lg:col-span-3">
                  <label htmlFor="opportunity-department-filter" className="sr-only">
                    Filter by department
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

              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="flex flex-wrap items-center gap-2"
                    role="group"
                    aria-label="Quick filter by author role"
                  >
                    {(
                      [
                        { key: 'ALL', label: 'All Posts', count: counts?.all },
                        {
                          key: 'FACULTY',
                          label: 'Faculty Posts',
                          count: counts?.faculty,
                        },
                        {
                          key: 'STUDENT',
                          label: 'Student Posts',
                          count: counts?.student,
                        },
                      ] as const
                    ).map((chip) => {
                      const active = posterFilter === chip.key
                      return (
                        <button
                          key={chip.key}
                          type="button"
                          onClick={() => {
                            if (posterFilter !== chip.key) {
                              setLoading(true)
                              setError(null)
                              setPosterFilter(chip.key)
                            }
                          }}
                          className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition ${
                            active
                              ? 'border-university-600 bg-university-600 text-white shadow-2xs'
                              : 'border-slate-200 bg-cool-grey text-slate-700 hover:border-university-300 hover:bg-university-50 hover:text-university-700'
                          }`}
                        >
                          {chip.label}
                          {typeof chip.count === 'number' ? ` (${chip.count})` : ''}
                        </button>
                      )
                    })}
                  </div>

                  {isAdmin && (
                    <div className="flex items-center gap-1.5">
                      <label htmlFor="admin-opp-status" className="text-xs font-medium text-slate-500">
                        Status:
                      </label>
                      <select
                        id="admin-opp-status"
                        value={adminStatusFilter}
                        onChange={(e) => {
                          setLoading(true)
                          setAdminStatusFilter(
                            e.target.value as 'ALL' | OpportunityStatus,
                          )
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-charcoal focus:border-university-600 focus:outline-none"
                      >
                        <option value="ALL">All Statuses</option>
                        <option value="OPEN">Open Only</option>
                        <option value="CLOSED">Closed Only</option>
                      </select>
                    </div>
                  )}
                </div>

                {!loading && !error && (
                  <p className="text-xs font-medium text-slate-500">
                    Showing{' '}
                    <span className="font-semibold text-charcoal">
                      {visibleItems.length}
                    </span>{' '}
                    open {visibleItems.length === 1 ? 'opportunity' : 'opportunities'}
                  </p>
                )}
              </div>
            </>
          )}
        </section>

        {successMessage && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-sm text-emerald-900"
          >
            <span>{successMessage}</span>
            <button
              type="button"
              onClick={() => setSuccessMessage(null)}
              aria-label="Dismiss message"
              className="cursor-pointer rounded p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={triggerReload}
              className="cursor-pointer rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              Retry
            </button>
          </div>
        )}

        {/* My Applications Tab */}
        {isStudent && viewMode === 'applied' && (
          <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
            <h3 className="text-base font-bold text-charcoal">
              My Research &amp; Thesis Applications
            </h3>
            {loading ? (
              <div className="mt-4 space-y-3">
                {[1, 2].map((r) => (
                  <div key={r} className="h-20 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
            ) : myApplications.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-cool-grey/50 p-6 text-center text-sm text-slate-500">
                You have not applied to any research opportunities yet.
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {myApplications.map((app) => (
                  <li
                    key={app.id}
                    className="info-box-3d rounded-xl border border-slate-200/80 bg-cool-grey/50 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <Link
                          to={`/opportunities/${app.opportunity_id}`}
                          className="text-sm font-bold text-university-700 hover:underline"
                        >
                          {app.opportunity_title}
                        </Link>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {app.opportunity_research_area} · Track:{' '}
                          <strong>{app.application_type_display}</strong>
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            app.status === 'ACCEPTED'
                              ? 'bg-emerald-50 text-emerald-700'
                              : app.status === 'REJECTED'
                                ? 'bg-rose-50 text-rose-700'
                                : app.status === 'WITHDRAWN'
                                  ? 'bg-slate-100 text-slate-600'
                                  : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {app.status_display}
                        </span>
                        {app.status === 'PENDING' && (
                          <button
                            type="button"
                            disabled={withdrawingId === app.id}
                            onClick={() => void handleWithdraw(app)}
                            className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                          >
                            Withdraw
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                      {app.cover_message}
                    </p>
                    {app.reviewer_note && (
                      <p className="mt-2 text-xs font-medium text-charcoal">
                        Reviewer response: &ldquo;{app.reviewer_note}&rdquo;
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* Received Applications Tab (for Student-authored topics) */}
        {isStudent && viewMode === 'received' && (
          <ReceivedApplicationsPanel
            applications={receivedApplications}
            loading={loading}
            onResponded={(updated, result) => {
              setReceivedApplications((prev) =>
                prev.map((a) => (a.id === updated.id ? updated : a)),
              )
              if (updated.status === 'ACCEPTED' && result?.team_invite_note) {
                setSuccessMessage(
                  `Accepted ${updated.applicant.full_name}'s application. ${result.team_invite_note}`,
                )
              } else {
                setSuccessMessage(
                  `Marked ${updated.applicant.full_name}'s application as ${updated.status_display}.`,
                )
              }
            }}
          />
        )}

        {/* All Open / My Student Posts Grid */}
        {(viewMode === 'all' || viewMode === 'mine') && (
          <>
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
                  </div>
                ))}
              </div>
            )}

            {!loading && !error && visibleItems.length === 0 && (
              <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-2xs">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-university-50 text-university-600">
                  <BookOpenIcon className="h-6 w-6" />
                </span>
                <h3 className="mt-4 text-base font-semibold text-charcoal">
                  {viewMode === 'mine'
                    ? 'You have not posted any research topics yet'
                    : hasFilters
                      ? 'No matching research opportunities found'
                      : 'No open research opportunities available yet'}
                </h3>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
                  {viewMode === 'mine'
                    ? 'Share your capstone proposal or research interest so teammates and advisors can discover your idea.'
                    : hasFilters
                      ? 'Try adjusting your search keywords or switching the post role/department filters.'
                      : 'Open research topics published by faculty and students will appear here.'}
                </p>
                {viewMode === 'mine' && isStudent ? (
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="mt-4 cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white hover:bg-university-700"
                  >
                    + Post Research Opportunity
                  </button>
                ) : (
                  hasFilters && (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="mt-4 cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white hover:bg-university-700"
                    >
                      Clear search &amp; filters
                    </button>
                  )
                )}
              </section>
            )}

            {!loading && !error && visibleItems.length > 0 && (
              <section
                aria-label="Research opportunities"
                className="grid gap-5 md:grid-cols-2"
              >
                {visibleItems.map((opp) => {
                  const isStudentPost = opp.poster_role === 'STUDENT'
                  const isMyStudentPost =
                    isStudent &&
                    isStudentPost &&
                    opp.student?.user_id === user?.id
                  const canApply = isStudent && !isMyStudentPost && opp.status === 'OPEN'
                  const posterName =
                    opp.poster?.full_name ??
                    opp.faculty?.full_name ??
                    opp.student?.full_name ??
                    'TPMS Member'
                  const posterEmail =
                    opp.poster?.email ??
                    opp.faculty?.email ??
                    opp.student?.email ??
                    ''
                  const posterAvatar =
                    opp.poster?.profile_picture ??
                    opp.faculty?.profile_picture ??
                    opp.student?.profile_picture ??
                    null
                  const posterSubtitle = isStudentPost
                    ? `Student · ${opp.student?.batch_or_semester ? `Batch ${opp.student.batch_or_semester}` : 'Research Proposer'} · ${opp.student?.department || 'Department not set'}`
                    : `${opp.faculty?.designation || 'Faculty'} · ${opp.faculty?.department || 'Department not set'}`

                  return (
                    <article
                      key={opp.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs transition hover:border-university-600/40 hover:shadow-sm"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-university-50 px-2.5 py-1 text-xs font-semibold text-university-600">
                              {opp.research_area}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                isStudentPost
                                  ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                                  : 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                              }`}
                            >
                              {isStudentPost ? (
                                <GraduationCapIcon className="h-3 w-3" />
                              ) : (
                                <BookOpenIcon className="h-3 w-3" />
                              )}
                              {isStudentPost ? 'Student Post' : 'Faculty Post'}
                            </span>
                          </div>

                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              opp.status === 'OPEN'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {opp.status_display}
                          </span>
                        </div>

                        <h3 className="mt-3 text-lg font-bold text-charcoal">
                          {opp.title}
                        </h3>

                        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">
                          {opp.description}
                        </p>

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

                      <div className="mt-5 space-y-4 border-t border-slate-100 pt-4">
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-cool-grey/70 p-3 text-xs">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <UserAvatar
                              src={posterAvatar}
                              fullName={posterName}
                              email={posterEmail}
                              size="xs"
                              shape="circle"
                              tone="navy"
                            />
                            <div className="min-w-0">
                              {!isStudentPost && opp.faculty ? (
                                <Link
                                  to={`/faculty/${opp.faculty.id}`}
                                  className="font-semibold text-university-600 hover:underline"
                                >
                                  {posterName}
                                </Link>
                              ) : opp.student ? (
                                <Link
                                  to={`/students/${opp.student.id}`}
                                  className="font-semibold text-university-600 hover:underline"
                                >
                                  {posterName}
                                </Link>
                              ) : (
                                <p className="font-semibold text-charcoal">
                                  {posterName}
                                </p>
                              )}
                              <p className="mt-0.5 flex items-center gap-1 text-slate-500">
                                <BuildingIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span className="truncate">{posterSubtitle}</span>
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 font-semibold text-charcoal">
                            <UsersIcon className="h-3.5 w-3.5 text-university-600" />
                            <span>
                              Max {opp.max_teams}{' '}
                              {opp.max_teams === 1 ? 'team' : 'teams'}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/opportunities/${opp.id}`}
                            className="inline-flex flex-1 items-center justify-center rounded-lg border border-university-200 bg-university-50 px-3.5 py-2 text-xs font-semibold text-university-700 transition hover:bg-university-100"
                          >
                            View Details
                          </Link>

                          {canApply &&
                            (opp.my_application ? (
                              <span
                                className={`inline-flex items-center rounded-lg px-3.5 py-2 text-xs font-semibold ${
                                  opp.my_application.status === 'ACCEPTED'
                                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                                    : opp.my_application.status === 'REJECTED'
                                      ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                                      : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                                }`}
                              >
                                Applied · {opp.my_application.status_display}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setSuccessMessage(null)
                                  setApplyingOpportunity(opp)
                                }}
                                className="inline-flex flex-1 cursor-pointer items-center justify-center rounded-lg bg-university-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-university-700"
                              >
                                Apply Now
                              </button>
                            ))}

                          {isMyStudentPost && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setSuccessMessage(null)
                                  setEditingOpportunity(opp)
                                }}
                                className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-charcoal transition hover:bg-university-50 hover:text-university-600"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={togglingId === opp.id}
                                onClick={() => void handleToggleStudentStatus(opp)}
                                className={`cursor-pointer rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:opacity-60 ${
                                  opp.status === 'OPEN'
                                    ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                    : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                }`}
                              >
                                {togglingId === opp.id
                                  ? 'Updating...'
                                  : opp.status === 'OPEN'
                                    ? 'Close'
                                    : 'Reopen'}
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === opp.id}
                                onClick={() => void handleDeleteStudentOpportunity(opp)}
                                aria-label={`Delete ${opp.title}`}
                                className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                              >
                                <TrashIcon className="h-4 w-4" />
                              </button>
                            </>
                          )}

                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setSuccessMessage(null)
                                  setAdminEditingOpportunity(opp)
                                }}
                                className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-charcoal transition hover:bg-university-50 hover:text-university-600"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSuccessMessage(null)
                                  setAdminDeletingOpportunity(opp)
                                }}
                                aria-label={`Delete ${opp.title}`}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                              >
                                <TrashIcon className="h-3.5 w-3.5" />
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </article>
                  )
                })}
              </section>
            )}
          </>
        )}
      </div>

      {showCreateModal && (
        <OpportunityFormModal
          mode="create"
          authorRole="STUDENT"
          onClose={() => setShowCreateModal(false)}
          onSaved={(created) => {
            setShowCreateModal(false)
            setSuccessMessage(`Posted student research topic "${created.title}".`)
            triggerReload()
          }}
        />
      )}

      {editingOpportunity && (
        <OpportunityFormModal
          mode="edit"
          authorRole="STUDENT"
          initialOpportunity={editingOpportunity}
          onClose={() => setEditingOpportunity(null)}
          onSaved={(updated) => {
            setEditingOpportunity(null)
            setSuccessMessage(`Updated "${updated.title}".`)
            triggerReload()
          }}
        />
      )}

      {applyingOpportunity && (
        <OpportunityApplyModal
          opportunity={applyingOpportunity}
          onClose={() => setApplyingOpportunity(null)}
          onApplied={(created) => {
            setApplyingOpportunity(null)
            setSuccessMessage(
              `Submitted ${created.application_type_display} application for "${created.opportunity_title}".`,
            )
            triggerReload()
          }}
        />
      )}

      {adminEditingOpportunity && (
        <OpportunityFormModal
          mode="edit"
          authorRole="ADMIN"
          initialOpportunity={adminEditingOpportunity}
          onClose={() => setAdminEditingOpportunity(null)}
          onSaved={(updated) => {
            setAdminEditingOpportunity(null)
            setSuccessMessage(`Updated opportunity "${updated.title}".`)
            triggerReload()
          }}
        />
      )}

      {adminDeletingOpportunity && (
        <OpportunityDeleteConfirmModal
          opportunity={adminDeletingOpportunity}
          onClose={() => setAdminDeletingOpportunity(null)}
          onDeleted={(_, deletedTitle) => {
            setAdminDeletingOpportunity(null)
            setSuccessMessage(`Deleted opportunity "${deletedTitle}".`)
            triggerReload()
          }}
        />
      )}
    </DashboardLayout>
  )
}
