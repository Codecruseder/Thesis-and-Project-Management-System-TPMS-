import { useEffect, useState, type FormEvent } from 'react'
import { searchEligibleStudents } from '../../api/teams'
import type {
  TeamDetail,
  TeamStudentSummary,
} from '../../types/team'
import { UserAvatar } from '../UserAvatar'
import { ClockIcon, SearchIcon, UserPlusIcon, XIcon } from '../icons'
import { InvitationStatusBadge } from './TeamStatusBadge'

interface InviteMemberPanelProps {
  team: TeamDetail
  onSendInvite: (payload: {
    invitee_id?: number
    identifier?: string
    message?: string
  }) => Promise<void>
  onCancelInvite: (invitationId: number) => Promise<void>
}

export function InviteMemberPanel({
  team,
  onSendInvite,
  onCancelInvite,
}: InviteMemberPanelProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [candidates, setCandidates] = useState<TeamStudentSummary[]>([])
  const [searching, setSearching] = useState(false)
  const [selectedStudent, setSelectedStudent] =
    useState<TeamStudentSummary | null>(null)
  const [manualIdentifier, setManualIdentifier] = useState('')
  const [message, setMessage] = useState('')

  const [sending, setSending] = useState(false)
  const [cancellingId, setCancellingId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const isRosterLocked = Boolean(team.is_roster_locked)
  const canInviteMore =
    team.department_policy.can_invite_more && !isRosterLocked

  useEffect(() => {
    const trimmed = searchQuery.trim()
    if (!canInviteMore || trimmed.length < 2) {
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setSearching(true)
      searchEligibleStudents(trimmed, controller.signal)
        .then((list) => {
          setCandidates(list)
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setCandidates([])
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setSearching(false)
          }
        })
    }, 250)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [canInviteMore, searchQuery])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setNotice(null)

    if (!selectedStudent && !manualIdentifier.trim()) {
      setError('Search and select an eligible student, or enter a Student ID / email.')
      return
    }

    setSending(true)
    try {
      await onSendInvite(
        selectedStudent
          ? { invitee_id: selectedStudent.id, message: message.trim() }
          : { identifier: manualIdentifier.trim(), message: message.trim() },
      )
      setNotice(
        selectedStudent
          ? `Invitation sent to ${selectedStudent.full_name}.`
          : 'Invitation sent successfully.',
      )
      setSelectedStudent(null)
      setManualIdentifier('')
      setSearchQuery('')
      setCandidates([])
      setMessage('')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to send invitation. Please verify eligibility.',
      )
    } finally {
      setSending(false)
    }
  }

  const handleCancel = async (invitationId: number) => {
    setCancellingId(invitationId)
    setError(null)
    setNotice(null)
    try {
      await onCancelInvite(invitationId)
      setNotice('Pending invitation cancelled.')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to cancel invitation.',
      )
    } finally {
      setCancellingId(null)
    }
  }

  return (
    <section className="space-y-6 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-university-50 text-university-600">
            <UserPlusIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-charcoal">
              Invite Team Members
            </h2>
            <p className="text-xs text-slate-500">
              {team.department_policy.require_same_department
                ? `Invite active un-teamed students in ${team.department}`
                : 'Invite active un-teamed students'}
            </p>
          </div>
        </div>
        <span className="rounded-md bg-cool-grey px-2.5 py-1 text-xs font-semibold text-slate-700">
          {team.department_policy.remaining_slots}{' '}
          {team.department_policy.remaining_slots === 1 ? 'slot' : 'slots'} left
        </span>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {!canInviteMore ? (
        <div className="rounded-xl border border-slate-200 bg-cool-grey/70 p-4 text-xs leading-relaxed text-slate-700">
          {isRosterLocked
            ? 'Invitations are disabled because your team roster is locked while an active project or supervision request is in progress.'
            : team.department_policy.is_oversized
              ? `Invitations are disabled because your team currently exceeds the ${team.department} maximum size of ${team.department_policy.max_team_size} members.`
              : `Your team has reached the ${team.department} maximum capacity of ${team.department_policy.max_team_size} confirmed members.`}
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {selectedStudent ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-university-200 bg-university-50/70 p-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <UserAvatar
                  src={selectedStudent.profile_picture}
                  firstName={selectedStudent.first_name}
                  lastName={selectedStudent.last_name}
                  fullName={selectedStudent.full_name}
                  email={selectedStudent.email}
                  size="sm"
                  shape="circle"
                  tone="navy"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-charcoal">
                    {selectedStudent.full_name}
                  </p>
                  <p className="truncate text-xs text-slate-600">
                    {selectedStudent.student_id} &middot;{' '}
                    {selectedStudent.batch_or_semester}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                aria-label="Clear selected student"
                className="cursor-pointer rounded-lg p-1.5 text-slate-500 transition hover:bg-white hover:text-charcoal"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="eligible-student-search"
                  className="block text-xs font-semibold text-charcoal"
                >
                  Search Eligible Students in {team.department}
                </label>
                <div className="relative mt-1.5">
                  <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="eligible-student-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => {
                      const next = e.target.value
                      setSearchQuery(next)
                      if (next.trim().length < 2) {
                        setCandidates([])
                        setSearching(false)
                      }
                    }}
                    placeholder="Type at least 2 characters (name, student ID, or email)..."
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-4 pl-10 text-sm text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none"
                  />
                </div>

                {searchQuery.trim().length >= 2 && (
                  <div className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xs">
                    {searching ? (
                      <p className="px-4 py-3 text-xs text-slate-500">
                        Searching eligible students...
                      </p>
                    ) : candidates.length === 0 ? (
                      <p className="px-4 py-3 text-xs text-slate-500">
                        No un-teamed eligible students in {team.department}{' '}
                        matched &ldquo;{searchQuery.trim()}&rdquo;.
                      </p>
                    ) : (
                      <ul className="divide-y divide-slate-100">
                        {candidates.map((candidate) => (
                          <li key={candidate.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedStudent(candidate)
                                setManualIdentifier('')
                                setError(null)
                              }}
                              className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left transition hover:bg-university-50/70"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <UserAvatar
                                  src={candidate.profile_picture}
                                  firstName={candidate.first_name}
                                  lastName={candidate.last_name}
                                  fullName={candidate.full_name}
                                  email={candidate.email}
                                  size="xs"
                                  shape="circle"
                                  tone="soft"
                                />
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-charcoal">
                                    {candidate.full_name}
                                  </p>
                                  <p className="truncate text-xs text-slate-500">
                                    {candidate.student_id} &middot;{' '}
                                    {candidate.batch_or_semester}
                                  </p>
                                </div>
                              </div>
                              <span className="shrink-0 text-xs font-semibold text-university-600">
                                Select
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="manual-invite-identifier"
                  className="block text-xs font-semibold text-charcoal"
                >
                  Or Enter Student ID / University Email Directly
                </label>
                <input
                  id="manual-invite-identifier"
                  type="text"
                  value={manualIdentifier}
                  onChange={(e) => setManualIdentifier(e.target.value)}
                  placeholder="e.g. CSE-2026-002 or student@university.edu"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="invite-message"
              className="block text-xs font-semibold text-charcoal"
            >
              Optional Invitation Note
            </label>
            <input
              id="invite-message"
              type="text"
              maxLength={300}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Briefly mention your planned research area or collaboration note..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={sending}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-university-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            <UserPlusIcon className="h-4 w-4" />
            {sending ? 'Sending Invitation...' : 'Send Invitation'}
          </button>
        </form>
      )}

      {/* Outgoing Pending Invitations */}
      <div className="border-t border-slate-100 pt-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-charcoal">
            Outgoing Pending Invitations
          </h3>
          <span className="text-xs font-medium text-slate-500">
            {team.pending_invitations.length} pending
          </span>
        </div>

        {team.pending_invitations.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-slate-200 bg-cool-grey/50 px-4 py-4 text-xs text-slate-500">
            No outgoing invitations are waiting for a response.
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {team.pending_invitations.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-cool-grey/50 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar
                    src={inv.invitee.profile_picture}
                    firstName={inv.invitee.first_name}
                    lastName={inv.invitee.last_name}
                    fullName={inv.invitee.full_name}
                    email={inv.invitee.email}
                    size="sm"
                    shape="circle"
                    tone="soft"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-charcoal">
                        {inv.invitee.full_name}
                      </p>
                      <InvitationStatusBadge status={inv.status} />
                    </div>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                      <span>{inv.invitee.student_id}</span>
                      <span>&middot;</span>
                      <ClockIcon className="h-3 w-3" />
                      <span>
                        Sent {new Date(inv.created_at).toLocaleDateString()}
                      </span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={cancellingId === inv.id}
                  onClick={() => void handleCancel(inv.id)}
                  className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {cancellingId === inv.id ? 'Cancelling...' : 'Cancel Invite'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
