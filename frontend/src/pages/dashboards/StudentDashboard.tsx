import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { NOTIFICATIONS_REFRESH_EVENT, fetchRoleDashboard } from '../../api/auth'
import { fetchMyProject } from '../../api/projects'
import { fetchMyTeam } from '../../api/teams'
import { DashboardLayout } from '../../components/DashboardLayout'
import { StudentSubmissionActivityCard } from '../../components/StudentSubmissionActivityCard'
import { UserAvatar } from '../../components/UserAvatar'
import { CapstoneJourneyStepper } from '../../components/projects/CapstoneJourneyStepper'
import { QuotaProgressBar } from '../../components/projects/QuotaProgressBar'
import { TeamProjectSummaryCard } from '../../components/projects/TeamProjectSummaryCard'
import {
  ArrowRightIcon,
  BookOpenIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  FileTextIcon,
  MailIcon,
  ShieldCheckIcon,
  TrendingUpIcon,
  UserCheckIcon,
  UsersIcon,
} from '../../components/icons'
import { TeamStatusBadge } from '../../components/teams/TeamStatusBadge'
import { STUDENT_NAV_ITEMS } from '../../constants/studentNav'
import { useAuth } from '../../context/useAuth'
import type { RoleDashboardResponse } from '../../types/auth'
import type { ProjectDetail } from '../../types/project'
import type { MyTeamResponse } from '../../types/team'
import {
  formatDepartmentLabel,
  getUserProfilePicture,
} from '../../utils/profile'

const QUICK_ACTIONS = [
  {
    id: 'manage-team',
    title: 'Manage Team',
    description:
      'Create a capstone group, invite peers, or review team invitations.',
    to: '/team',
    icon: <UsersIcon className="h-5 w-5" />,
  },
  {
    id: 'browse-faculty',
    title: 'Browse Faculty',
    description:
      'Search faculty advisors by name, department, and research interests.',
    to: '/faculty',
    icon: <BookOpenIcon className="h-5 w-5" />,
  },
  {
    id: 'explore-research',
    title: 'Explore Research Opportunities',
    description:
      'Browse open faculty thesis topics, required skills, and team capacities.',
    to: '/opportunities',
    icon: <TrendingUpIcon className="h-5 w-5" />,
  },
  {
    id: 'submit-proposal',
    title: 'Submit Proposal & Milestones',
    description: 'Upload project proposals and milestone deliverables.',
    to: '/submissions',
    icon: <FileTextIcon className="h-5 w-5" />,
  },
]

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
  const [teamData, setTeamData] = useState<MyTeamResponse | null>(null)
  const [activeProject, setActiveProject] = useState<ProjectDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()

    Promise.all([
      fetchRoleDashboard('STUDENT'),
      fetchMyTeam(controller.signal).catch(() => null),
      fetchMyProject(controller.signal).catch(() => null),
    ])
      .then(([dash, team, proj]) => {
        if (controller.signal.aborted) return
        setDashboardData(dash)
        if (team) {
          setTeamData(team)
        }
        setActiveProject(proj?.project ?? null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to verify student dashboard permissions with the backend.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    const handleRefresh = () => {
      Promise.all([
        fetchMyTeam().catch(() => null),
        fetchMyProject().catch(() => null),
      ])
        .then(([team, proj]) => {
          if (team) setTeamData(team)
          setActiveProject(proj?.project ?? null)
        })
        .catch(() => {})
    }
    window.addEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
    window.addEventListener('focus', handleRefresh)

    return () => {
      controller.abort()
      window.removeEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
      window.removeEventListener('focus', handleRefresh)
    }
  }, [])

  const activeTeam = teamData?.team ?? null
  const pendingInviteCount = teamData?.incoming_invitations.length ?? 0
  const deptPolicy = teamData?.department_policy
  const isTeamFormed = activeTeam?.status === 'FORMED'
  const hasAssignedSupervisor = Boolean(activeProject?.active_assignment)
  const milestonesCompleted = Boolean(
    activeProject &&
      [
        'FINAL_SUBMITTED',
        'DEFENSE_SCHEDULED',
        'DEFENSE_EVALUATION',
        'COMPLETED',
      ].includes(activeProject.status),
  )
  const milestonesInProgress = Boolean(
    hasAssignedSupervisor ||
      (activeProject &&
        ['PROPOSAL_SUBMITTED', 'PROPOSAL_REVISION', 'IN_PROGRESS'].includes(
          activeProject.status,
        )),
  )
  const completedStages =
    activeProject?.status === 'COMPLETED'
      ? 5
      : milestonesCompleted
        ? 4
        : hasAssignedSupervisor
          ? 3
          : isTeamFormed
            ? 2
            : 1

  const stats = [
    {
      label: 'Team Status',
      value: loading
        ? 'Checking...'
        : activeTeam
          ? activeTeam.status_display
          : 'Not in Team',
      badge: activeTeam
        ? `${activeTeam.members.length}/${activeTeam.department_policy.max_team_size} Members`
        : 'Action Ready',
      helper: activeTeam
        ? `${activeTeam.name} (${activeTeam.members.length}/${activeTeam.department_policy.max_team_size})`
        : deptPolicy
          ? `${formatDepartmentLabel(deptPolicy.department)}: ${deptPolicy.min_team_size}–${deptPolicy.max_team_size} members`
          : 'Create or join a team',
      to: '/team',
      linkLabel: activeTeam ? 'Manage Team' : 'Form Team',
      icon: <UsersIcon className="h-5 w-5 text-white" />,
      cardTheme:
        'border-university-200/80 border-t-[3px] border-t-university-600 bg-gradient-to-br from-white via-[#f7faff] to-[#e9f1fe]',
      iconTheme: 'bg-gradient-to-br from-university-600 to-navy-950 shadow-xs',
    },
    {
      label: 'Team Invitations',
      value: loading ? '—' : String(pendingInviteCount),
      badge: pendingInviteCount > 0 ? 'Pending' : 'Up to Date',
      helper:
        pendingInviteCount > 0
          ? `${pendingInviteCount} pending response`
          : 'No pending invites',
      to: '/team',
      linkLabel: 'View Invites',
      icon: <MailIcon className="h-5 w-5 text-white" />,
      cardTheme:
        'border-indigo-200/80 border-t-[3px] border-t-indigo-600 bg-gradient-to-br from-white via-[#f8f9ff] to-[#eceeff]',
      iconTheme: 'bg-gradient-to-br from-indigo-500 to-university-700 shadow-xs',
    },
    {
      label: 'Supervisor Discovery',
      value: activeProject?.supervision_state === 'CONFIRMED'
        ? 'Assigned'
        : activeProject?.supervision_state === 'PENDING_COORDINATOR'
          ? 'Awaiting Coordinator'
          : activeProject?.supervision_state === 'PENDING_FACULTY'
            ? 'Pending Faculty'
            : activeProject
              ? activeProject.status_display
              : isTeamFormed
                ? 'Ready'
                : 'Open',
      badge:
        activeProject?.supervision_state === 'CONFIRMED'
          ? 'Confirmed'
          : activeProject?.supervision_state === 'PENDING_COORDINATOR'
            ? 'Reserved'
            : 'Available',
      helper: activeProject?.supervisor
        ? `Advisor: ${activeProject.supervisor.full_name}`
        : activeProject
          ? `${activeProject.supervision_requests.length} active request(s)`
          : 'Explore advisors & topics',
      to: activeProject ? '/team' : '/faculty',
      linkLabel: activeProject ? 'Manage Project' : 'Browse Faculty',
      icon: <UserCheckIcon className="h-5 w-5 text-white" />,
      cardTheme:
        'border-emerald-200/80 border-t-[3px] border-t-emerald-600 bg-gradient-to-br from-white via-[#f6fcfa] to-[#e7f7f0]',
      iconTheme: 'bg-gradient-to-br from-emerald-500 to-teal-700 shadow-xs',
    },
    {
      label: 'Academic Journey',
      value: `Stage ${completedStages} of 5`,
      badge: hasAssignedSupervisor
        ? 'Supervisor Assigned'
        : activeProject?.supervision_state === 'PENDING_COORDINATOR'
          ? 'Awaiting Coordinator'
          : activeProject
            ? activeProject.status_display
            : isTeamFormed
              ? 'Team Ready'
              : 'In Progress',
      helper: hasAssignedSupervisor
        ? `Advisor: ${activeProject?.active_assignment?.faculty.full_name}`
        : activeProject?.supervision_state === 'PENDING_COORDINATOR' &&
            activeProject?.supervisor
          ? `Accepted by ${activeProject.supervisor.full_name}`
          : activeProject
            ? activeProject.title
            : isTeamFormed
              ? 'Ready to initialize project'
              : activeTeam
                ? `Need ${activeTeam.department_policy.missing_for_formation} more member(s)`
                : 'Complete team formation',
      icon: <TrendingUpIcon className="h-5 w-5 text-white" />,
      cardTheme:
        'border-sky-200/80 border-t-[3px] border-t-sky-600 bg-gradient-to-br from-white via-[#f5faff] to-[#e7f3fe]',
      iconTheme: 'bg-gradient-to-br from-sky-500 to-university-700 shadow-xs',
    },
  ]

  const teamStageStatus = isTeamFormed
    ? ('completed' as const)
    : activeTeam
      ? ('in_progress' as const)
      : ('active' as const)

  const lifecycleStages = [
    {
      title: 'Account & Academic Profile Setup',
      detail: profile
        ? `Verified as ${profile.student_id} (${profile.department})`
        : 'Student account active',
      status: 'completed' as const,
      to: '/profile',
    },
    {
      title: 'Capstone Team Formation & Invitations',
      detail: activeTeam
        ? isTeamFormed
          ? `Team "${activeTeam.name}" is FORMED with ${activeTeam.members.length} confirmed members.`
          : `Team "${activeTeam.name}" is in DRAFT (${activeTeam.members.length}/${activeTeam.department_policy.min_team_size} minimum members).`
        : pendingInviteCount > 0
          ? `You have ${pendingInviteCount} pending invitation(s) or can create a new team.`
          : 'Create a team or accept an invitation from classmates in your department.',
      status: teamStageStatus,
      to: '/team',
    },
    {
      title: 'Faculty Advisor Discovery & Supervision Requests',
      detail: activeProject?.active_assignment
        ? `Assigned supervisor: ${activeProject.active_assignment.faculty.full_name} (confirmed by ${activeProject.active_assignment.confirmed_by_name}).`
        : activeProject?.supervision_state === 'PENDING_COORDINATOR' &&
            activeProject.supervisor
          ? `${activeProject.supervisor.full_name} accepted your supervision for "${activeProject.title}". Awaiting department coordinator confirmation.`
          : activeProject
            ? `Project "${activeProject.title}" (${activeProject.status_display}) · ${activeProject.supervision_requests.length} supervision request(s) tracked.`
            : isTeamFormed
              ? 'Your team is FORMED. Initialize your Project in My Team and send a supervision request to faculty.'
              : 'Explore faculty profiles and open opportunities while forming your team.',
      status: hasAssignedSupervisor
        ? ('completed' as const)
        : activeProject || isTeamFormed
          ? ('in_progress' as const)
          : ('upcoming' as const),
      to: activeProject ? '/team' : '/faculty',
    },
    {
      title: 'Proposal & Milestone Submissions',
      detail: milestonesCompleted
        ? `Final deliverable submitted (${activeProject?.status_display}). Ready for defense scheduling.`
        : milestonesInProgress && activeProject
          ? `Project status: ${activeProject.status_display}. Upload immutable milestone versions and review supervisor feedback.`
          : 'Submit proposals, progress reports, and final thesis files once a supervisor is confirmed.',
      status: milestonesCompleted
        ? ('completed' as const)
        : milestonesInProgress
          ? ('in_progress' as const)
          : ('upcoming' as const),
      to: '/submissions',
    },
    {
      title: 'Defense Panel Scheduling & Evaluation',
      detail:
        activeProject?.status === 'COMPLETED'
          ? 'Defense finalized and semester grades published.'
          : activeProject?.status === 'DEFENSE_EVALUATION'
            ? 'Defense panel evaluation is underway.'
            : activeProject?.status === 'DEFENSE_SCHEDULED'
              ? 'Defense scheduled — view date, venue/link, and assigned panelists.'
              : 'Present your completed work to the assigned defense panel.',
      status:
        activeProject?.status === 'COMPLETED'
          ? ('completed' as const)
          : activeProject &&
              ['DEFENSE_SCHEDULED', 'DEFENSE_EVALUATION'].includes(
                activeProject.status,
              )
            ? ('in_progress' as const)
            : ('upcoming' as const),
      to: '/defense-schedule',
    },
  ]

  const recentActivity = [
    ...(activeTeam
      ? [
          {
            id: 'active-team',
            title: `Team "${activeTeam.name}" (${activeTeam.status_display})`,
            meta: `${activeTeam.members.length} confirmed ${
              activeTeam.members.length === 1 ? 'member' : 'members'
            } · ${activeTeam.department}`,
          },
        ]
      : []),
    ...(dashboardData
      ? [
          {
            id: 'rbac',
            title: `Workspace verified (${dashboardData.role})`,
            meta: 'Authenticated student session active',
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
        <section className="hero-banner-cobalt overflow-hidden rounded-2xl p-6 text-white sm:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <UserAvatar
                src={getUserProfilePicture(user)}
                firstName={user?.first_name}
                lastName={user?.last_name}
                email={user?.email}
                size="lg"
                shape="rounded"
                tone="soft"
                className="border-2 border-white/80 shadow-md"
              />
              <div className="space-y-2">
                <div className="inline-flex flex-wrap items-center gap-2 rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-university-50 ring-1 ring-white/15">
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
                    ? `${formatDepartmentLabel(profile.department)} · Student ID ${profile.student_id}. Manage your capstone team, review invitations, and explore faculty research topics.`
                    : 'Manage your academic profile, team formation, and faculty discovery.'}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <Link
                to="/team"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-navy-950 shadow-xs transition hover:bg-university-50"
              >
                <UsersIcon className="h-4 w-4 text-university-600" />
                {activeTeam ? 'My Team' : 'Form a Team'}
              </Link>
              <Link
                to="/opportunities"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
              >
                Explore Research
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
            </div>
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

        {/* Live KPI Strip */}
        <section aria-label="Dashboard statistics">
          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[1, 2, 3, 4].map((slot) => (
                <div
                  key={slot}
                  className="animate-pulse rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-24 rounded bg-slate-200" />
                      <div className="h-6 w-32 rounded bg-slate-200" />
                    </div>
                    <div className="h-10 w-10 rounded-xl bg-university-50" />
                  </div>
                  <div className="mt-4 h-3 w-40 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {stats.map((stat) => (
                <div
                  key={stat.label}
                  data-card-tier="leaf"
                  className={`flex flex-col justify-between rounded-2xl border p-5 transition hover:border-university-500/45 ${stat.cardTheme}`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          {stat.label}
                        </p>
                        <p className="mt-1.5 text-lg font-extrabold leading-snug text-navy-950 sm:text-xl">
                          {stat.value}
                        </p>
                      </div>
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${stat.iconTheme}`}
                      >
                        {stat.icon}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex items-end justify-between gap-2 border-t border-slate-200/70 pt-3">
                    <p className="line-clamp-2 text-xs leading-snug text-slate-600">
                      {stat.helper}
                    </p>
                    {stat.to && stat.linkLabel ? (
                      <Link
                        to={stat.to}
                        className="shrink-0 text-xs font-semibold text-university-700 hover:underline"
                      >
                        {stat.linkLabel}
                      </Link>
                    ) : (
                      <span className="shrink-0 rounded bg-white/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-700 ring-1 ring-slate-200/80">
                        {stat.badge}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Main Content Grid */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Primary Column */}
          <div className="space-y-6 lg:col-span-8">
            {/* Active Team & Academic Record Overview */}
            <section
              data-card-tier="parent"
              className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 p-6"
            >
              <div className="-mx-6 -mt-6 mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-university-100/90 bg-gradient-to-r from-[#e7effd] via-[#f3f7ff] to-white px-6 py-4">
                <div>
                  <h2 className="text-base font-bold text-navy-950">
                    Current Team &amp; Academic Overview
                  </h2>
                  <p className="text-xs text-slate-600">
                    Your academic registration and live team formation status
                  </p>
                </div>

                <Link
                  to="/profile"
                  className="text-xs font-semibold text-university-700 hover:underline"
                >
                  View Full Profile
                </Link>
              </div>

              {loading ? (
                <div className="mt-4 space-y-4 animate-pulse">
                  <div className="h-20 rounded-xl bg-slate-100" />
                  <div className="h-24 rounded-xl bg-slate-100" />
                </div>
              ) : (
                <>
                  <div>
                    <CapstoneJourneyStepper
                      hasTeam={Boolean(activeTeam)}
                      isTeamFormed={isTeamFormed}
                      hasProject={Boolean(activeProject)}
                      supervisionState={activeProject?.supervision_state}
                      projectStatus={activeProject?.status}
                    />
                  </div>

                  {profile ? (
                    <dl className="mt-4 grid gap-4 rounded-xl border border-university-200/70 bg-gradient-to-r from-[#edf3fe] via-[#f7faff] to-white p-4 text-sm ring-1 ring-university-900/5 sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <dt className="text-xs font-medium text-slate-500">
                          Student ID
                        </dt>
                        <dd className="mt-0.5 font-semibold text-navy-950">
                          {profile.student_id}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-slate-500">
                          Department
                        </dt>
                        <dd className="mt-0.5 font-semibold text-navy-950">
                          {formatDepartmentLabel(profile.department)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-slate-500">
                          Batch / Semester
                        </dt>
                        <dd className="mt-0.5 font-semibold text-navy-950">
                          {profile.batch_or_semester}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-slate-500">
                          Registered
                        </dt>
                        <dd className="mt-0.5 font-semibold text-navy-950">
                          {formatDate(user?.date_joined)}
                        </dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="mt-4 text-sm text-slate-500">
                      No student profile record found for this account.
                    </p>
                  )}

                  {activeProject?.supervisor && (
                    <div className="mt-4 rounded-xl border border-university-200/80 bg-white/95 p-4 ring-1 ring-university-900/5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-charcoal">
                            Supervisor Load:{' '}
                            <span className="text-university-700">
                              {activeProject.supervisor.full_name}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatDepartmentLabel(
                              activeProject.supervisor.department,
                            )}{' '}
                            &middot;{' '}
                            {activeProject.supervision_state === 'CONFIRMED'
                              ? 'Official Assignment Active'
                              : 'Reservation Pending Confirmation'}
                          </p>
                        </div>
                        <QuotaProgressBar
                          confirmed={activeProject.supervisor.confirmed_load ?? 0}
                          reserved={activeProject.supervisor.reserved_load ?? 0}
                          max={
                            activeProject.supervisor.max_supervision_quota ?? 5
                          }
                          compact
                          showLegend
                          className="w-full sm:w-56"
                        />
                      </div>
                    </div>
                  )}

                  {activeTeam ? (
                    <div className="mt-4 rounded-xl border border-university-200/85 border-l-4 border-l-university-600 bg-white/95 p-5 ring-1 ring-university-900/5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-charcoal">
                              {activeTeam.name}
                            </h3>
                            <TeamStatusBadge status={activeTeam.status} />
                          </div>
                          <p className="text-xs text-slate-600">
                            {activeTeam.members.length} of{' '}
                            {activeTeam.department_policy.min_team_size} minimum
                            members (Max{' '}
                            {activeTeam.department_policy.max_team_size})
                            {activeTeam.is_leader ? ' · You are Team Leader' : ''}
                          </p>
                        </div>
                        <Link
                          to="/team"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-university-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-university-700"
                        >
                          Open My Team
                          <ArrowRightIcon className="h-3.5 w-3.5" />
                        </Link>
                      </div>

                      {activeTeam.department_policy.policy_warning && (
                        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                          {activeTeam.department_policy.policy_warning}
                        </p>
                      )}

                      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-200/70 pt-3">
                        {activeTeam.members.map((member) => (
                          <div
                            key={member.id}
                            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <UserAvatar
                              src={member.student.profile_picture}
                              firstName={member.student.first_name}
                              lastName={member.student.last_name}
                              fullName={member.student.full_name}
                              email={member.student.email}
                              size="xs"
                              shape="circle"
                              tone={member.role === 'LEADER' ? 'navy' : 'soft'}
                            />
                            <span className="font-medium text-charcoal">
                              {member.student.full_name}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/75 p-6 text-center">
                      <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-university-50 text-university-600">
                        <UsersIcon className="h-5 w-5" />
                      </span>
                      <p className="mt-3 text-sm font-semibold text-charcoal">
                        {pendingInviteCount > 0
                          ? `You have ${pendingInviteCount} pending team invitation${
                              pendingInviteCount === 1 ? '' : 's'
                            }`
                          : 'You are not part of a capstone team yet'}
                      </p>
                      <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
                        {deptPolicy
                          ? `${formatDepartmentLabel(deptPolicy.department)} requires ${deptPolicy.min_team_size}–${deptPolicy.max_team_size} confirmed members. Create your team or accept an invitation from peers.`
                          : 'Create a team as Team Leader or accept an invitation from a classmate.'}
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                        <Link
                          to="/team"
                          className="rounded-lg bg-university-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-university-700"
                        >
                          {pendingInviteCount > 0
                            ? 'Review Invitations & Create Team'
                            : 'Create or Join a Team'}
                        </Link>
                        <Link
                          to="/faculty"
                          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-charcoal transition hover:bg-university-50 hover:text-university-600"
                        >
                          Browse Faculty
                        </Link>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Project Lifecycle & Supervision Requests Overview */}
            {activeProject && (
              <TeamProjectSummaryCard
                project={activeProject}
                isLeader={Boolean(activeTeam?.is_leader)}
                onProjectUpdated={(updated) => setActiveProject(updated)}
                onProjectWithdrawn={() => {
                  setActiveProject(null)
                  void fetchMyTeam().then(setTeamData).catch(() => {})
                }}
              />
            )}

            {/* Quick Actions */}
            <section className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 p-6 shadow-2xs">
              <div className="-mx-6 -mt-6 mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-university-100/90 bg-gradient-to-r from-[#e7effd] via-[#f3f7ff] to-white px-6 py-4">
                <div>
                  <h2 className="text-base font-bold text-navy-950">
                    Quick Actions
                  </h2>
                  <p className="text-xs text-slate-600">
                    Jump into team formation and academic discovery modules
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {QUICK_ACTIONS.map((action) => {
                  if (action.to) {
                    return (
                      <Link
                        key={action.id}
                        to={action.to}
                        className="group flex items-start gap-3.5 rounded-xl border border-university-200/80 bg-white/95 p-4 text-left shadow-2xs transition hover:border-university-500 hover:bg-university-50/50"
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-university-600 to-navy-950 text-white shadow-2xs transition group-hover:scale-105">
                          {action.icon}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-charcoal">
                              {action.title}
                            </p>
                            <span className="rounded bg-university-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-university-700">
                              Available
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
                      className="flex cursor-not-allowed items-start gap-3.5 rounded-xl border border-slate-200 bg-white/60 p-4 text-left opacity-75"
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

            {/* Academic Journey / Lifecycle Progress */}
            <section className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 p-6 shadow-2xs">
              <div className="-mx-6 -mt-6 mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-university-100/90 bg-gradient-to-r from-[#eaf4ff] via-[#f4f8ff] to-white px-6 py-4">
                <div>
                  <h2 className="text-base font-bold text-navy-950">
                    Academic Journey &amp; Lifecycle
                  </h2>
                  <p className="text-xs text-slate-600">
                    Your progression across TPMS thesis and capstone milestones
                  </p>
                </div>
                <span className="rounded-full bg-university-600 px-3 py-1 text-xs font-bold text-white shadow-2xs">
                  {completedStages} of 5 Completed
                </span>
              </div>

              <div>
                <div
                  aria-label={`Academic journey progress: ${completedStages} of 5 completed`}
                  className="h-2.5 w-full overflow-hidden rounded-full bg-white/90 ring-1 ring-university-200/70"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-university-600 to-sky-500 transition-all duration-300"
                    style={{ width: `${(completedStages / 5) * 100}%` }}
                  />
                </div>
              </div>

              <ol className="mt-5 space-y-3">
                {lifecycleStages.map((stage, index) => {
                  const isCompleted = stage.status === 'completed'
                  const isActiveStep =
                    stage.status === 'in_progress' || stage.status === 'active'
                  return (
                    <li
                      key={stage.title}
                      className="flex items-start gap-3.5 rounded-xl border border-slate-200/75 bg-white/90 px-4 py-3"
                    >
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          isCompleted
                            ? 'bg-emerald-600 text-white'
                            : isActiveStep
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
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {stage.to ? (
                            <Link
                              to={stage.to}
                              className="text-sm font-semibold text-charcoal transition hover:text-university-600 hover:underline"
                            >
                              {stage.title}
                            </Link>
                          ) : (
                            <p className="text-sm font-semibold text-charcoal">
                              {stage.title}
                            </p>
                          )}
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                              isCompleted
                                ? 'bg-emerald-50 text-emerald-700'
                                : isActiveStep
                                  ? 'bg-university-50 text-university-600'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {isCompleted
                              ? 'Completed'
                              : stage.status === 'in_progress'
                                ? 'In Progress'
                                : isActiveStep
                                  ? 'Available Now'
                                  : 'Upcoming'}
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
          </div>

          {/* Secondary Column */}
          <div className="space-y-6 lg:col-span-4">
            {/* Project & Thesis Submit Activity (Live DB Cadence Graph) */}
            <StudentSubmissionActivityCard />

            {/* Department Policy Card (Gradient Navy Highlight) */}
            <section
              data-card-tier="parent"
              className="dashboard-gradient-blue rounded-2xl border border-white/15 p-6 text-white"
            >
              <div className="flex items-center justify-between border-b border-white/15 pb-3">
                <h2 className="text-base font-bold text-white">
                  Department Team Rules
                </h2>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/15 text-sky-200 backdrop-blur-xs">
                  <ShieldCheckIcon className="h-4 w-4" />
                </span>
              </div>
              {deptPolicy ? (
                <div className="mt-4 space-y-3 text-xs text-sky-100">
                  <div className="info-box-3d flex items-center justify-between rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 backdrop-blur-xs">
                    <span className="font-medium text-sky-100/90">Department</span>
                    <span className="font-bold text-white">
                      {deptPolicy.department}
                    </span>
                  </div>
                  <div className="info-box-3d flex items-center justify-between rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 backdrop-blur-xs">
                    <span className="font-medium text-sky-100/90">
                      Team Size Range
                    </span>
                    <span className="font-bold text-sky-200">
                      {deptPolicy.min_team_size}–{deptPolicy.max_team_size} members
                    </span>
                  </div>
                  <p className="leading-relaxed text-sky-100/85">
                    {deptPolicy.require_same_department
                      ? `Confirmed members must belong to ${deptPolicy.department}.`
                      : 'Cross-department teaming permitted.'}
                  </p>
                </div>
              ) : (
                <p className="mt-4 text-xs text-sky-100/80">
                  Department rules load once your student profile is active.
                </p>
              )}
            </section>

            {/* Upcoming Academic Modules */}
            <section className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 p-6 shadow-2xs">
              <div className="-mx-6 -mt-6 mb-4 flex items-center justify-between border-b border-university-100/90 bg-gradient-to-r from-[#e7effd] via-[#f3f7ff] to-white px-6 py-3.5">
                <h2 className="text-base font-bold text-navy-950">
                  Upcoming Phases
                </h2>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-university-600 to-navy-950 text-white shadow-2xs">
                  <CalendarIcon className="h-4 w-4" />
                </span>
              </div>
              <ul className="space-y-2.5 text-xs text-slate-700">
                {(dashboardData?.upcoming_modules ?? []).map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 bg-white/95 px-3 py-2.5"
                  >
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-university-600" />
                    <span className="font-medium">{item}</span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Recent Activity */}
            <section className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 p-6 shadow-2xs">
              <div className="-mx-6 -mt-6 mb-4 flex items-center justify-between border-b border-university-100/90 bg-gradient-to-r from-[#e7effd] via-[#f3f7ff] to-white px-6 py-3.5">
                <h2 className="text-base font-bold text-navy-950">
                  Recent Activity
                </h2>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-university-700 text-white shadow-2xs">
                  <ClockIcon className="h-4 w-4" />
                </span>
              </div>

              {recentActivity.length > 0 ? (
                <ul className="space-y-2.5">
                  {recentActivity.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start gap-3 rounded-xl border border-slate-200/75 bg-white/95 px-3.5 py-2.5"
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
