import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { NOTIFICATIONS_REFRESH_EVENT } from '../../api/auth'
import { fetchMyProject } from '../../api/projects'
import {
  acceptTeamInvitation,
  cancelTeamInvitation,
  createTeam,
  declineTeamInvitation,
  fetchMyJoinRequests,
  fetchMyTeam,
  leaveMyTeam,
  removeTeamMember,
  renameTeam,
  respondToJoinRequest,
  sendTeamInvitation,
  transferTeamLeadership,
} from '../../api/teams'
import { DashboardLayout } from '../../components/DashboardLayout'
import { UserAvatar } from '../../components/UserAvatar'
import {
  ArrowRightIcon,
  BookOpenIcon,
  BuildingIcon,
  CheckCircleIcon,
  PencilIcon,
  SearchIcon,
  TrendingUpIcon,
  UsersIcon,
} from '../../components/icons'
import { InitializeProjectCard } from '../../components/projects/InitializeProjectCard'
import { TeamProjectSummaryCard } from '../../components/projects/TeamProjectSummaryCard'
import { CreateTeamCard } from '../../components/teams/CreateTeamCard'
import { IncomingInvitationsCard } from '../../components/teams/IncomingInvitationsCard'
import { IncomingJoinRequestsCard } from '../../components/teams/IncomingJoinRequestsCard'
import { InviteMemberPanel } from '../../components/teams/InviteMemberPanel'
import { SearchJoinTeamsPanel } from '../../components/teams/SearchJoinTeamsPanel'
import { TeamFormationProgress } from '../../components/teams/TeamFormationProgress'
import { TeamMembersCard } from '../../components/teams/TeamMembersCard'
import { TeamStatusBadge } from '../../components/teams/TeamStatusBadge'
import { STUDENT_NAV_ITEMS } from '../../constants/studentNav'
import { useAuth } from '../../context/useAuth'
import type { MyProjectResponse } from '../../types/project'
import type { MyJoinRequestsResponse, MyTeamResponse } from '../../types/team'

export function MyTeamPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab: 'workspace' | 'search' =
    searchParams.get('tab') === 'search' ? 'search' : 'workspace'

  const [data, setData] = useState<MyTeamResponse | null>(null)
  const [projectData, setProjectData] = useState<MyProjectResponse | null>(null)
  const [joinRequestsData, setJoinRequestsData] =
    useState<MyJoinRequestsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [bannerMessage, setBannerMessage] = useState<string | null>(null)

  const [editingName, setEditingName] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [renameError, setRenameError] = useState<string | null>(null)

  const switchTab = (next: 'workspace' | 'search') => {
    if (next === 'search') {
      setSearchParams({ tab: 'search' })
    } else {
      setSearchParams({})
    }
  }

  const loadMyTeam = useCallback(async (signal?: AbortSignal) => {
    const [teamRes, projRes, joinReqRes] = await Promise.all([
      fetchMyTeam(signal),
      fetchMyProject(signal).catch(() => null),
      fetchMyJoinRequests(signal).catch(() => null),
    ])
    setData(teamRes)
    if (projRes) setProjectData(projRes)
    if (joinReqRes) setJoinRequestsData(joinReqRes)
    setError(null)
    return teamRes
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      fetchMyTeam(controller.signal),
      fetchMyProject(controller.signal).catch(() => null),
      fetchMyJoinRequests(controller.signal).catch(() => null),
    ])
      .then(([res, proj, joinReqs]) => {
        setData(res)
        if (proj) setProjectData(proj)
        if (joinReqs) setJoinRequestsData(joinReqs)
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return
        }
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load your team workspace.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    const handleRefresh = () => {
      void loadMyTeam().catch(() => {})
    }
    window.addEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
    window.addEventListener('focus', handleRefresh)

    return () => {
      controller.abort()
      window.removeEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
      window.removeEventListener('focus', handleRefresh)
    }
  }, [loadMyTeam])

  const handleRetry = () => {
    setLoading(true)
    setError(null)
    loadMyTeam()
      .catch((err: unknown) => {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load your team workspace.',
        )
      })
      .finally(() => setLoading(false))
  }

  const handleCreateTeam = async (name: string) => {
    const created = await createTeam(name)
    await loadMyTeam()
    setBannerMessage(
      created.status === 'FORMED'
        ? `Team "${created.name}" created and marked Formed.`
        : `Team "${created.name}" created in Draft status.`,
    )
  }

  const handleAcceptInvite = async (invitationId: number) => {
    const res = await acceptTeamInvitation(invitationId)
    await loadMyTeam()
    setBannerMessage(
      res.team.status === 'FORMED'
        ? `You joined "${res.team.name}". Team formation requirements are now satisfied.`
        : `You joined "${res.team.name}".`,
    )
  }

  const handleDeclineInvite = async (invitationId: number) => {
    await declineTeamInvitation(invitationId)
    await loadMyTeam()
    setBannerMessage('Invitation declined.')
  }

  const handleSendInvite = async (payload: {
    invitee_id?: number
    identifier?: string
    message?: string
  }) => {
    await sendTeamInvitation(payload)
    await loadMyTeam()
  }

  const handleCancelInvite = async (invitationId: number) => {
    await cancelTeamInvitation(invitationId)
    await loadMyTeam()
  }

  const handleRespondJoinRequest = async (
    requestId: number,
    action: 'accept' | 'decline',
  ) => {
    const res = await respondToJoinRequest(requestId, action)
    await loadMyTeam()
    setBannerMessage(
      action === 'accept'
        ? `${res.join_request.student.full_name} joined "${res.team.name}"${res.team.status === 'FORMED' ? ' (Team is now Formed)' : ''}.`
        : `Declined ${res.join_request.student.full_name}'s join request.`,
    )
  }

  const handleTransferLeadership = async (newLeaderId: number) => {
    const updated = await transferTeamLeadership(newLeaderId)
    await loadMyTeam()
    setBannerMessage(
      `Leadership transferred to ${updated.leader?.full_name ?? 'the selected member'}.`,
    )
  }

  const handleRemoveMember = async (membershipId: number) => {
    const updated = await removeTeamMember(membershipId)
    await loadMyTeam()
    setBannerMessage(
      updated.status === 'FORMED'
        ? 'Member removed from the team.'
        : 'Member removed. Team status updated to Draft.',
    )
  }

  const handleLeaveTeam = async (newLeaderId?: number | null) => {
    const res = await leaveMyTeam(newLeaderId)
    await loadMyTeam()
    setEditingName(false)
    setBannerMessage(
      res.disbanded
        ? 'You left the team. Because you were the final member, the team has been disbanded.'
        : 'You have left the team.',
    )
  }

  const handleRenameSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!data?.team) return
    const trimmed = draftName.trim()
    if (!trimmed) {
      setRenameError('Team name cannot be blank.')
      return
    }
    setRenaming(true)
    setRenameError(null)
    try {
      const updated = await renameTeam(data.team.id, trimmed)
      await loadMyTeam()
      setEditingName(false)
      setBannerMessage(`Team renamed to "${updated.name}".`)
    } catch (err) {
      setRenameError(
        err instanceof Error ? err.message : 'Unable to rename team.',
      )
    } finally {
      setRenaming(false)
    }
  }

  const activeTeam = data?.team ?? null
  const incomingJoinCount =
    joinRequestsData?.incoming_join_requests.length ?? 0
  const rosterLocked = Boolean(
    activeTeam &&
      (activeTeam.is_roster_locked ||
        (projectData?.project &&
          projectData.project.status !== 'COMPLETED' &&
          projectData.project.status !== 'WITHDRAWN')),
  )
  const currentStudentProfileId = activeTeam
    ? activeTeam.members.find((m) => m.student.user_id === user?.id)?.student.id
    : undefined

  return (
    <DashboardLayout
      pageTitle="My Team"
      breadcrumb="Team Formation"
      navItems={STUDENT_NAV_ITEMS}
    >
      <div className="space-y-6">
        <div
          className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold shadow-2xs"
          role="tablist"
          aria-label="Team workspace views"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'workspace'}
            onClick={() => switchTab('workspace')}
            className={`cursor-pointer rounded-lg px-4 py-2 transition ${
              activeTab === 'workspace'
                ? 'bg-university-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-cool-grey hover:text-charcoal'
            }`}
          >
            Team Workspace
            {activeTeam?.is_leader && incomingJoinCount > 0
              ? ` (${incomingJoinCount} Requests)`
              : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'search'}
            onClick={() => switchTab('search')}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-4 py-2 transition ${
              activeTab === 'search'
                ? 'bg-university-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-cool-grey hover:text-charcoal'
            }`}
          >
            <SearchIcon className="h-3.5 w-3.5" />
            Search &amp; Join Teams
          </button>
        </div>
        {bannerMessage && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 shadow-2xs">
            <div className="flex items-center gap-2.5">
              <CheckCircleIcon className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{bannerMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerMessage(null)}
              className="cursor-pointer text-xs font-semibold text-emerald-700 hover:underline"
            >
              Dismiss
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
              onClick={handleRetry}
              className="cursor-pointer rounded-lg border border-rose-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              Retry
            </button>
          </div>
        )}

        {loading && (
          <div
            aria-label="Loading team workspace"
            className="space-y-6 animate-pulse"
          >
            <div className="h-44 rounded-2xl bg-navy-900/15" />
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="h-64 rounded-2xl bg-white p-6 lg:col-span-7" />
              <div className="h-64 rounded-2xl bg-white p-6 lg:col-span-5" />
            </div>
          </div>
        )}

        {/* Search & Join Teams Tab */}
        {!loading && !error && activeTab === 'search' && (
          <SearchJoinTeamsPanel
            hasActiveTeam={Boolean(activeTeam)}
            activeTeamName={activeTeam?.name}
            onRequestSubmitted={(teamName) => {
              setBannerMessage(
                `Applied to join "${teamName}". The team leader has been notified.`,
              )
              void loadMyTeam()
            }}
          />
        )}

        {/* Un-teamed State: Create Team + Incoming Invitations */}
        {!loading && !error && data && activeTab === 'workspace' && !activeTeam && (
          <div className="space-y-6">
            <CreateTeamCard
              policy={data.department_policy}
              onCreate={handleCreateTeam}
            />

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <IncomingInvitationsCard
                  invitations={data.incoming_invitations}
                  hasActiveTeam={false}
                  onAccept={handleAcceptInvite}
                  onDecline={handleDeclineInvite}
                />
              </div>

              <aside className="space-y-4 lg:col-span-4">
                <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
                  <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
                    Prepare While Forming
                  </p>
                  <h2 className="mt-1 text-base font-bold text-charcoal">
                    Discover Faculty &amp; Topics
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    Explore active advisors and published research topics in{' '}
                    {data.department_policy.department} while assembling your
                    team.
                  </p>
                  <div className="mt-4 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => switchTab('search')}
                      className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-university-200 bg-university-50 px-4 py-2.5 text-xs font-semibold text-university-700 transition hover:bg-university-100"
                    >
                      <span className="flex items-center gap-2">
                        <SearchIcon className="h-4 w-4 text-university-600" />
                        Search Existing Teams to Join
                      </span>
                      <ArrowRightIcon className="h-3.5 w-3.5" />
                    </button>
                    <Link
                      to="/faculty"
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-cool-grey/60 px-4 py-2.5 text-xs font-semibold text-charcoal transition hover:border-university-600 hover:bg-university-50 hover:text-university-700"
                    >
                      <span className="flex items-center gap-2">
                        <BookOpenIcon className="h-4 w-4 text-university-600" />
                        Browse Faculty Directory
                      </span>
                      <ArrowRightIcon className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      to="/opportunities"
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-cool-grey/60 px-4 py-2.5 text-xs font-semibold text-charcoal transition hover:border-university-600 hover:bg-university-50 hover:text-university-700"
                    >
                      <span className="flex items-center gap-2">
                        <TrendingUpIcon className="h-4 w-4 text-university-600" />
                        Explore Research Opportunities
                      </span>
                      <ArrowRightIcon className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </section>
              </aside>
            </div>
          </div>
        )}

        {/* Active Team State */}
        {!loading && !error && data && activeTab === 'workspace' && activeTeam && (
          <div className="space-y-6">
            {/* Polished Team Hero Header */}
            <section className="hero-banner-cobalt overflow-hidden rounded-2xl px-6 py-6 text-white sm:px-8 sm:py-7">
                <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <TeamStatusBadge status={activeTeam.status} />
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white ring-1 ring-white/20">
                        <BuildingIcon className="h-3.5 w-3.5" />
                        {activeTeam.department}
                      </span>
                      {activeTeam.is_leader && (
                        <span className="rounded-full bg-university-50 px-2.5 py-0.5 text-[11px] font-semibold text-navy-950">
                          You are Team Leader
                        </span>
                      )}
                    </div>

                    {editingName ? (
                      <form
                        onSubmit={(e) => void handleRenameSubmit(e)}
                        className="mt-2 flex flex-wrap items-center gap-2"
                      >
                        <label htmlFor="rename-team-input" className="sr-only">
                          New team name
                        </label>
                        <input
                          id="rename-team-input"
                          type="text"
                          required
                          maxLength={120}
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          className="rounded-lg border border-white/30 bg-white px-3 py-1.5 text-sm font-semibold text-charcoal focus:outline-none sm:w-72"
                        />
                        <button
                          type="submit"
                          disabled={renaming}
                          className="cursor-pointer rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-navy-950 hover:bg-university-50 disabled:opacity-60"
                        >
                          {renaming ? 'Saving...' : 'Save Name'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingName(false)
                            setRenameError(null)
                          }}
                          className="cursor-pointer rounded-lg border border-white/25 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
                        >
                          Cancel
                        </button>
                        {renameError && (
                          <p className="w-full text-xs text-rose-200">
                            {renameError}
                          </p>
                        )}
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-center gap-3">
                        <h2 className="truncate text-2xl font-bold tracking-tight text-white sm:text-3xl">
                          {activeTeam.name}
                        </h2>
                        {activeTeam.is_leader && (
                          <button
                            type="button"
                            onClick={() => {
                              setDraftName(activeTeam.name)
                              setEditingName(true)
                              setRenameError(null)
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-medium text-white/90 ring-1 ring-white/20 transition hover:bg-white/20"
                          >
                            <PencilIcon className="h-3 w-3" />
                            Rename
                          </button>
                        )}
                      </div>
                    )}

                    <p className="text-xs text-white/80">
                      Created{' '}
                      {new Date(activeTeam.created_at).toLocaleDateString()}
                      {activeTeam.formed_at
                        ? ` · Formed ${new Date(activeTeam.formed_at).toLocaleDateString()}`
                        : ''}
                    </p>
                  </div>

                  {/* Leader Preview + Detail Route Link */}
                  <div className="flex flex-wrap items-center gap-3">
                    {activeTeam.leader && (
                      <div className="flex items-center gap-3 rounded-xl bg-white/10 px-4 py-2.5 ring-1 ring-white/15">
                        <UserAvatar
                          src={activeTeam.leader.profile_picture}
                          firstName={activeTeam.leader.first_name}
                          lastName={activeTeam.leader.last_name}
                          fullName={activeTeam.leader.full_name}
                          email={activeTeam.leader.email}
                          size="sm"
                          shape="circle"
                          tone="soft"
                        />
                        <div className="min-w-0">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-university-50">
                            Team Leader
                          </p>
                          <p className="truncate text-sm font-semibold text-white">
                            {activeTeam.leader.full_name}
                          </p>
                        </div>
                      </div>
                    )}
                    <Link
                      to={`/teams/${activeTeam.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-navy-950 shadow-2xs transition hover:bg-university-50"
                    >
                      <UsersIcon className="h-4 w-4" />
                      Team Details
                    </Link>
                  </div>
                </div>
            </section>

            {/* Project Initialization & Supervision Workflow Bridge */}
            {projectData?.project ? (
              <TeamProjectSummaryCard
                project={projectData.project}
                isLeader={activeTeam.is_leader}
                onProjectUpdated={(updated) => {
                  setProjectData((prev) =>
                    prev
                      ? { ...prev, project: updated, can_initialize: false }
                      : prev,
                  )
                  void loadMyTeam()
                }}
                onProjectWithdrawn={() => {
                  void loadMyTeam()
                }}
              />
            ) : activeTeam.status === 'FORMED' ? (
              activeTeam.is_leader ? (
                <InitializeProjectCard
                  team={activeTeam}
                  activeTermName={projectData?.active_term?.name}
                  onCreated={(created) => {
                    setProjectData((prev) =>
                      prev
                        ? { ...prev, project: created, can_initialize: false }
                        : prev,
                    )
                    setBannerMessage(
                      `Project "${created.title}" initialized. You can now request a faculty supervisor.`,
                    )
                    void loadMyTeam()
                  }}
                />
              ) : (
                <section className="rounded-2xl border border-university-200/80 bg-white p-6 shadow-2xs">
                  <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
                    Team Formed · Next Step
                  </p>
                  <h2 className="mt-1 text-base font-bold text-charcoal">
                    Waiting for Team Leader to Initialize Project
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Your team satisfies department rules. Team Leader{' '}
                    <strong>{activeTeam.leader?.full_name}</strong> can now
                    initialize your Thesis or Capstone project and send
                    supervision requests to faculty advisors.
                  </p>
                </section>
              )
            ) : null}

            {/* Main Workspace Grid */}
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-7">
                <TeamFormationProgress
                  status={activeTeam.status}
                  compliance={activeTeam.department_policy}
                />

                <TeamMembersCard
                  team={activeTeam}
                  currentStudentProfileId={currentStudentProfileId}
                  rosterLocked={rosterLocked}
                  onTransferLeadership={handleTransferLeadership}
                  onRemoveMember={handleRemoveMember}
                  onLeaveTeam={handleLeaveTeam}
                />
              </div>

              <div className="space-y-6 lg:col-span-5">
                {activeTeam.is_leader && (
                  <IncomingJoinRequestsCard
                    requests={joinRequestsData?.incoming_join_requests ?? []}
                    rosterLocked={rosterLocked}
                    isFull={!activeTeam.department_policy.can_invite_more}
                    onRespond={handleRespondJoinRequest}
                  />
                )}

                {activeTeam.is_leader ? (
                  <InviteMemberPanel
                    team={activeTeam}
                    onSendInvite={handleSendInvite}
                    onCancelInvite={handleCancelInvite}
                  />
                ) : (
                  <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
                    <h2 className="text-base font-bold text-charcoal">
                      Invitation Controls
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      Only the Team Leader (
                      <strong className="font-semibold text-charcoal">
                        {activeTeam.leader?.full_name}
                      </strong>
                      ) can invite new members, cancel invitations, or remove
                      members.
                    </p>
                  </section>
                )}

                {data.incoming_invitations.length > 0 && (
                  <IncomingInvitationsCard
                    invitations={data.incoming_invitations}
                    hasActiveTeam
                    onAccept={handleAcceptInvite}
                    onDecline={handleDeclineInvite}
                  />
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}
