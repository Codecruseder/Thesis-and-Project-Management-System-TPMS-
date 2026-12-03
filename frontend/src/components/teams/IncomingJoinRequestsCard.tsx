import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../../api/client'
import type { TeamJoinRequest } from '../../types/team'
import { UserAvatar } from '../UserAvatar'
import { CheckCircleIcon, UserCheckIcon } from '../icons'

interface IncomingJoinRequestsCardProps {
  requests: TeamJoinRequest[]
  rosterLocked: boolean
  isFull: boolean
  onRespond: (requestId: number, action: 'accept' | 'decline') => Promise<void>
}

export function IncomingJoinRequestsCard({
  requests,
  rosterLocked,
  isFull,
  onRespond,
}: IncomingJoinRequestsCardProps) {
  const [respondingId, setRespondingId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleAction = async (
    requestId: number,
    action: 'accept' | 'decline',
  ) => {
    setError(null)
    setRespondingId(requestId)
    try {
      await onRespond(requestId, action)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to update join request.',
      )
    } finally {
      setRespondingId(null)
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-university-50 text-university-600">
            <UserCheckIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-charcoal">
              Incoming Join Requests
            </h2>
            <p className="text-xs text-slate-500">
              Students who applied to join your team
            </p>
          </div>
        </div>
        <span className="rounded-full bg-university-50 px-2.5 py-1 text-xs font-bold text-university-700 tabular-nums">
          {requests.length}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
        >
          {error}
        </div>
      )}

      {requests.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-cool-grey/60 p-5 text-center text-xs text-slate-500">
          No pending join requests for your team right now.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {requests.map((req) => {
            const approveDisabled =
              respondingId === req.id || rosterLocked || isFull
            return (
              <li
                key={req.id}
                className="info-box-3d rounded-xl border border-slate-200/80 bg-cool-grey/50 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <UserAvatar
                      src={req.student.profile_picture}
                      firstName={req.student.first_name}
                      lastName={req.student.last_name}
                      fullName={req.student.full_name}
                      email={req.student.email}
                      size="sm"
                      shape="circle"
                      tone="navy"
                    />
                    <div>
                      <Link
                        to={`/students/${req.student.id}`}
                        className="text-sm font-bold text-university-700 hover:underline"
                      >
                        {req.student.full_name}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {req.student.student_id} &middot; {req.student.department}{' '}
                        &middot; {req.student.batch_or_semester}
                      </p>
                    </div>
                  </div>
                </div>

                {req.message && (
                  <p className="mt-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                    {req.message}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={approveDisabled}
                    title={
                      rosterLocked
                        ? 'Team roster is locked while an active project is in progress.'
                        : isFull
                          ? 'Team has reached maximum member capacity.'
                          : undefined
                    }
                    onClick={() => void handleAction(req.id, 'accept')}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <CheckCircleIcon className="h-3.5 w-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={respondingId === req.id}
                    onClick={() => void handleAction(req.id, 'decline')}
                    className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                  >
                    Decline
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
