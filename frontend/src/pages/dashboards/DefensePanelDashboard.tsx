import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { NOTIFICATIONS_REFRESH_EVENT, fetchRoleDashboard } from '../../api/auth'
import { ApiError } from '../../api/client'
import { fetchDefenses } from '../../api/projects'
import { DashboardLayout } from '../../components/DashboardLayout'
import {
  CalendarIcon,
  CheckCircleIcon,
  ClipboardCheckIcon,
  ShieldCheckIcon,
} from '../../components/icons'
import { ProjectLifecycleBadge } from '../../components/projects/ProjectStatusBadge'
import { getNavItemsForRole } from '../../constants/navForRole'
import { useAuth } from '../../context/useAuth'
import type { RoleDashboardResponse } from '../../types/auth'
import type { DefenseSession } from '../../types/project'
import { formatDepartmentLabel } from '../../utils/profile'

export function DefensePanelDashboard() {
  const { user } = useAuth()
  const [dashboardData, setDashboardData] =
    useState<RoleDashboardResponse | null>(null)
  const [defenses, setDefenses] = useState<DefenseSession[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      fetchRoleDashboard('DEFENSE_PANEL'),
      fetchDefenses(controller.signal).catch(() => ({ defenses: [] })),
    ])
      .then(([dash, defRes]) => {
        if (controller.signal.aborted) return
        setDashboardData(dash)
        setDefenses(defRes.defenses)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load defense panel assignments.',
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

  const activeCount = defenses.filter((d) => d.status !== 'COMPLETED').length
  const pendingMyScoreCount = defenses.filter(
    (d) => d.status !== 'COMPLETED' && !d.my_evaluation,
  ).length
  const completedCount = defenses.filter((d) => d.status === 'COMPLETED').length

  return (
    <DashboardLayout
      pageTitle="Defense Panel Portal"
      breadcrumb="Defense Panel"
      navItems={getNavItemsForRole('DEFENSE_PANEL')}
    >
      <div className="space-y-6">
        <section className="hero-banner-cobalt overflow-hidden rounded-2xl p-6 text-white sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-university-50">
                <ShieldCheckIcon className="h-3.5 w-3.5" />
                Defense Evaluation Chamber
              </span>
              <h2 className="text-2xl font-bold text-white sm:text-3xl">
                Welcome, {user?.first_name} {user?.last_name}
              </h2>
              <p className="max-w-2xl text-sm text-white/85">
                Inspect final team deliverables, record weighted team &amp; individual rubric marks, and finalize senior thesis/capstone evaluations.
              </p>
            </div>
            {dashboardData && (
              <span className="rounded-lg bg-white/15 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-white/20">
                Role Active: {dashboardData.role}
              </span>
            )}
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div
            data-card-tier="leaf"
            className="rounded-2xl border border-slate-200/85 bg-white p-5"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Active Assignments
            </p>
            <p className="mt-1.5 text-2xl font-bold text-charcoal tabular-nums">
              {loading ? '—' : activeCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Scheduled or currently in evaluation
            </p>
          </div>
          <div
            data-card-tier="leaf"
            className="rounded-2xl border border-slate-200/85 bg-white p-5"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Needs Your Rubric
            </p>
            <p className="mt-1.5 text-2xl font-bold text-university-700 tabular-nums">
              {loading ? '—' : pendingMyScoreCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Awaiting your panelist submission
            </p>
          </div>
          <div
            data-card-tier="leaf"
            className="rounded-2xl border border-slate-200/85 bg-white p-5"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Completed Defenses
            </p>
            <p className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">
              {loading ? '—' : completedCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Finalized with grades published
            </p>
          </div>
        </div>

        {/* Assigned Defense Sessions List */}
        <section
          data-card-tier="parent"
          className="rounded-2xl border border-slate-200/85 bg-white p-6 sm:p-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-university-50 text-university-600">
                <ClipboardCheckIcon className="h-4.5 w-4.5" />
              </span>
              <div>
                <h3 className="text-base font-bold text-charcoal">
                  Assigned Thesis &amp; Capstone Defenses
                </h3>
                <p className="text-xs text-slate-500">
                  Open any session to download team deliverables and score rubric criteria
                </p>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {[1, 2].map((slot) => (
                <div
                  key={slot}
                  className="h-36 animate-pulse rounded-xl border border-slate-200 bg-slate-50"
                />
              ))}
            </div>
          ) : defenses.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-cool-grey/60 p-8 text-center text-sm text-slate-500">
              You have not been assigned to any defense panel sessions yet.
            </p>
          ) : (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {defenses.map((d) => (
                <article
                  key={d.id}
                  data-card-tier="leaf"
                  className="info-box-3d flex flex-col justify-between rounded-xl border border-slate-200/85 bg-cool-grey/45 p-5"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ProjectLifecycleBadge
                        status={d.project.status}
                        label={d.status_display}
                      />
                      {d.my_panel_role && (
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            d.my_panel_role === 'CHAIR'
                              ? 'bg-university-600 text-white'
                              : 'bg-white text-university-700 ring-1 ring-slate-200'
                          }`}
                        >
                          {d.my_panel_role}
                        </span>
                      )}
                      <span className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 tabular-nums">
                        {d.evaluations_submitted_count} / {d.panel_members_count} Submitted
                      </span>
                    </div>

                    <h4 className="mt-2.5 text-sm font-bold text-charcoal sm:text-base">
                      {d.project.title}
                    </h4>

                    <p className="mt-1 text-xs text-slate-600">
                      Team:{' '}
                      <strong className="text-charcoal">
                        {d.project.team.name}
                      </strong>{' '}
                      &middot; {formatDepartmentLabel(d.project.department)}
                    </p>

                    <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-500">
                      <CalendarIcon className="h-3.5 w-3.5 text-slate-400" />
                      <span>
                        {new Date(d.scheduled_at).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </span>
                      <span>&middot;</span>
                      <span>{d.location_or_link}</span>
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3">
                    {d.my_evaluation ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        <CheckCircleIcon className="h-4 w-4" />
                        Your Rubric Submitted
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-amber-700">
                        Awaiting Your Evaluation
                      </span>
                    )}

                    <Link
                      to={`/defenses/${d.id}/evaluate`}
                      className="inline-flex items-center rounded-lg bg-university-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-university-700"
                    >
                      {d.status === 'COMPLETED'
                        ? 'View Grades & Summary'
                        : d.my_evaluation
                          ? 'Review / Update Scores'
                          : 'Evaluate Defense'}
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  )
}
