import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApiError } from '../../api/client'
import {
  acceptTeamInvitation,
  declineTeamInvitation,
  fetchMyTeam,
  fetchTeamDetail,
} from '../../api/teams'
import { DashboardLayout } from '../../components/DashboardLayout'
import { UserAvatar } from '../../components/UserAvatar'
import {
  ArrowLeftIcon,
  BuildingIcon,
  CheckCircleIcon,
  MailIcon,
  XIcon,
} from '../../components/icons'
import { TeamFormationProgress } from '../../components/teams/TeamFormationProgress'
import { TeamMembersCard } from '../../components/teams/TeamMembersCard'
import { TeamStatusBadge } from '../../components/teams/TeamStatusBadge'
import { STUDENT_NAV_ITEMS } from '../../constants/studentNav'
import type { TeamDetail, TeamInvitation } from '../../types/team'

export function TeamDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const numericId = Number(id)
  const invalidId = !Number.isInteger(numericId) || numericId <= 0

  const [team, setTeam] = useState<TeamDetail | null>(null)
  const [matchingInvite, setMatchingInvite] = useState<TeamInvitation | null>(
    null,
  )
  const [viewerHasActiveTeam, setViewerHasActiveTeam] = useState(false)
  const [loading, setLoading] = useState(!invalidId)
  const [error, setError] = useState<string | null>(
    invalidId ? 'Invalid team URL.' : null,
  )
  const [responding, setResponding] = useState(false)

  useEffect(() => {
    if (invalidId) return
    const controller = new AbortController()

    Promise.all([
      fetchTeamDetail(numericId, controller.signal),
      fetchMyTeam(controller.signal),
    ])
      .then(([teamDetail, myTeam]) => {
        setTeam(teamDetail)
        setViewerHasActiveTeam(Boolean(myTeam.team))
        const invite =
          myTeam.incoming_invitations.find(
            (item) => item.team_id === teamDetail.id,
          ) ?? null
        setMatchingInvite(invite)
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return
        }
        if (err instanceof ApiError && err.status === 403) {
          setError('You do not have permission to view this team.')
        } else if (err instanceof ApiError && err.status === 404) {
          setError('Team not found or no longer active.')
        } else {
          setError(
            err instanceof Error ? err.message : 'Unable to load team details.',
          )
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [invalidId, numericId])

  const handleAccept = async () => {
    if (!matchingInvite) return
    setResponding(true)
    setError(null)
    try {
      await acceptTeamInvitation(matchingInvite.id)
      navigate('/team', { replace: true })
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to accept invitation.',
      )
      setResponding(false)
    }
  }

  const handleDecline = async () => {
    if (!matchingInvite) return
    setResponding(true)
    setError(null)
    try {
      await declineTeamInvitation(matchingInvite.id)
      navigate('/team', { replace: true })
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to decline invitation.',
      )
      setResponding(false)
    }
  }

  return (
    <DashboardLayout
      pageTitle={team ? team.name : 'Team Details'}
      breadcrumb="Team Formation / Details"
      navItems={STUDENT_NAV_ITEMS}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/team"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-charcoal shadow-2xs transition hover:bg-university-50 hover:text-university-600"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            Back to My Team
          </Link>
        </div>

        {loading && (
          <div className="animate-pulse space-y-6">
            <div className="h-40 rounded-2xl bg-navy-900/15" />
            <div className="h-56 rounded-2xl bg-white p-6" />
          </div>
        )}

        {!loading && error && (
          <section className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-2xs">
            <h2 className="text-lg font-bold text-charcoal">
              Team Details Unavailable
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">{error}</p>
            <Link
              to="/team"
              className="mt-5 inline-flex rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700"
            >
              Return to My Team
            </Link>
          </section>
        )}

        {!loading && !error && team && (
          <div className="space-y-6">
            {/* Hero Summary */}
            <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
              <div className="bg-linear-to-r from-navy-950 via-navy-900 to-university-600 px-6 py-7 text-white sm:px-8">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <TeamStatusBadge status={team.status} />
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white ring-1 ring-white/20">
                        <BuildingIcon className="h-3.5 w-3.5" />
                        {team.department}
                      </span>
                    </div>
                    <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                      {team.name}
                    </h2>
                    <p className="text-xs text-white/80">
                      Created {new Date(team.created_at).toLocaleDateString()}
                      {team.formed_at
                        ? ` · Formed ${new Date(team.formed_at).toLocaleDateString()}`
                        : ''}
                    </p>
                  </div>

                  {team.leader && (
                    <div className="flex items-center gap-3 rounded-xl bg-white/10 px-4 py-2.5 ring-1 ring-white/15">
                      <UserAvatar
                        src={team.leader.profile_picture}
                        firstName={team.leader.first_name}
                        lastName={team.leader.last_name}
                        fullName={team.leader.full_name}
                        email={team.leader.email}
                        size="sm"
                        shape="circle"
                        tone="soft"
                      />
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-university-50">
                          Team Leader
                        </p>
                        <p className="text-sm font-semibold text-white">
                          {team.leader.full_name}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Pending Invitation Action Banner for Invited Students */}
            {matchingInvite && (
              <section className="rounded-2xl border border-university-200 bg-university-50/70 p-6 shadow-2xs">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-university-600 text-white">
                      <MailIcon className="h-5 w-5" />
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-charcoal">
                        You Are Invited to Join {team.name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-600">
                        Invited by {matchingInvite.invited_by.full_name} (
                        {matchingInvite.invited_by.student_id}).
                        {matchingInvite.message
                          ? ` "${matchingInvite.message}"`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={responding || viewerHasActiveTeam}
                      onClick={() => void handleAccept()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-university-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <CheckCircleIcon className="h-4 w-4" />
                      {viewerHasActiveTeam
                        ? 'Already in an Active Team'
                        : 'Accept Invitation'}
                    </button>
                    <button
                      type="button"
                      disabled={responding}
                      onClick={() => void handleDecline()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                    >
                      <XIcon className="h-4 w-4" />
                      Decline
                    </button>
                  </div>
                </div>
              </section>
            )}

            <TeamFormationProgress
              status={team.status}
              compliance={team.department_policy}
            />

            <TeamMembersCard team={team} readOnly />
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}
