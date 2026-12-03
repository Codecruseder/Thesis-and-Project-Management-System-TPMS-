import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { TeamInvitation } from '../../types/team'
import { UserAvatar } from '../UserAvatar'
import { ArrowRightIcon, CheckCircleIcon, MailIcon, XIcon } from '../icons'
import { TeamStatusBadge } from './TeamStatusBadge'

interface IncomingInvitationsCardProps {
  invitations: TeamInvitation[]
  hasActiveTeam: boolean
  onAccept: (invitationId: number) => Promise<void>
  onDecline: (invitationId: number) => Promise<void>
}

export function IncomingInvitationsCard({
  invitations,
  hasActiveTeam,
  onAccept,
  onDecline,
}: IncomingInvitationsCardProps) {
  const [busyId, setBusyId] = useState<number | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const runAction = async (
    invitationId: number,
    fn: (id: number) => Promise<void>,
  ) => {
    setBusyId(invitationId)
    setActionError(null)
    try {
      await fn(invitationId)
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to update invitation. Please try again.',
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-university-50 text-university-600">
            <MailIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-charcoal">
              Incoming Team Invitations
            </h2>
            <p className="text-xs text-slate-500">
              Review invitations from peer team leaders in your department
            </p>
          </div>
        </div>
        <span className="rounded-full bg-university-50 px-3 py-1 text-xs font-semibold text-university-700 ring-1 ring-university-100">
          {invitations.length} Pending
        </span>
      </div>

      {hasActiveTeam && invitations.length > 0 && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          You already belong to an active team. Leave your current team before
          accepting another team invitation.
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {actionError}
        </div>
      )}

      {invitations.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-cool-grey/60 p-6 text-center">
          <p className="text-sm font-semibold text-charcoal">
            No pending invitations
          </p>
          <p className="mt-1 text-xs text-slate-500">
            When a team leader in your department invites you to join their
            team, the invitation will appear here.
          </p>
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          {invitations.map((inv) => {
            const isBusy = busyId === inv.id
            const teamAtCapacity =
              inv.team_compliance.current_member_count >=
              inv.team_compliance.max_team_size
            const acceptDisabled = isBusy || hasActiveTeam || teamAtCapacity

            return (
              <article
                key={inv.id}
                className="rounded-xl border border-slate-200 bg-cool-grey/50 p-4 transition hover:border-university-600/35 hover:bg-white sm:p-5"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/teams/${inv.team_id}`}
                        className="text-base font-bold text-charcoal transition hover:text-university-600 hover:underline"
                      >
                        {inv.team_name}
                      </Link>
                      <TeamStatusBadge status={inv.team_status} />
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {inv.team_compliance.current_member_count} /{' '}
                        {inv.team_compliance.max_team_size} members
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5 text-xs text-slate-600">
                      <UserAvatar
                        src={inv.invited_by.profile_picture}
                        firstName={inv.invited_by.first_name}
                        lastName={inv.invited_by.last_name}
                        fullName={inv.invited_by.full_name}
                        email={inv.invited_by.email}
                        size="xs"
                        shape="circle"
                        tone="navy"
                      />
                      <span>
                        Invited by{' '}
                        <strong className="font-semibold text-charcoal">
                          {inv.invited_by.full_name}
                        </strong>{' '}
                        ({inv.invited_by.student_id}) &middot;{' '}
                        {inv.team_department}
                      </span>
                    </div>

                    {inv.message && (
                      <p className="rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs italic text-slate-700">
                        &ldquo;{inv.message}&rdquo;
                      </p>
                    )}

                    <Link
                      to={`/teams/${inv.team_id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-university-600 hover:underline"
                    >
                      Inspect team roster
                      <ArrowRightIcon className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-stretch">
                    <button
                      type="button"
                      disabled={acceptDisabled}
                      onClick={() => void runAction(inv.id, onAccept)}
                      className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-university-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <CheckCircleIcon className="h-3.5 w-3.5" />
                      {isBusy
                        ? 'Processing...'
                        : teamAtCapacity
                          ? 'Team Full'
                          : 'Accept Invitation'}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void runAction(inv.id, onDecline)}
                      className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <XIcon className="h-3.5 w-3.5" />
                      Decline
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
