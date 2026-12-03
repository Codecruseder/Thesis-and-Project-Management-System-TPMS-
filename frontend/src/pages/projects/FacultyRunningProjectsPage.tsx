import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { NOTIFICATIONS_REFRESH_EVENT } from '../../api/auth'
import { ApiError } from '../../api/client'
import {
  facultyConfirmSupervisionAssignment,
  fetchFacultyRunningProjects,
} from '../../api/projects'
import { DashboardLayout } from '../../components/DashboardLayout'
import {
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  ClipboardCheckIcon,
  FileTextIcon,
  SearchIcon,
  UsersIcon,
} from '../../components/icons'
import {
  FacultyQuotaBadge,
  ProjectLifecycleBadge,
} from '../../components/projects/ProjectStatusBadge'
import { QuotaProgressBar } from '../../components/projects/QuotaProgressBar'
import {
  ScheduleDefenseModal,
  type ScheduleDefenseProjectOption,
} from '../../components/projects/ScheduleDefenseModal'
import { getFacultyNavItems } from '../../constants/facultyNav'
import type {
  FacultyRunningSummary,
  SupervisedProjectItem,
  SupervisionFacultySummary,
} from '../../types/project'
import { formatDepartmentLabel } from '../../utils/profile'

type RunningStatusFilter =
  | 'ALL'
  | 'IN_PROGRESS'
  | 'NEEDS_REVIEW'
  | 'FINAL_SUBMITTED'
  | 'DEFENSE_SCHEDULED,DEFENSE_EVALUATION'
  | 'COMPLETED'

export function FacultyRunningProjectsPage() {
  const [projects, setProjects] = useState<SupervisedProjectItem[]>([])
  const [quota, setQuota] = useState<SupervisionFacultySummary | null>(null)
  const [summary, setSummary] = useState<FacultyRunningSummary | null>(null)
  const [activeTermName, setActiveTermName] = useState<string | null>(null)

  const [statusFilter, setStatusFilter] = useState<RunningStatusFilter>('ALL')
  const [searchInput, setSearchInput] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [confirmingRequestId, setConfirmingRequestId] = useState<number | null>(
    null,
  )
  const [reloadNonce, setReloadNonce] = useState(0)

  const [scheduleProject, setScheduleProject] =
    useState<ScheduleDefenseProjectOption | null>(null)
  const [scheduleOpen, setScheduleOpen] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim())
    }, 220)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    const controller = new AbortController()

    fetchFacultyRunningProjects(
      {
        status: statusFilter,
        q: debouncedQuery,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return
        setError(null)
        setQuota(res.quota)
        setSummary(res.summary ?? null)
        setActiveTermName(res.active_term?.name ?? null)
        setProjects(res.supervised_projects)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load running supervised projects.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    const handleRefresh = () => setReloadNonce((n) => n + 1)
    window.addEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
    return () => {
      controller.abort()
      window.removeEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
    }
  }, [statusFilter, debouncedQuery, reloadNonce])

  const handleConfirmReserved = async (
    requestId: number,
    projectTitle: string,
  ) => {
    setConfirmingRequestId(requestId)
    setError(null)
    setBanner(null)
    try {
      await facultyConfirmSupervisionAssignment(requestId)
      setBanner(
        `Confirmed supervision assignment for "${projectTitle}". Milestone workspace is now active.`,
      )
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to confirm supervision assignment.',
      )
    } finally {
      setConfirmingRequestId(null)
    }
  }

  const navBadgeCount = summary?.total_count ?? (loading ? undefined : projects.length)

  return (
    <DashboardLayout
      navItems={getFacultyNavItems(navBadgeCount)}
      breadcrumb="Faculty Portal"
      pageTitle="Running Projects Hub"
    >
      <div className="space-y-6">
        {/* Top Summary & Quota Strip */}
        <section
          data-card-tier="parent"
          className="rounded-2xl border border-slate-200/85 bg-white p-6 sm:p-7"
        >
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-university-50 px-3 py-1 text-xs font-semibold text-university-700 ring-1 ring-university-200">
                  <ClipboardCheckIcon className="h-3.5 w-3.5" />
                  Faculty Supervision Workspace
                </span>
                {activeTermName && (
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                    {activeTermName}
                  </span>
                )}
              </div>
              <h2 className="mt-2.5 text-xl font-bold tracking-tight text-charcoal sm:text-2xl">
                Running Supervised Projects
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Inspect all active and reserved student teams, review submitted milestones, grade rubrics, reply in feedback threads, and schedule final defenses.
              </p>
            </div>

            {quota && (
              <div
                data-card-tier="leaf"
                className="w-full rounded-xl border border-slate-200/90 bg-cool-grey/60 p-4 lg:w-80"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Live Quota Usage
                  </span>
                  <FacultyQuotaBadge
                    availableSlots={quota.available_slots}
                    maxQuota={quota.max_supervision_quota}
                    confirmedLoad={quota.confirmed_load}
                    reservedLoad={quota.reserved_load}
                    usedSlots={quota.used_slots}
                  />
                </div>
                <QuotaProgressBar
                  confirmed={quota.confirmed_load}
                  reserved={quota.reserved_load}
                  max={quota.max_supervision_quota}
                  showLegend
                  className="mt-3"
                />
              </div>
            )}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-5 sm:grid-cols-4">
            <div
              data-card-tier="leaf"
              className="rounded-xl border border-slate-200/80 bg-cool-grey/45 px-4 py-3"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Active Supervisions
              </p>
              <p className="mt-1 text-2xl font-bold text-charcoal tabular-nums">
                {summary?.confirmed_count ?? 0}
              </p>
            </div>
            <div
              data-card-tier="leaf"
              className="rounded-xl border border-indigo-100 bg-indigo-50/50 px-4 py-3"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                Needs Milestone Review
              </p>
              <p className="mt-1 text-2xl font-bold text-indigo-900 tabular-nums">
                {summary?.needs_review_count ?? 0}
              </p>
            </div>
            <div
              data-card-tier="leaf"
              className="rounded-xl border border-violet-100 bg-violet-50/50 px-4 py-3"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-violet-700">
                Ready for Defense
              </p>
              <p className="mt-1 text-2xl font-bold text-violet-900 tabular-nums">
                {summary?.final_submitted_count ?? 0}
              </p>
            </div>
            <div
              data-card-tier="leaf"
              className="rounded-xl border border-emerald-100 bg-emerald-50/50 px-4 py-3"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                Defense / Completed
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-900 tabular-nums">
                {(summary?.defense_scheduled_count ?? 0) +
                  (summary?.completed_count ?? 0)}
              </p>
            </div>
          </div>
        </section>

        {banner && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800"
          >
            {banner}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
          >
            {error}
          </div>
        )}

        {/* Search + Filter Controls + Project List */}
        <section
          data-card-tier="parent"
          className="rounded-2xl border border-slate-200/85 bg-white p-6 sm:p-7"
        >
          <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative min-w-[260px] flex-1 lg:max-w-md">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search project title, team name, student name, or student ID..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3.5 pl-10 text-xs text-charcoal focus:border-university-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/faculty/defenses"
                className="inline-flex items-center gap-1.5 rounded-xl border border-university-200 bg-university-50 px-3.5 py-2 text-xs font-semibold text-university-700 transition hover:bg-university-100"
              >
                <CalendarIcon className="h-3.5 w-3.5" />
                Defense Schedule
              </Link>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'ALL', label: `All (${summary?.total_count ?? 0})` },
                { id: 'IN_PROGRESS', label: 'In Progress' },
                {
                  id: 'NEEDS_REVIEW',
                  label: `Needs Review (${summary?.needs_review_count ?? 0})`,
                },
                {
                  id: 'FINAL_SUBMITTED',
                  label: `Final Submitted (${summary?.final_submitted_count ?? 0})`,
                },
                {
                  id: 'DEFENSE_SCHEDULED,DEFENSE_EVALUATION',
                  label: `Defense Scheduled (${summary?.defense_scheduled_count ?? 0})`,
                },
                {
                  id: 'COMPLETED',
                  label: `Completed (${summary?.completed_count ?? 0})`,
                },
              ] as { id: RunningStatusFilter; label: string }[]
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === pill.id
                    ? 'bg-university-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {[1, 2].map((slot) => (
                <div
                  key={slot}
                  className="h-56 animate-pulse rounded-xl border border-slate-200 bg-slate-50"
                />
              ))}
            </div>
          ) : projects.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-cool-grey/60 px-6 py-12 text-center">
              <p className="text-sm font-bold text-charcoal">
                No supervised projects found
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {debouncedQuery || statusFilter !== 'ALL'
                  ? 'Try adjusting your status filter or clearing the search box.'
                  : 'Accepted or confirmed teams from Research Opportunities and Supervision Requests will appear here.'}
              </p>
            </div>
          ) : (
            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              {projects.map((item) => {
                const ms = item.milestone_summary ?? {
                  total_count: 0,
                  approved_count: 0,
                  pending_review_count: 0,
                  latest_submission_at: null,
                }
                const pct =
                  ms.total_count > 0
                    ? Math.round((ms.approved_count / ms.total_count) * 100)
                    : 0

                return (
                  <article
                    key={item.id}
                    data-card-tier="leaf"
                    className="info-box-3d flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-cool-grey/40 p-5 sm:p-6"
                  >
                    <div>
                      {/* Badges */}
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            item.supervision_state === 'CONFIRMED'
                              ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                              : 'bg-sky-50 text-sky-800 ring-1 ring-sky-200'
                          }`}
                        >
                          {item.supervision_state === 'CONFIRMED'
                            ? 'Confirmed Supervisor'
                            : 'Awaiting Coordinator Approval'}
                        </span>
                        <span className="rounded-md bg-university-50 px-2 py-0.5 text-[11px] font-semibold text-university-700">
                          {item.project.project_type_display}
                        </span>
                        <ProjectLifecycleBadge
                          status={item.project.status}
                          label={item.project.status_display}
                        />
                        {ms.pending_review_count > 0 && (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900 ring-1 ring-amber-200">
                            {ms.pending_review_count} Pending Review
                          </span>
                        )}
                      </div>

                      {/* Title + Problem Summary */}
                      <h3 className="mt-3 text-base font-bold text-charcoal sm:text-lg">
                        {item.project.title}
                      </h3>
                      {item.project.problem_summary && (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                          {item.project.problem_summary}
                        </p>
                      )}

                      <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-600">
                        <UsersIcon className="h-3.5 w-3.5 text-university-600" />
                        <span>
                          Team:{' '}
                          <strong className="text-charcoal">
                            {item.team.name}
                          </strong>{' '}
                          &middot; {formatDepartmentLabel(item.project.department)}{' '}
                          &middot; {item.project.academic_term_name}
                        </span>
                      </p>

                      {/* Team Members */}
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {item.team.members.map((m) => (
                          <Link
                            key={m.id}
                            to={`/students/${m.student.id}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-charcoal transition hover:border-university-300 hover:text-university-700"
                          >
                            <span>{m.student.full_name}</span>
                            <span className="font-mono text-[10px] text-slate-500">
                              {m.student.student_id}
                            </span>
                            {m.student.batch_or_semester && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                {m.student.batch_or_semester}
                              </span>
                            )}
                          </Link>
                        ))}
                      </div>

                      {/* Milestone Progress Strip */}
                      <div className="mt-4 rounded-xl border border-slate-200/85 bg-white p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-charcoal">
                            Milestone Progress: {ms.approved_count} / {ms.total_count}{' '}
                            Approved
                          </span>
                          <span className="font-bold text-university-700 tabular-nums">
                            {pct}%
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-university-600 transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                          <ClockIcon className="h-3.5 w-3.5 text-slate-400" />
                          {ms.latest_submission_at
                            ? `Latest upload: ${new Date(ms.latest_submission_at).toLocaleString()}`
                            : 'No deliverables uploaded yet'}
                        </p>
                      </div>

                      {/* Defense Banner / Callout */}
                      {item.defense_session ? (
                        <div className="mt-3 rounded-xl border border-cyan-200 bg-cyan-50/70 px-3.5 py-2.5 text-xs text-cyan-950">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold">
                              Defense {item.defense_session.status_display}:{' '}
                              {new Date(
                                item.defense_session.scheduled_at,
                              ).toLocaleString()}
                            </span>
                            <span className="font-semibold tabular-nums">
                              {item.defense_session.submitted_evaluations_count}/
                              {item.defense_session.panel_count} evals
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-cyan-800">
                            {item.defense_session.location_or_link}
                          </p>
                        </div>
                      ) : item.can_schedule_defense ? (
                        <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50/80 px-3.5 py-2.5 text-xs font-medium text-violet-900">
                          Final deliverable submitted — ready for final defense scheduling.
                        </div>
                      ) : null}
                    </div>

                    {/* Footer Actions */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/75 pt-3.5">
                      <span className="text-[11px] text-slate-500">
                        {item.confirmed_by_name
                          ? `Confirmed by ${item.confirmed_by_name}`
                          : item.faculty_note
                            ? `Note: ${item.faculty_note}`
                            : 'Pending coordinator confirmation'}
                      </span>

                      <div className="flex flex-wrap items-center gap-2">
                        {item.supervision_state === 'CONFIRMED' && (
                          <Link
                            to={`/projects/${item.project.id}/submissions`}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-university-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-university-700"
                          >
                            <FileTextIcon className="h-3.5 w-3.5" />
                            Open Project Workspace
                          </Link>
                        )}

                        {item.can_schedule_defense && (
                          <button
                            type="button"
                            onClick={() => {
                              setScheduleProject({
                                id: item.project.id,
                                title: item.project.title,
                                department: item.project.department,
                                project_type_display:
                                  item.project.project_type_display,
                                team: {
                                  id: item.team.id,
                                  name: item.team.name,
                                },
                              })
                              setScheduleOpen(true)
                            }}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
                          >
                            <CalendarIcon className="h-3.5 w-3.5" />
                            Schedule Defense
                          </button>
                        )}

                        {item.defense_session && (
                          <Link
                            to={`/defenses/${item.defense_session.id}/evaluate`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-university-200 bg-white px-3.5 py-2 text-xs font-semibold text-university-700 transition hover:bg-university-50"
                          >
                            View Defense
                          </Link>
                        )}

                        {item.supervision_state === 'PENDING_COORDINATOR' &&
                          item.supervision_request_id && (
                            <button
                              type="button"
                              disabled={
                                confirmingRequestId ===
                                item.supervision_request_id
                              }
                              onClick={() =>
                                void handleConfirmReserved(
                                  item.supervision_request_id!,
                                  item.project.title,
                                )
                              }
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                            >
                              <CheckCircleIcon className="h-3.5 w-3.5" />
                              {confirmingRequestId === item.supervision_request_id
                                ? 'Confirming...'
                                : 'Confirm Assignment'}
                            </button>
                          )}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </div>

      <ScheduleDefenseModal
        open={scheduleOpen}
        initialProject={scheduleProject}
        onClose={() => setScheduleOpen(false)}
        onSuccess={(saved) => {
          setScheduleOpen(false)
          setBanner(
            `Defense scheduled for "${saved.project.title}" and notifications sent.`,
          )
          setReloadNonce((n) => n + 1)
        }}
      />
    </DashboardLayout>
  )
}
