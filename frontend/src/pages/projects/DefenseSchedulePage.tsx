import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { NOTIFICATIONS_REFRESH_EVENT } from '../../api/auth'
import { ApiError } from '../../api/client'
import {
  fetchDefenses,
  fetchMyProject,
  fetchProjectGrades,
} from '../../api/projects'
import { DashboardLayout } from '../../components/DashboardLayout'
import {
  CalendarIcon,
  CheckCircleIcon,
  ExternalLinkIcon,
  FileTextIcon,
  ShieldCheckIcon,
  UsersIcon,
} from '../../components/icons'
import { ProjectGradesBreakdownCard } from '../../components/projects/ProjectGradesBreakdownCard'
import { ProjectLifecycleBadge } from '../../components/projects/ProjectStatusBadge'
import { STUDENT_NAV_ITEMS } from '../../constants/studentNav'
import type {
  DefenseSession,
  DefenseStatus,
  ProjectDetail,
  ProjectGradesSummary,
} from '../../types/project'
import { formatDepartmentLabel } from '../../utils/profile'

const DEFENSE_STATUS_STYLES: Record<DefenseStatus, string> = {
  SCHEDULED: 'bg-cyan-50 text-cyan-800 ring-1 ring-cyan-200',
  IN_EVALUATION: 'bg-fuchsia-50 text-fuchsia-800 ring-1 ring-fuchsia-200',
  COMPLETED: 'bg-emerald-100 text-emerald-900 ring-1 ring-emerald-300',
  CANCELLED: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
}

export function DefenseSchedulePage() {
  const [project, setProject] = useState<ProjectDetail | null>(null)
  const [defense, setDefense] = useState<DefenseSession | null>(null)
  const [grades, setGrades] = useState<ProjectGradesSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      fetchMyProject(controller.signal),
      fetchDefenses(controller.signal).catch(() => ({ defenses: [] })),
    ])
      .then(async ([myProj, defRes]) => {
        if (controller.signal.aborted) return
        const proj = myProj.project
        setProject(proj)
        const matchedDefense =
          (proj
            ? defRes.defenses.find((d) => d.project.id === proj.id)
            : defRes.defenses[0]) ?? null
        setDefense(matchedDefense)
        if (proj) {
          const g = await fetchProjectGrades(proj.id, controller.signal).catch(
            () => null,
          )
          if (!controller.signal.aborted) {
            setGrades(g)
          }
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load defense schedule.',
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

  const isMeetingUrl = Boolean(
    defense?.location_or_link.trim().match(/^https?:\/\//i),
  )

  return (
    <DashboardLayout
      pageTitle="Defense Schedule & Grades"
      breadcrumb="Defense Schedule"
      navItems={STUDENT_NAV_ITEMS}
    >
      <div className="space-y-6">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            <div className="h-44 animate-pulse rounded-2xl bg-slate-200/75" />
            <div className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          </div>
        ) : !defense ? (
          <section
            data-card-tier="leaf"
            className="rounded-2xl border border-slate-200/90 bg-white p-8 text-center sm:p-12"
          >
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-university-50 text-university-600 ring-1 ring-university-600/15">
              <CalendarIcon className="h-6 w-6" />
            </span>
            <h2 className="mt-4 text-lg font-bold text-charcoal sm:text-xl">
              {project?.status === 'FINAL_SUBMITTED'
                ? 'Final Deliverable Submitted — Awaiting Defense Scheduling'
                : 'Defense Session Not Scheduled Yet'}
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
              {!project
                ? 'Form your team under My Team, initialize a project, and work with your faculty advisor before defense scheduling.'
                : project.status === 'FINAL_SUBMITTED'
                  ? `Your final report for "${project.title}" has been submitted. Your department coordinator or administrator will schedule your defense session and assign panelists shortly.`
                  : 'Complete and submit your Final Report milestone so your Coordinator can schedule your defense and assign panel evaluators.'}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/submissions"
                className="inline-flex items-center gap-2 rounded-xl bg-university-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700"
              >
                <FileTextIcon className="h-4 w-4" />
                Open Submissions &amp; Milestones
              </Link>
              <Link
                to="/team"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-charcoal transition hover:bg-university-50 hover:text-university-600"
              >
                <UsersIcon className="h-4 w-4" />
                Go to My Team
              </Link>
            </div>
          </section>
        ) : (
          <div className="space-y-6">
            {/* Scheduled Defense Hero Card */}
            <section className="hero-banner-cobalt overflow-hidden rounded-2xl p-6 text-white sm:p-8">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${DEFENSE_STATUS_STYLES[defense.status]}`}
                    >
                      {defense.status_display}
                    </span>
                    <ProjectLifecycleBadge
                      status={defense.project.status}
                      label={defense.project.status_display}
                    />
                    <span className="rounded-md bg-white/10 px-2.5 py-0.5 text-xs font-medium text-university-50">
                      {formatDepartmentLabel(defense.project.department)} &middot;{' '}
                      {defense.project.academic_term.name}
                    </span>
                  </div>

                  <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                    {defense.project.title}
                  </h2>

                  <p className="text-xs text-white/85">
                    Team:{' '}
                    <strong className="text-white">
                      {defense.project.team.name}
                    </strong>{' '}
                    &middot; Rubric:{' '}
                    <strong className="text-white">{defense.rubric.name}</strong>{' '}
                    ({Number(defense.defense_weight_percentage).toFixed(0)}% weight)
                  </p>
                </div>

                <div className="shrink-0 space-y-1.5 rounded-xl bg-white/10 px-4 py-3 text-xs ring-1 ring-white/15 lg:min-w-64">
                  <p className="font-semibold text-university-50">
                    Scheduled Date &amp; Time
                  </p>
                  <p className="text-sm font-bold text-white">
                    {new Date(defense.scheduled_at).toLocaleString(undefined, {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </p>
                  <p className="pt-1 text-university-50">
                    Venue / Link:{' '}
                    {isMeetingUrl ? (
                      <a
                        href={defense.location_or_link}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-white underline"
                      >
                        Join Session <ExternalLinkIcon className="h-3 w-3" />
                      </a>
                    ) : (
                      <strong className="text-white">
                        {defense.location_or_link}
                      </strong>
                    )}
                  </p>
                </div>
              </div>
            </section>

            {/* Panel Members Card */}
            <section
              data-card-tier="parent"
              className="rounded-2xl border border-slate-200/85 bg-white p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-university-50 text-university-600">
                    <ShieldCheckIcon className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-charcoal">
                      Assigned Defense Evaluation Panel
                    </h3>
                    <p className="text-xs text-slate-500">
                      Panel evaluations submitted:{' '}
                      <strong className="text-charcoal tabular-nums">
                        {defense.evaluations_submitted_count} /{' '}
                        {defense.panel_members_count}
                      </strong>
                    </p>
                  </div>
                </div>
                {defense.notes && (
                  <p className="text-xs text-slate-500 italic">
                    Note: {defense.notes}
                  </p>
                )}
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {defense.panel_members.map((pm) => (
                  <article
                    key={pm.id}
                    data-card-tier="leaf"
                    className="info-box-3d flex items-center justify-between gap-3 rounded-xl border border-slate-200/85 bg-cool-grey/45 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-charcoal">
                          {pm.full_name}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            pm.panel_role === 'CHAIR'
                              ? 'bg-university-600 text-white'
                              : 'bg-white text-slate-700 ring-1 ring-slate-200'
                          }`}
                        >
                          {pm.panel_role_display}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        {pm.evaluator_role_display}
                      </p>
                    </div>
                    {pm.has_submitted ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                        <CheckCircleIcon className="h-3 w-3" />
                        Evaluated
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                        Pending
                      </span>
                    )}
                  </article>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* Full Milestone & Final Defense Rubric Breakdown */}
        {!loading && grades && <ProjectGradesBreakdownCard grades={grades} />}
      </div>
    </DashboardLayout>
  )
}
