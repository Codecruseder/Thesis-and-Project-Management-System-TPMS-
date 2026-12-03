import { useState } from 'react'
import type { TeamDetail, TeamMembership } from '../../types/team'
import { UserAvatar } from '../UserAvatar'
import { CrownIcon, LogOutIcon, TrashIcon, UsersIcon } from '../icons'
import { MembershipRoleBadge } from './TeamStatusBadge'

interface TeamMembersCardProps {
  team: TeamDetail
  currentStudentProfileId?: number
  readOnly?: boolean
  rosterLocked?: boolean
  rosterLockReason?: string
  onTransferLeadership?: (newLeaderId: number) => Promise<void>
  onRemoveMember?: (membershipId: number) => Promise<void>
  onLeaveTeam?: (newLeaderId?: number | null) => Promise<void>
}

export function TeamMembersCard({
  team,
  currentStudentProfileId,
  readOnly = false,
  rosterLocked = false,
  rosterLockReason = 'Team roster is locked while a project is active.',
  onTransferLeadership,
  onRemoveMember,
  onLeaveTeam,
}: TeamMembersCardProps) {
  const [confirmRemove, setConfirmRemove] = useState<TeamMembership | null>(null)
  const [confirmTransfer, setConfirmTransfer] = useState<TeamMembership | null>(null)
  const [leavePanelOpen, setLeavePanelOpen] = useState(false)
  const [selectedSuccessorId, setSelectedSuccessorId] = useState<string>('')
  const [actionBusy, setActionBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const otherMembers = team.members.filter(
    (m) => m.student.id !== currentStudentProfileId,
  )
  const isViewerMember = team.members.some(
    (m) => m.student.id === currentStudentProfileId,
  )
  const isFinalMember = team.members.length <= 1

  const runMemberAction = async (fn: () => Promise<void>) => {
    setActionBusy(true)
    setActionError(null)
    try {
      await fn()
      setConfirmRemove(null)
      setConfirmTransfer(null)
      setLeavePanelOpen(false)
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to update team membership. Please try again.',
      )
    } finally {
      setActionBusy(false)
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-university-50 text-university-600">
            <UsersIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-charcoal">
              Confirmed Team Members
            </h2>
            <p className="text-xs text-slate-500">
              {team.members.length}{' '}
              {team.members.length === 1 ? 'member' : 'members'} in {team.department}
            </p>
          </div>
        </div>

        {!readOnly && isViewerMember && onLeaveTeam && (
          <button
            type="button"
            disabled={actionBusy || rosterLocked}
            title={rosterLocked ? rosterLockReason : undefined}
            onClick={() => {
              if (rosterLocked) return
              setLeavePanelOpen((prev) => !prev)
              setConfirmRemove(null)
              setConfirmTransfer(null)
              setActionError(null)
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <LogOutIcon className="h-3.5 w-3.5" />
            Leave Team
          </button>
        )}
      </div>

      {!readOnly && rosterLocked && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs font-medium text-amber-900">
          {rosterLockReason}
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

      {/* Confirm Leave Team Drawer */}
      {!readOnly && leavePanelOpen && onLeaveTeam && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/70 p-4">
          <p className="text-sm font-semibold text-rose-900">
            {isFinalMember
              ? 'Disband Team & Leave?'
              : team.is_leader
                ? 'Transfer Leadership & Leave Team?'
                : 'Leave This Team?'}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-rose-800">
            {isFinalMember
              ? 'You are the final confirmed member. Leaving will disband the team and automatically cancel any pending invitations.'
              : team.is_leader
                ? 'As Team Leader, leaving will transfer leadership to another confirmed member. If your team drops below the department minimum, its status will revert to Draft.'
                : 'You will no longer be a member of this team. If the team falls below the department minimum size, it will revert to Draft status.'}
          </p>

          {team.is_leader && otherMembers.length > 0 && (
            <div className="mt-3">
              <label
                htmlFor="leave-successor-select"
                className="block text-xs font-semibold text-rose-900"
              >
                New Team Leader (optional — defaults to longest-tenured member)
              </label>
              <select
                id="leave-successor-select"
                value={selectedSuccessorId}
                onChange={(e) => setSelectedSuccessorId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-600 focus:outline-none sm:max-w-sm"
              >
                <option value="">
                  Auto-assign earliest confirmed member ({otherMembers[0].student.full_name})
                </option>
                {otherMembers.map((m) => (
                  <option key={m.student.id} value={m.student.id}>
                    {m.student.full_name} ({m.student.student_id})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={actionBusy}
              onClick={() =>
                void runMemberAction(() =>
                  onLeaveTeam(
                    selectedSuccessorId ? Number(selectedSuccessorId) : null,
                  ),
                )
              }
              className="cursor-pointer rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {actionBusy ? 'Leaving...' : 'Confirm Leave Team'}
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setLeavePanelOpen(false)}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Confirm Leadership Transfer */}
      {!readOnly && confirmTransfer && onTransferLeadership && (
        <div className="mt-4 rounded-xl border border-university-200 bg-university-50/70 p-4">
          <p className="text-sm font-semibold text-navy-950">
            Transfer Leadership to {confirmTransfer.student.full_name}?
          </p>
          <p className="mt-1 text-xs text-slate-700">
            {confirmTransfer.student.full_name} will gain leader permissions to
            invite members, manage membership, and rename the team. Your role
            will become Member.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={actionBusy}
              onClick={() =>
                void runMemberAction(() =>
                  onTransferLeadership(confirmTransfer.student.id),
                )
              }
              className="cursor-pointer rounded-lg bg-navy-950 px-4 py-2 text-xs font-semibold text-white transition hover:bg-navy-900 disabled:opacity-60"
            >
              {actionBusy ? 'Transferring...' : 'Confirm Leadership Transfer'}
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setConfirmTransfer(null)}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Confirm Remove Member */}
      {!readOnly && confirmRemove && onRemoveMember && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/70 p-4">
          <p className="text-sm font-semibold text-rose-900">
            Remove {confirmRemove.student.full_name} from the team?
          </p>
          <p className="mt-1 text-xs text-rose-800">
            Removing this member may change team formation status back to Draft
            if membership falls below the department minimum.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={actionBusy}
              onClick={() =>
                void runMemberAction(() => onRemoveMember(confirmRemove.id))
              }
              className="cursor-pointer rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
            >
              {actionBusy ? 'Removing...' : 'Confirm Remove'}
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setConfirmRemove(null)}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {team.members.map((member) => {
          const isSelf = member.student.id === currentStudentProfileId
          const showLeaderControls =
            !readOnly && team.is_leader && !isSelf && member.role !== 'LEADER'

          return (
            <article
              key={member.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-cool-grey/40 p-4 transition hover:border-university-600/30 hover:bg-white"
            >
              <div className="flex items-start gap-3.5">
                <UserAvatar
                  src={member.student.profile_picture}
                  firstName={member.student.first_name}
                  lastName={member.student.last_name}
                  fullName={member.student.full_name}
                  email={member.student.email}
                  size="md"
                  shape="rounded"
                  tone={member.role === 'LEADER' ? 'navy' : 'soft'}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-sm font-bold text-charcoal">
                      {member.student.full_name}
                      {isSelf && (
                        <span className="ml-1 text-xs font-medium text-slate-500">
                          (You)
                        </span>
                      )}
                    </h3>
                    <MembershipRoleBadge role={member.role} />
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-university-700">
                    {member.student.student_id} &middot;{' '}
                    {member.student.batch_or_semester}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {member.student.email}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                <span>
                  Joined {new Date(member.joined_at).toLocaleDateString()}
                </span>

                {showLeaderControls && (
                  <div className="flex items-center gap-1.5">
                    {onTransferLeadership && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => {
                          setConfirmTransfer(member)
                          setConfirmRemove(null)
                          setLeavePanelOpen(false)
                          setActionError(null)
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-semibold text-navy-950 transition hover:border-university-600 hover:text-university-700"
                      >
                        <CrownIcon className="h-3 w-3" />
                        Make Leader
                      </button>
                    )}
                    {onRemoveMember && (
                      <button
                        type="button"
                        disabled={actionBusy || rosterLocked}
                        title={rosterLocked ? rosterLockReason : undefined}
                        onClick={() => {
                          if (rosterLocked) return
                          setConfirmRemove(member)
                          setConfirmTransfer(null)
                          setLeavePanelOpen(false)
                          setActionError(null)
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1 font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <TrashIcon className="h-3 w-3" />
                        Remove
                      </button>
                    )}
                  </div>
                )}
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
