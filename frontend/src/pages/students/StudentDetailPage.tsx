import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { fetchStudentDetail } from '../../api/auth'
import { ApiError } from '../../api/client'
import { fetchMyProject } from '../../api/projects'
import {
  cancelTeamInvitation,
  fetchMyTeam,
  sendTeamInvitation,
} from '../../api/teams'
import { ContactAndSocialCard } from '../../components/ContactAndSocialCard'
import { DashboardLayout } from '../../components/DashboardLayout'
import { UserAvatar } from '../../components/UserAvatar'
import {
  ArrowLeftIcon,
  BookOpenIcon,
  BuildingIcon,
  CalendarIcon,
  MailIcon,
  UserPlusIcon,
  UsersIcon,
} from '../../components/icons'
import { getNavItemsForRole } from '../../constants/navForRole'
import { useAuth } from '../../context/useAuth'
import type { StudentDirectoryMember } from '../../types/auth'
import type { ProjectDetail } from '../../types/project'
import type { MyTeamResponse } from '../../types/team'
import { formatDepartmentLabel } from '../../utils/profile'

export function StudentDetailPage() {
  const { user } = useAuth()
  const { id } = useParams<{ id: string }>()
  const numericId = Number(id)
  const navItems = getNavItemsForRole(user?.role)

  const isInvalidId = !Number.isInteger(numericId) || numericId <= 0
  const isViewerStudent = user?.role === 'STUDENT'
  const [student, setStudent] = useState<StudentDirectoryMember | null>(null)
  const [viewerTeamData, setViewerTeamData] = useState<MyTeamResponse | null>(
    null,
  )
  const [viewerProject, setViewerProject] = useState<ProjectDetail | null>(null)
  const [loadedId, setLoadedId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  const [inviteMessage, setInviteMessage] = useState('')
  const [inviteBusy, setInviteBusy] = useState(false)
  const [inviteError, setInviteError] = useState<string | null>(null)
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null)

  useEffect(() => {
    if (isInvalidId) return
    const controller = new AbortController()
    Promise.all([
      fetchStudentDetail(numericId, controller.signal),
      isViewerStudent
        ? fetchMyTeam(controller.signal).catch(() => null)
        : Promise.resolve(null),
      isViewerStudent
        ? fetchMyProject(controller.signal).catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([data, myTeam, myProj]) => {
        setStudent(data)
        if (myTeam) setViewerTeamData(myTeam)
        setViewerProject(myProj?.project ?? null)
        setError(null)
        setLoadedId(numericId)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        if (err instanceof ApiError && err.status === 404) {
          setError('Student profile not found or inactive.')
        } else {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load student profile.',
          )
        }
        setLoadedId(numericId)
      })

    return () => controller.abort()
  }, [isInvalidId, isViewerStudent, numericId, reloadNonce])

  const loading = !isInvalidId && loadedId !== numericId
  const displayError = isInvalidId ? 'Invalid student profile URL.' : error

  const viewerTeam = viewerTeamData?.team ?? null
  const isViewerSelf = Boolean(student && user?.id === student.user_id)
  const isViewerLeader = Boolean(viewerTeam?.is_leader)
  const viewerRosterLocked = Boolean(
    viewerTeam?.is_roster_locked ||
      (viewerProject &&
        viewerProject.status !== 'COMPLETED' &&
        viewerProject.status !== 'WITHDRAWN'),
  )
  const matchingPendingInvite =
    student?.pending_invitation ??
    viewerTeam?.pending_invitations.find(
      (inv) => inv.invitee.id === student?.id && inv.status === 'PENDING',
    ) ??
    null

  let inviteEligibilityMessage = ''
  let canInviteStudent = false
  if (isViewerStudent && student && !isViewerSelf && !matchingPendingInvite) {
    if (!viewerTeam) {
      inviteEligibilityMessage =
        'Create a team as Leader under My Team to invite teammates.'
    } else if (!isViewerLeader) {
      inviteEligibilityMessage =
        'Only your Team Leader can send team invitations.'
    } else if (viewerRosterLocked) {
      inviteEligibilityMessage =
        'Team roster is locked while a project or supervision request is active.'
    } else if (student.current_team) {
      inviteEligibilityMessage = `${student.full_name} is already a member of "${student.current_team.name}".`
    } else if (!viewerTeam.department_policy.can_invite_more) {
      inviteEligibilityMessage = `Your team has reached the maximum capacity of ${viewerTeam.department_policy.max_team_size} members.`
    } else if (
      viewerTeam.department_policy.require_same_department &&
      student.department.trim().toLowerCase() !==
        viewerTeam.department.trim().toLowerCase()
    ) {
      inviteEligibilityMessage = `Your ${viewerTeam.department} team policy requires members from ${viewerTeam.department}.`
    } else {
      canInviteStudent = true
    }
  }

  const handleSendProfileInvite = async () => {
    if (!student) return
    setInviteBusy(true)
    setInviteError(null)
    setInviteSuccess(null)
    try {
      await sendTeamInvitation({
        invitee_id: student.id,
        message: inviteMessage.trim(),
      })
      setInviteMessage('')
      setInviteSuccess(`Team invitation sent to ${student.full_name}.`)
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setInviteError(
        err instanceof ApiError
          ? err.message
          : 'Unable to send team invitation.',
      )
    } finally {
      setInviteBusy(false)
    }
  }

  const handleCancelProfileInvite = async (invitationId: number) => {
    setInviteBusy(true)
    setInviteError(null)
    setInviteSuccess(null)
    try {
      await cancelTeamInvitation(invitationId)
      setInviteSuccess('Pending team invitation cancelled.')
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setInviteError(
        err instanceof ApiError
          ? err.message
          : 'Unable to cancel invitation.',
      )
    } finally {
      setInviteBusy(false)
    }
  }

  return (
    <DashboardLayout
      pageTitle={!loading && student ? student.full_name : 'Student Profile'}
      breadcrumb="Browse Students / Profile"
      navItems={navItems}
    >
      <div className="space-y-6">
        <div>
          <Link
            to="/students"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-charcoal shadow-2xs transition hover:bg-university-50 hover:text-university-600"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            Back to Student Directory
          </Link>
        </div>

        {loading && (
          <div className="animate-pulse space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-2xs">
              <div className="flex items-center gap-4">
                <div className="h-16 w-16 rounded-xl bg-slate-200" />
                <div className="space-y-2">
                  <div className="h-5 w-48 rounded bg-slate-200" />
                  <div className="h-4 w-36 rounded bg-slate-100" />
                </div>
              </div>
            </div>
            <div className="h-32 rounded-2xl border border-slate-200 bg-white p-6" />
          </div>
        )}

        {!loading && displayError && (
          <section className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-2xs">
            <h2 className="text-lg font-bold text-charcoal">
              Student profile unavailable
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">{displayError}</p>
            <Link
              to="/students"
              className="mt-5 inline-flex rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white hover:bg-university-700"
            >
              Return to Browse Students
            </Link>
          </section>
        )}

        {!loading && !displayError && student && (
          <>
            <section
              data-card-tier="leaf"
              className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white"
            >
              <div className="hero-banner-cobalt px-6 py-8 text-white sm:px-8">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-4">
                    <UserAvatar
                      src={student.profile_picture}
                      firstName={student.first_name}
                      lastName={student.last_name}
                      fullName={student.full_name}
                      email={student.email}
                      size="xl"
                      shape="rounded"
                      tone="soft"
                      className="ring-2 ring-white/25"
                    />
                    <div className="min-w-0">
                      <span className="inline-flex rounded-md bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-university-50">
                        Student Profile
                      </span>
                      <h2 className="mt-2 truncate text-2xl font-bold text-white sm:text-3xl">
                        {student.full_name}
                      </h2>
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-white/85 sm:text-sm">
                        <span className="inline-flex items-center gap-1.5 font-mono">
                          ID: {student.student_id}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <BuildingIcon className="h-4 w-4" />
                          {formatDepartmentLabel(student.department)}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarIcon className="h-4 w-4" />
                          Batch {student.batch_or_semester}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 bg-cool-grey/70 px-6 py-3.5 text-xs text-slate-600 sm:px-8">
                <span className="inline-flex items-center gap-1.5 font-medium text-charcoal">
                  <MailIcon className="h-4 w-4 text-university-600" />
                  <a href={`mailto:${student.email}`} className="hover:underline">
                    {student.email}
                  </a>
                </span>
                <span>
                  Updated{' '}
                  {new Date(student.updated_at).toLocaleDateString(undefined, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })}
                </span>
              </div>
            </section>

            {/* WhatsApp Contact & Social Links */}
            <ContactAndSocialCard
              email={student.email}
              whatsappNumber={student.whatsapp_number}
              socialLinks={student.social_links}
              editHref={user?.id === student.user_id ? '/profile/edit' : undefined}
            />

            {/* Capstone Team Status & Direct Profile Invitation */}
            <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-university-50 text-university-600">
                    <UsersIcon className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-charcoal">
                      Capstone Team Status
                    </h3>
                    <p className="text-xs text-slate-500">
                      Current team membership and direct invitation availability
                    </p>
                  </div>
                </div>

                {student.current_team ? (
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
                      student.current_team.status === 'FORMED'
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                        : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                    }`}
                  >
                    {student.current_team.status === 'FORMED'
                      ? 'Team Formed'
                      : 'Draft Team'}{' '}
                    &middot; {student.current_team.member_count}/
                    {student.current_team.max_members} members
                  </span>
                ) : (
                  <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-bold text-sky-700 ring-1 ring-sky-200">
                    Available &middot; Not in a Team
                  </span>
                )}
              </div>

              {student.current_team ? (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-cool-grey/60 p-4">
                  <div>
                    <p className="text-sm font-bold text-charcoal">
                      {student.current_team.name}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Role:{' '}
                      <strong className="text-charcoal">
                        {student.current_team.role === 'LEADER'
                          ? 'Team Leader'
                          : 'Team Member'}
                      </strong>{' '}
                      &middot; {student.current_team.member_count} of{' '}
                      {student.current_team.max_members} slots filled
                    </p>
                  </div>
                  {viewerTeam?.id === student.current_team.id && (
                    <Link
                      to="/team"
                      className="rounded-lg bg-university-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-university-700"
                    >
                      Open My Team
                    </Link>
                  )}
                </div>
              ) : (
                <p className="mt-4 text-sm text-slate-600">
                  {student.full_name} is not currently assigned to an active
                  capstone or thesis team.
                </p>
              )}

              {isViewerStudent && !isViewerSelf && (
                <div className="mt-5 border-t border-slate-100 pt-4">
                  {inviteSuccess && (
                    <div
                      role="status"
                      className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900"
                    >
                      {inviteSuccess}
                    </div>
                  )}
                  {inviteError && (
                    <div
                      role="alert"
                      className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800"
                    >
                      {inviteError}
                    </div>
                  )}

                  {matchingPendingInvite ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-amber-800">
                          Invite Pending
                        </p>
                        <p className="mt-0.5 text-xs text-amber-900">
                          You invited {student.full_name} to{' '}
                          <strong>{viewerTeam?.name}</strong> on{' '}
                          {new Date(
                            matchingPendingInvite.created_at,
                          ).toLocaleDateString()}
                          .
                        </p>
                        {matchingPendingInvite.message && (
                          <p className="mt-1 text-xs italic text-slate-700">
                            &ldquo;{matchingPendingInvite.message}&rdquo;
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={inviteBusy}
                        onClick={() =>
                          void handleCancelProfileInvite(matchingPendingInvite.id)
                        }
                        className="cursor-pointer rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60"
                      >
                        {inviteBusy ? 'Cancelling...' : 'Cancel Invite'}
                      </button>
                    </div>
                  ) : canInviteStudent ? (
                    <div className="space-y-3">
                      <label
                        htmlFor="profile-invite-message"
                        className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
                      >
                        Invite {student.first_name} to Team &ldquo;{viewerTeam?.name}&rdquo;
                      </label>
                      <div className="flex flex-col gap-2.5 sm:flex-row">
                        <input
                          id="profile-invite-message"
                          type="text"
                          maxLength={300}
                          value={inviteMessage}
                          onChange={(e) => setInviteMessage(e.target.value)}
                          placeholder="Optional personal note introducing your team topic..."
                          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={inviteBusy}
                          onClick={() => void handleSendProfileInvite()}
                          className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-university-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-university-700 disabled:opacity-60"
                        >
                          <UserPlusIcon className="h-4 w-4" />
                          {inviteBusy ? 'Sending...' : 'Invite to Team'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs text-slate-500">
                        {inviteEligibilityMessage}
                      </p>
                      <button
                        type="button"
                        disabled
                        title={inviteEligibilityMessage}
                        className="cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-500"
                      >
                        Invite to Team
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Student Research Interests (Top-Down Boxed List) */}
            <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-university-50 text-university-600">
                    <BookOpenIcon className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-charcoal">
                      Research &amp; Project Interests
                    </h3>
                    <p className="text-xs text-slate-500">
                      Topics this student is interested in for thesis and capstone collaboration
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-university-50 px-2.5 py-1 text-xs font-semibold text-university-700">
                  {student.research_interests?.length ?? 0}{' '}
                  {student.research_interests?.length === 1 ? 'Topic' : 'Topics'}
                </span>
              </div>

              {student.research_interests?.length ? (
                <ul className="mt-4 space-y-2.5">
                  {student.research_interests.map((interest, idx) => (
                    <li
                      key={`${interest}-${idx}`}
                      className="info-box-3d flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-cool-grey/60 px-4 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-university-600 text-xs font-bold text-white tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="text-sm font-semibold text-charcoal">
                          {interest}
                        </span>
                      </div>
                      <span className="shrink-0 rounded-md bg-university-50 px-2 py-0.5 text-[11px] font-medium text-university-700">
                        Interest
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-cool-grey/50 p-5 text-center text-sm text-slate-500">
                  No research interests listed yet.
                </p>
              )}
            </section>

            {/* Open Research Opportunities Posted by Student */}
            <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="text-base font-semibold text-charcoal">
                    Posted Research Opportunities
                  </h3>
                  <p className="text-xs text-slate-500">
                    Open research topics published by {student.full_name}
                  </p>
                </div>
                <span className="rounded-md bg-university-50 px-2.5 py-1 text-xs font-semibold text-university-600">
                  {student.open_opportunities?.length ?? 0} Open
                </span>
              </div>

              {student.open_opportunities && student.open_opportunities.length > 0 ? (
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {student.open_opportunities.map((opp) => (
                    <article
                      key={opp.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-cool-grey/50 p-4 transition hover:border-university-600/40 hover:bg-white"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded bg-university-50 px-2 py-0.5 text-[11px] font-semibold text-university-600">
                            {opp.research_area}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                            <UsersIcon className="h-3.5 w-3.5 text-university-600" />
                            Max {opp.max_teams}{' '}
                            {opp.max_teams === 1 ? 'team' : 'teams'}
                          </span>
                        </div>
                        <h4 className="mt-2 text-sm font-bold text-charcoal">
                          {opp.title}
                        </h4>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {opp.required_skills.slice(0, 4).map((skill) => (
                            <span
                              key={skill}
                              className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="mt-4">
                        <Link
                          to={`/opportunities/${opp.id}`}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-university-600 hover:underline"
                        >
                          <BookOpenIcon className="h-3.5 w-3.5" />
                          View Opportunity Details
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-cool-grey/50 p-5 text-center text-sm text-slate-500">
                  No open student research opportunities posted yet.
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  )
}
