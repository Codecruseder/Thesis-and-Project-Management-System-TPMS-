import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  NOTIFICATIONS_REFRESH_EVENT,
  fetchRoleDashboard,
} from '../../api/auth'
import { fetchCoordinatorPendingAssignments } from '../../api/projects'
import { DashboardLayout } from '../../components/DashboardLayout'
import { AcademicCalendarCard } from '../../components/projects/AcademicCalendarCard'
import { CoordinatorApprovalQueue } from '../../components/projects/CoordinatorApprovalQueue'
import { DefenseSchedulerPanel } from '../../components/projects/DefenseSchedulerPanel'
import { MilestoneTemplatesManager } from '../../components/projects/MilestoneTemplatesManager'
import { RubricsManager } from '../../components/projects/RubricsManager'
import { CalendarIcon, UsersIcon } from '../../components/icons'
import { getStaffNavItems } from '../../constants/staffNav'
import { useAuth } from '../../context/useAuth'
import type { AcademicTerm, SupervisionRequest } from '../../types/project'

type CoordinatorTab = 'overview' | 'templates' | 'rubrics' | 'defenses'

export function CoordinatorDashboard() {
  const { user } = useAuth()
  const authorizedDepartment =
    user?.coordinator_profile?.department?.trim() || null
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const activeTab: CoordinatorTab =
    tabParam === 'templates' ||
    tabParam === 'rubrics' ||
    tabParam === 'defenses'
      ? tabParam
      : 'overview'

  const switchTab = (next: CoordinatorTab) => {
    if (next === 'overview') {
      setSearchParams({})
    } else {
      setSearchParams({ tab: next })
    }
  }

  const [pendingAssignments, setPendingAssignments] = useState<
    SupervisionRequest[]
  >([])
  const [activeTerm, setActiveTerm] = useState<AcademicTerm | null>(null)
  const [queueLoading, setQueueLoading] = useState(true)
  const [reloadNonce, setReloadNonce] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      fetchRoleDashboard('COORDINATOR'),
      fetchCoordinatorPendingAssignments(controller.signal).catch(() => null),
    ])
      .then(([, queueData]) => {
        if (controller.signal.aborted) return
        if (queueData) {
          setPendingAssignments(queueData.pending_assignments)
          setActiveTerm(queueData.active_term)
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to verify coordinator dashboard permissions.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setQueueLoading(false)
        }
      })
    return () => {
      controller.abort()
    }
  }, [reloadNonce])

  useEffect(() => {
    const handleRefresh = () => {
      setReloadNonce((n) => n + 1)
    }
    window.addEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
    window.addEventListener('focus', handleRefresh)
    return () => {
      window.removeEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
      window.removeEventListener('focus', handleRefresh)
    }
  }, [])

  return (
    <DashboardLayout
      pageTitle="Coordinator Dashboard"
      breadcrumb="Coordinator Portal"
      navItems={getStaffNavItems('COORDINATOR')}
    >
      <div className="space-y-6">
        <section className="hero-banner-cobalt overflow-hidden rounded-2xl p-6 text-white sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2">
              <span className="inline-flex rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-university-50">
                {authorizedDepartment
                  ? `Department: ${authorizedDepartment}`
                  : 'Department Unassigned'}
              </span>
              <h2 className="text-2xl font-bold text-white sm:text-3xl">
                Welcome back, {user?.first_name} {user?.last_name}
              </h2>
              <p className="max-w-2xl text-sm text-white/85">
                Oversee capstone operations and manage faculty accounts within
                your authorized academic department.
              </p>
            </div>
            <Link
              to="/faculty-management"
              className="rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-navy-950 shadow-xs transition hover:bg-university-50"
            >
              Open Faculty Management
            </Link>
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

        <div
          className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold shadow-2xs"
          role="tablist"
          aria-label="Coordinator dashboard sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'overview'}
            onClick={() => switchTab('overview')}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 transition ${
              activeTab === 'overview'
                ? 'bg-university-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-cool-grey hover:text-charcoal'
            }`}
          >
            <span>Overview &amp; Approvals</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                activeTab === 'overview'
                  ? 'bg-white/20 text-white'
                  : 'bg-university-50 text-university-700'
              }`}
            >
              {pendingAssignments.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'templates'}
            onClick={() => switchTab('templates')}
            className={`cursor-pointer rounded-lg px-4 py-2 transition ${
              activeTab === 'templates'
                ? 'bg-university-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-cool-grey hover:text-charcoal'
            }`}
          >
            Milestone Templates
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'rubrics'}
            onClick={() => switchTab('rubrics')}
            className={`cursor-pointer rounded-lg px-4 py-2 transition ${
              activeTab === 'rubrics'
                ? 'bg-university-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-cool-grey hover:text-charcoal'
            }`}
          >
            Rubric Builder
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'defenses'}
            onClick={() => switchTab('defenses')}
            className={`cursor-pointer rounded-lg px-4 py-2 transition ${
              activeTab === 'defenses'
                ? 'bg-university-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-cool-grey hover:text-charcoal'
            }`}
          >
            Defense Scheduler
          </button>
        </div>

        {activeTab === 'templates' ? (
          <MilestoneTemplatesManager authorizedDepartment={authorizedDepartment} />
        ) : activeTab === 'rubrics' ? (
          <RubricsManager authorizedDepartment={authorizedDepartment} />
        ) : activeTab === 'defenses' ? (
          <DefenseSchedulerPanel authorizedDepartment={authorizedDepartment} />
        ) : (
          <>
            <CoordinatorApprovalQueue
              pendingAssignments={pendingAssignments}
              authorizedDepartment={authorizedDepartment}
              activeTermName={activeTerm?.name}
              loading={queueLoading}
              onQueueChanged={() => {
                setReloadNonce((n) => n + 1)
              }}
            />

            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              <section
                data-card-tier="leaf"
                className="dashboard-card-surface flex flex-col justify-between rounded-2xl border border-university-200/75 p-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-charcoal">
                      Department Faculty Management
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {authorizedDepartment
                        ? `Add, edit, and manage faculty accounts in ${authorizedDepartment}.`
                        : 'An administrator must assign your department in Django Admin before you can manage faculty.'}
                    </p>
                  </div>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-university-50 text-university-600">
                    <UsersIcon className="h-5 w-5" />
                  </span>
                </div>
                <div className="mt-4">
                  <Link
                    to="/faculty-management"
                    className="inline-flex rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700"
                  >
                    Manage Faculty
                  </Link>
                </div>
              </section>

              <section
                data-card-tier="leaf"
                className="dashboard-card-surface flex flex-col justify-between rounded-2xl border border-university-200/75 p-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-charcoal">
                      Defense Scheduling
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {authorizedDepartment
                        ? `Schedule final defenses, assign evaluation panels, and finalize grades in ${authorizedDepartment}.`
                        : 'Schedule final defenses, assign evaluation panels, and finalize completed project grades.'}
                    </p>
                  </div>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-university-50 text-university-600">
                    <CalendarIcon className="h-5 w-5" />
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Link
                    to="/coordinator/defenses"
                    className="inline-flex rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700"
                  >
                    Open Defense Schedule
                  </Link>
                </div>
              </section>

              <AcademicCalendarCard
                activeTerm={activeTerm}
                onOpenTemplatesTab={() => switchTab('templates')}
                schedulePath="/coordinator/defenses"
              />
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  )
}
