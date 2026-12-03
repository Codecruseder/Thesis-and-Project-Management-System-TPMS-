import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { NOTIFICATIONS_REFRESH_EVENT } from '../../api/auth'
import { ApiError } from '../../api/client'
import {
  fetchDefenseSchedulerOptions,
  fetchDefenses,
  finalizeDefenseSession,
} from '../../api/projects'
import { DashboardLayout } from '../../components/DashboardLayout'
import {
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  ExternalLinkIcon,
  FileTextIcon,
  PlusIcon,
  SearchIcon,
  ShieldCheckIcon,
} from '../../components/icons'
import { ProjectLifecycleBadge } from '../../components/projects/ProjectStatusBadge'
import {
  ScheduleDefenseModal,
  type ScheduleDefenseProjectOption,
} from '../../components/projects/ScheduleDefenseModal'
import { getNavItemsForRole } from '../../constants/navForRole'
import { useAuth } from '../../context/useAuth'
import type {
  DefenseSession,
  DefenseStatus,
  ProjectDetail,
} from '../../types/project'
import { formatDepartmentLabel } from '../../utils/profile'

const DEFENSE_STATUS_STYLES: Record<DefenseStatus, string> = {
  SCHEDULED: 'bg-cyan-50 text-cyan-800 ring-1 ring-cyan-200',
  IN_EVALUATION: 'bg-fuchsia-50 text-fuchsia-800 ring-1 ring-fuchsia-200',
  COMPLETED: 'bg-emerald-100 text-emerald-900 ring-1 ring-emerald-300',
  CANCELLED: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
}

type StatusFilter = 'ALL' | 'SCHEDULED' | 'IN_EVALUATION' | 'COMPLETED'

export function DefenseManagementPage() {
  const { user } = useAuth()
  const role = user?.role

  const [eligibleProjects, setEligibleProjects] = useState<ProjectDetail[]>([])
  const [authorizedDept, setAuthorizedDept] = useState<string | null>(null)
  const [defenses, setDefenses] = useState<DefenseSession[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [finalizingId, setFinalizingId] = useState<number | null>(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [modalProject, setModalProject] =
    useState<ScheduleDefenseProjectOption | null>(null)
  const [modalDefense, setModalDefense] = useState<DefenseSession | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      fetchDefenseSchedulerOptions(controller.signal),
      fetchDefenses(controller.signal),
    ])
      .then(([schedRes, defRes]) => {
        if (controller.signal.aborted) return
        setError(null)
        setAuthorizedDept(schedRes.authorized_department)
        setEligibleProjects(schedRes.eligible_projects)
        setDefenses(defRes.defenses)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load defense schedule data.',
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
  }, [reloadNonce])

  const filteredDefenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return defenses.filter((d) => {
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false
      if (!q) return true
      const panelNames = d.panel_members.map((pm) => pm.full_name).join(' ')
      return (
        d.project.title.toLowerCase().includes(q) ||
        d.project.team.name.toLowerCase().includes(q) ||
        d.location_or_link.toLowerCase().includes(q) ||
        panelNames.toLowerCase().includes(q)
      )
    })
  }, [defenses, statusFilter, searchQuery])

  const scheduledCount = defenses.filter((d) => d.status === 'SCHEDULED').length
  const inEvalCount = defenses.filter((d) => d.status === 'IN_EVALUATION').length
  const completedCount = defenses.filter((d) => d.status === 'COMPLETED').length

  const portalLabel =
    role === 'ADMIN'
      ? 'Admin Portal'
      : role === 'COORDINATOR'
        ? 'Coordinator Portal'
        : 'Faculty Portal'

  const headerBadge =
    role === 'ADMIN'
      ? 'Platform-Wide Defense Control'
      : role === 'COORDINATOR'
        ? authorizedDept
          ? `Coordinator · ${formatDepartmentLabel(authorizedDept)}`
          : 'Department Defense Control'
        : 'Supervisor & Defense Panelist'

  const headerSubtitle =
    role === 'ADMIN'
      ? 'Schedule final defenses across all departments, assign evaluation panels, adjust timings, and publish completed grades.'
      : role === 'COORDINATOR'
        ? `Schedule and coordinate final defense sessions across ${authorizedDept ? formatDepartmentLabel(authorizedDept) : 'your department'}.`
        : 'Schedule defenses for your Final Submitted supervised projects, manage upcoming panel sessions, and evaluate assigned defenses.'

  const openNewScheduleModal = (proj: ScheduleDefenseProjectOption | null) => {
    setBanner(null)
    setError(null)
    setModalDefense(null)
    setModalProject(proj)
    setModalOpen(true)
  }

  const openEditScheduleModal = (defense: DefenseSession) => {
    setBanner(null)
    setError(null)
    setModalProject(null)
    setModalDefense(defense)
    setModalOpen(true)
  }

  const handleFinalize = async (defense: DefenseSession) => {
    setBanner(null)
    setError(null)
    setFinalizingId(defense.id)
    try {
      await finalizeDefenseSession(defense.id)
      setBanner(
        `Finalized "${defense.project.title}"! Project status is now Completed and semester grades are published.`,
      )
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to finalize defense session.',
      )
    } finally {
      setFinalizingId(null)
    }
  }

  return (
    <DashboardLayout
      navItems={getNavItemsForRole(role)}
      breadcrumb={portalLabel}
      pageTitle="Defense Schedule & Oversight"
    >
      <div className="space-y-6">
        {/* Hero Banner */}
        <section
          data-card-tier="parent"
          className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-navy-950 via-navy-900 to-university-800 p-6 text-white sm:p-7"
        >
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-sky-100 ring-1 ring-white/20">
                <CalendarIcon className="h-3.5 w-3.5" />
                {headerBadge}
              </span>
              <h2 className="mt-3 text-xl font-bold tracking-tight sm:text-2xl">
                Final Defense Scheduling &amp; Panel Evaluations
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
                {headerSubtitle}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={eligibleProjects.length === 0}
                onClick={() => openNewScheduleModal(eligibleProjects[0] ?? null)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-navy-950 shadow-sm transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <PlusIcon className="h-4 w-4 text-university-600" />
                Schedule Defense
                {eligibleProjects.length > 0 ? ` (${eligibleProjects.length})` : ''}
              </button>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/15 pt-4 sm:grid-cols-4">
            <div className="rounded-xl bg-white/10 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-sky-100">Ready to Schedule</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums">
                {eligibleProjects.length}
              </p>
            </div>
            <div className="rounded-xl bg-white/10 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-sky-100">Scheduled</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums">{scheduledCount}</p>
            </div>
            <div className="rounded-xl bg-white/10 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-sky-100">In Evaluation</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums">{inEvalCount}</p>
            </div>
            <div className="rounded-xl bg-white/10 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-sky-100">Completed</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums">{completedCount}</p>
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

        {loading ? (
          <div className="space-y-4">
            {[1, 2].map((item) => (
              <div
                key={item}
                className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : (
          <>
            {/* Ready to Schedule Queue */}
            <section
              data-card-tier="parent"
              className="rounded-2xl border border-slate-200/85 bg-white p-6 sm:p-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="text-base font-bold text-charcoal sm:text-lg">
                    Ready for Defense Scheduling
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Projects in Final Submitted status waiting for panel assignment and session booking.
                  </p>
                </div>
                <span className="rounded-full bg-university-50 px-3 py-1 text-xs font-bold text-university-700 tabular-nums">
                  {eligibleProjects.length} Ready
                </span>
              </div>

              {eligibleProjects.length === 0 ? (
                <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50/75 px-5 py-8 text-center">
                  <p className="text-sm font-semibold text-charcoal">
                    No Final Submitted projects waiting right now
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Once a project transitions to Final Submitted after its final deliverable upload, you can schedule its defense from here.
                  </p>
                </div>
              ) : (
                <div className="mt-5 grid gap-4 md:grid-cols-2">
                  {eligibleProjects.map((proj) => (
                    <article
                      key={proj.id}
                      data-card-tier="leaf"
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-university-50 px-2.5 py-0.5 text-[11px] font-semibold text-university-700">
                            {proj.project_type_display}
                          </span>
                          <ProjectLifecycleBadge
                            status={proj.status}
                            label={proj.status_display}
                          />
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                            {formatDepartmentLabel(proj.department)}
                          </span>
                        </div>

                        <h4 className="mt-2.5 text-sm font-bold text-charcoal sm:text-base">
                          {proj.title}
                        </h4>
                        <p className="mt-1 text-xs text-slate-600">
                          Team:{' '}
                          <span className="font-semibold text-charcoal">
                            {proj.team.name}
                          </span>{' '}
                          &middot; {proj.team.members.length} members &middot;{' '}
                          {proj.academic_term.name}
                        </p>
                        {proj.supervisor && (
                          <p className="mt-1 text-xs text-slate-500">
                            Supervisor:{' '}
                            <span className="font-medium text-charcoal">
                              {proj.supervisor.full_name}
                            </span>
                          </p>
                        )}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                        <button
                          type="button"
                          onClick={() => openNewScheduleModal(proj)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-university-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-university-700"
                        >
                          <CalendarIcon className="h-3.5 w-3.5" />
                          Schedule Defense
                        </button>
                        <Link
                          to={`/projects/${proj.id}/submissions`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                        >
                          <FileTextIcon className="h-3.5 w-3.5" />
                          View Submissions
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Scheduled, Active & Completed Defenses */}
            <section
              data-card-tier="parent"
              className="rounded-2xl border border-slate-200/85 bg-white p-6 sm:p-7"
            >
              <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h3 className="text-base font-bold text-charcoal sm:text-lg">
                    Scheduled &amp; Completed Defense Sessions
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Track panel evaluations, update defense logistics, or finalize results.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[220px] flex-1 sm:flex-none">
                    <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search project, team, room, or panelist..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-9 text-xs text-charcoal focus:border-university-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'ALL', label: `All (${defenses.length})` },
                    { id: 'SCHEDULED', label: `Scheduled (${scheduledCount})` },
                    { id: 'IN_EVALUATION', label: `In Evaluation (${inEvalCount})` },
                    { id: 'COMPLETED', label: `Completed (${completedCount})` },
                  ] as { id: StatusFilter; label: string }[]
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFilter(pill.id)}
                    className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                      statusFilter === pill.id
                        ? 'bg-university-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              {filteredDefenses.length === 0 ? (
                <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50/75 px-5 py-10 text-center">
                  <p className="text-sm font-semibold text-charcoal">
                    No defense sessions match the current filter
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Try clearing your search or switching to All sessions.
                  </p>
                </div>
              ) : (
                <div className="mt-5 space-y-4">
                  {filteredDefenses.map((session) => {
                    const canEdit =
                      session.status !== 'COMPLETED' &&
                      session.status !== 'CANCELLED' &&
                      (role === 'ADMIN' ||
                        role === 'COORDINATOR' ||
                        Boolean(session.is_supervisor))

                    const canFinalizeHere =
                      session.status !== 'COMPLETED' &&
                      session.status !== 'CANCELLED' &&
                      session.evaluations_submitted_count > 0 &&
                      (role === 'ADMIN' ||
                        role === 'COORDINATOR' ||
                        session.my_panel_role === 'CHAIR' ||
                        Boolean(session.is_supervisor))

                    const isExternalUrl = /^https?:\/\//i.test(
                      session.location_or_link,
                    )

                    return (
                      <article
                        key={session.id}
                        data-card-tier="leaf"
                        className="rounded-xl border border-slate-200 bg-white p-5"
                      >
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${DEFENSE_STATUS_STYLES[session.status]}`}
                              >
                                {session.status_display}
                              </span>
                              <ProjectLifecycleBadge
                                status={session.project.status}
                                label={session.project.status_display}
                              />
                              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                                {formatDepartmentLabel(session.project.department)}
                              </span>
                              {session.is_supervisor && (
                                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200">
                                  Supervisor
                                </span>
                              )}
                              {session.my_panel_role && (
                                <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800 ring-1 ring-sky-200">
                                  Panel: {session.my_panel_role}
                                </span>
                              )}
                            </div>

                            <h4 className="mt-2.5 text-base font-bold text-charcoal">
                              {session.project.title}
                            </h4>
                            <p className="mt-0.5 text-xs text-slate-600">
                              Team:{' '}
                              <span className="font-semibold text-charcoal">
                                {session.project.team.name}
                              </span>{' '}
                              &middot; Rubric:{' '}
                              <span className="font-medium text-charcoal">
                                {session.rubric.name}
                              </span>{' '}
                              ({Number(session.defense_weight_percentage)}% weight)
                            </p>

                            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
                              <span className="inline-flex items-center gap-1.5">
                                <ClockIcon className="h-3.5 w-3.5 text-university-600" />
                                {new Date(session.scheduled_at).toLocaleString()}
                              </span>
                              {isExternalUrl ? (
                                <a
                                  href={session.location_or_link}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-semibold text-university-600 hover:underline"
                                >
                                  <ExternalLinkIcon className="h-3.5 w-3.5" />
                                  {session.location_or_link}
                                </a>
                              ) : (
                                <span className="font-medium text-charcoal">
                                  Location: {session.location_or_link}
                                </span>
                              )}
                              <span className="font-medium text-slate-700 tabular-nums">
                                Evaluations:{' '}
                                {session.evaluations_submitted_count} /{' '}
                                {session.panel_members_count} submitted
                              </span>
                            </div>

                            {session.notes && (
                              <p className="mt-2 text-xs text-slate-500">
                                Note: {session.notes}
                              </p>
                            )}

                            {/* Panelists Strip */}
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              {session.panel_members.map((pm) => (
                                <span
                                  key={pm.id}
                                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ${
                                    pm.has_submitted
                                      ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
                                      : 'bg-slate-50 text-slate-700 ring-slate-200'
                                  }`}
                                >
                                  {pm.has_submitted && (
                                    <CheckCircleIcon className="h-3 w-3 text-emerald-600" />
                                  )}
                                  <span className="font-semibold">{pm.full_name}</span>
                                  <span className="text-[10px] opacity-80">
                                    ({pm.panel_role_display})
                                  </span>
                                </span>
                              ))}
                            </div>
                          </div>

                          {/* Contextual Actions */}
                          <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-col lg:items-stretch">
                            <Link
                              to={`/defenses/${session.id}/evaluate`}
                              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-university-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-university-700"
                            >
                              {session.is_panel_member && session.status !== 'COMPLETED'
                                ? session.my_evaluation
                                  ? 'Update Evaluation'
                                  : 'Evaluate Defense'
                                : 'Open Defense Chamber'}
                            </Link>

                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditScheduleModal(session)}
                                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-university-200 bg-university-50 px-3.5 py-2 text-xs font-semibold text-university-700 transition hover:bg-university-100"
                              >
                                <CalendarIcon className="h-3.5 w-3.5" />
                                Edit Schedule
                              </button>
                            )}

                            <Link
                              to={`/projects/${session.project.id}/submissions`}
                              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                            >
                              <FileTextIcon className="h-3.5 w-3.5" />
                              Project Workspace
                            </Link>

                            {canFinalizeHere && (
                              <button
                                type="button"
                                disabled={finalizingId === session.id}
                                onClick={() => void handleFinalize(session)}
                                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                <ShieldCheckIcon className="h-3.5 w-3.5" />
                                {finalizingId === session.id
                                  ? 'Finalizing...'
                                  : 'Finalize & Complete'}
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
          </>
        )}
      </div>

      <ScheduleDefenseModal
        open={modalOpen}
        initialProject={modalProject}
        existingDefense={modalDefense}
        onClose={() => setModalOpen(false)}
        onSuccess={(saved, mode) => {
          setModalOpen(false)
          setBanner(
            mode === 'edit'
              ? `Updated defense schedule for "${saved.project.title}".`
              : `Scheduled final defense for "${saved.project.title}" and notified team, panelists, coordinator, and admin.`,
          )
          setReloadNonce((n) => n + 1)
        }}
      />
    </DashboardLayout>
  )
}
