import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchRoleDashboard } from '../../api/auth'
import { DashboardLayout } from '../../components/DashboardLayout'
import {
  BookOpenIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClipboardCheckIcon,
  ClockIcon,
  FileTextIcon,
  MessageSquareIcon,
  TrendingUpIcon,
  UserCheckIcon,
  UsersIcon,
} from '../../components/icons'
import { STUDENT_NAV_ITEMS } from '../../constants/studentNav'
import { useAuth } from '../../context/useAuth'
import type { RoleDashboardResponse } from '../../types/auth'

const QUICK_ACTIONS = [
  {
    id: 'browse-faculty',
    title: 'Browse Faculty',
    description: 'Search faculty advisors by name, department, and research interests.',
    to: '/faculty',
    icon: <BookOpenIcon className="h-5 w-5" />,
  },
  {
    id: 'explore-research',
    title: 'Explore Research Opportunities',
    description: 'Browse open faculty thesis topics, skills, and team capacities.',
    to: '/opportunities',
    icon: <GraduationCapBadgeIcon />,
  },
  {
    id: 'manage-team',
    title: 'Manage Team',
    description: 'Create a capstone group or respond to peer invitations.',
    icon: <UsersIcon className="h-5 w-5" />,
  },
  {
    id: 'submit-proposal',
    title: 'Submit Proposal',
    description: 'Upload project proposals and milestone deliverables.',
    icon: <FileTextIcon className="h-5 w-5" />,
  },
]

function GraduationCapBadgeIcon() {
  return <TrendingUpIcon className="h-5 w-5" />
}

function formatDate(isoString: string | undefined): string {
  if (!isoString) return '—'
  return new Date(isoString).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function StudentDashboard() {
  const { user } = useAuth()
  const profile = user?.student_profile ?? null

  const [dashboardData, setDashboardData] =
    useState<RoleDashboardResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    fetchRoleDashboard('STUDENT')
      .then((data) => {
        if (active) setDashboardData(data)
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to verify student dashboard permissions with the backend.',
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const stats = [
    {
      label: 'Team Status',
      value: 'Not Formed',
      helper: 'Team formation module upcoming',
      icon: <UsersIcon className="h-5 w-5 text-university-600" />,
    },
    {
      label: 'Supervisor Status',
      value: 'Unassigned',
      helper: 'Faculty discovery module upcoming',
      icon: <UserCheckIcon className="h-5 w-5 text-university-600" />,
    },
    {
      label: 'Project Progress',
      value: 'Not Started',
      helper: 'Profile verified · milestones upcoming',
      icon: <TrendingUpIcon className="h-5 w-5 text-university-600" />,
    },
    {
      label: 'Pending Submissions',
      value: '0',
      helper: 'No active submission windows',
      icon: <ClipboardCheckIcon className="h-5 w-5 text-university-600" />,
    },
  ]

  const lifecycleStages = [
    {
      title: 'Account & Academic Profile Setup',
      detail: profile
        ? `Registered as ${profile.student_id} (${profile.department})`
        : 'Student account active',
      status: 'completed' as const,
    },
    {
      title:
        dashboardData?.upcoming_modules[0] ??
        'Capstone team creation & invitations',
      detail: 'Form a student team once the team module is enabled.',
      status: 'upcoming' as const,
    },
    {
      title:
        dashboardData?.upcoming_modules[1] ??
        'Faculty advisor discovery & supervision requests',
      detail: 'Browse faculty profiles and send a supervision request.',
      status: 'upcoming' as const,
    },
    {
      title:
        dashboardData?.upcoming_modules[2] ??
        'Proposal & milestone document submissions',
      detail: 'Submit proposals, progress reports, and final thesis files.',
      status: 'upcoming' as const,
    },
    {
      title: 'Defense Panel Scheduling & Evaluation',
      detail: 'Present your completed work to the assigned defense panel.',
      status: 'upcoming' as const,
    },
  ]

  const recentActivity = [
    ...(dashboardData
      ? [
          {
            id: 'rbac',
            title: `Session verified (${dashboardData.role})`,
            meta: 'Active session authenticated with Django backend',
          },
        ]
      : []),
    ...(profile && profile.updated_at !== profile.created_at
      ? [
          {
            id: 'profile-updated',
            title: 'Student profile updated',
            meta: formatDate(profile.updated_at),
          },
        ]
      : []),
    ...(user?.date_joined
      ? [
          {
            id: 'joined',
            title: 'Student account registered',
            meta: formatDate(user.date_joined),
          },
        ]
      : []),
  ]

  return (
    <DashboardLayout
      pageTitle="Student Dashboard"
      breadcrumb="Student Portal"
      navItems={STUDENT_NAV_ITEMS}
    >
      <div className="space-y-6">
        {/* Welcome Banner */}
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-navy-950 via-navy-900 to-university-600 p-6 text-white shadow-sm sm:p-8">
          {/* Subtle decorative geometry */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 -right-12 h-48 w-48 rounded-full bg-white/5"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-12 -bottom-16 h-40 w-40 rounded-full border border-white/10"
          />

          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-university-50">
                <span>Student Workspace</span>
                {profile?.batch_or_semester && (
                  <>
                    <span aria-hidden="true">&middot;</span>
                    <span>{profile.batch_or_semester}</span>
                  </>
                )}
              </div>

              <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Welcome back, {user?.first_name} {user?.last_name}
              </h2>

              <p className="max-w-2xl text-sm leading-relaxed text-white/85">
                {profile
                  ? `${profile.department} · Student ID ${profile.student_id}. Manage your academic profile and prepare for upcoming capstone team, supervision, and submission milestones.`
                  : 'Manage your academic profile and track upcoming capstone milestones.'}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <Link
                to="/profile"
                className="rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-navy-950 shadow-xs transition hover:bg-university-50"
              >
                Edit Profile
              </Link>
            </div>
          </div>
        </section>

        {/* Backend RBAC / Error Feedback */}
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        {/* Dashboard Statistics */}
        <section aria-label="Dashboard statistics">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {stats.map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-2xs transition hover:border-university-600/30 hover:shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {stat.label}
                    </p>
                    <p className="mt-2 text-xl font-bold text-charcoal">
                      {stat.value}
                    </p>
                  </div>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-university-50">
                    {stat.icon}
                  </span>
                </div>
                <p className="mt-3 text-xs text-slate-500">{stat.helper}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Main Content Grid */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Primary Column */}
          <div className="space-y-6 lg:col-span-8">
            {/* Current Project Overview + Student Record */}
            <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-semibold text-charcoal">
                    Current Project Overview
                  </h2>
                  <p className="text-xs text-slate-500">
                    Academic record and active capstone assignment status
                  </p>
                </div>

                <span className="inline-flex items-center gap-1.5 rounded-md bg-university-50 px-2.5 py-1 text-xs font-medium text-university-600">
                  {loading
                    ? 'Verifying role...'
                    : dashboardData
                      ? `RBAC Active: ${dashboardData.role}`
                      : 'Session Check'}
                </span>
              </div>

              {profile ? (
                <dl className="mt-4 grid gap-4 rounded-lg border border-slate-100 bg-cool-grey p-4 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-xs font-medium text-slate-500">
                      Student ID
                    </dt>
                    <dd className="mt-0.5 font-semibold text-charcoal">
                      {profile.student_id}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">
                      Department
                    </dt>
                    <dd className="mt-0.5 font-semibold text-charcoal">
                      {profile.department}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-slate-500">
                      Batch / Semester
                    </dt>
                    <dd className="mt-0.5 font-semibold text-charcoal">
                      {profile.batch_or_semester}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="mt-4 text-sm text-slate-500">
                  No student profile record found for this account.
                </p>
              )}

              <div className="mt-5 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-5 text-center">
                <p className="text-sm font-semibold text-charcoal">
                  No capstone project linked yet
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
                  Project creation, team member rosters, and proposal metadata
                  are not yet available in this phase. Your project summary will
                  appear here once those modules are connected.
                </p>
              </div>
            </section>

            {/* Academic Lifecycle Timeline */}
            <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
              <div className="border-b border-slate-100 pb-4">
                <h2 className="text-base font-semibold text-charcoal">
                  Academic Lifecycle Timeline
                </h2>
                <p className="text-xs text-slate-500">
                  Progress across the university thesis and capstone workflow
                </p>
              </div>

              <ol className="mt-5 space-y-4">
                {lifecycleStages.map((stage, index) => {
                  const isCompleted = stage.status === 'completed'
                  return (
                    <li key={stage.title} className="flex items-start gap-3.5">
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          isCompleted
                            ? 'bg-university-600 text-white'
                            : 'border border-slate-300 bg-cool-grey text-slate-500'
                        }`}
                      >
                        {isCompleted ? (
                          <CheckCircleIcon className="h-4 w-4" />
                        ) : (
                          index + 1
                        )}
                      </span>
                      <div className="min-w-0 flex-1 border-b border-slate-100 pb-3 last:border-b-0 last:pb-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-charcoal">
                            {stage.title}
                          </p>
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                              isCompleted
                                ? 'bg-university-50 text-university-600'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {isCompleted ? 'Completed' : 'Upcoming'}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {stage.detail}
                        </p>
                      </div>
                    </li>
                  )
                })}
              </ol>
            </section>

            {/* Quick Actions */}
            <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
              <div className="border-b border-slate-100 pb-4">
                <h2 className="text-base font-semibold text-charcoal">
                  Quick Actions
                </h2>
                <p className="text-xs text-slate-500">
                  Core student workflows (marked upcoming until their backend
                  modules are implemented)
                </p>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {QUICK_ACTIONS.map((action) => {
                  if (action.to) {
                    return (
                      <Link
                        key={action.id}
                        to={action.to}
                        className="flex items-start gap-3.5 rounded-xl border border-university-600/25 bg-white p-4 text-left shadow-2xs transition hover:border-university-600 hover:bg-university-50/40"
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-university-600 text-white">
                          {action.icon}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-charcoal">
                              {action.title}
                            </p>
                            <span className="rounded bg-university-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-university-600">
                              Open
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-600">
                            {action.description}
                          </p>
                        </div>
                      </Link>
                    )
                  }

                  return (
                    <button
                      key={action.id}
                      type="button"
                      disabled
                      aria-disabled="true"
                      className="flex cursor-not-allowed items-start gap-3.5 rounded-xl border border-slate-200 bg-cool-grey/60 p-4 text-left opacity-80"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-university-50 text-university-600">
                        {action.icon}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-charcoal">
                            {action.title}
                          </p>
                          <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                            Upcoming
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-500">
                          {action.description}
                        </p>
                      </div>
                    </button>
                  )
                })}
              </div>
            </section>
          </div>

          {/* Secondary Column */}
          <div className="space-y-6 lg:col-span-4">
            {/* Upcoming Deadlines */}
            <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-base font-semibold text-charcoal">
                  Upcoming Deadlines
                </h2>
                <CalendarIcon className="h-4 w-4 text-university-600" />
              </div>
              <div className="mt-4 rounded-lg border border-dashed border-slate-200 bg-cool-grey/50 p-4 text-center">
                <p className="text-sm font-medium text-charcoal">
                  No deadlines scheduled
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Proposal and milestone due dates configured by your
                  coordinator will appear here.
                </p>
              </div>
            </section>

            {/* Recent Supervisor Feedback */}
            <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-base font-semibold text-charcoal">
                  Recent Supervisor Feedback
                </h2>
                <MessageSquareIcon className="h-4 w-4 text-university-600" />
              </div>
              <div className="mt-4 rounded-lg border border-dashed border-slate-200 bg-cool-grey/50 p-4 text-center">
                <p className="text-sm font-medium text-charcoal">
                  No supervisor feedback yet
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Advisor comments and rubric evaluations will appear here once
                  supervision and review modules are active.
                </p>
              </div>
            </section>

            {/* Recent Activity */}
            <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-base font-semibold text-charcoal">
                  Recent Activity
                </h2>
                <ClockIcon className="h-4 w-4 text-university-600" />
              </div>

              {recentActivity.length > 0 ? (
                <ul className="mt-4 space-y-3">
                  {recentActivity.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start gap-3 border-b border-slate-100 pb-3 last:border-b-0 last:pb-0"
                    >
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-university-600" />
                      <div>
                        <p className="text-sm font-medium text-charcoal">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-500">{item.meta}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-xs text-slate-500">
                  No recent account activity recorded.
                </p>
              )}
            </section>
          </div>
        </div>
      </div>
    </DashboardLayout>
  )
}
