import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../../api/client'
import {
  facultyConfirmSupervisionAssignment,
  respondToSupervisionRequest,
} from '../../api/projects'
import type {
  SupervisionFacultySummary,
  SupervisionRequest,
} from '../../types/project'
import { UserAvatar } from '../UserAvatar'
import { CheckCircleIcon, UserCheckIcon, XIcon } from '../icons'
import {
  FacultyQuotaBadge,
  SupervisionRequestStatusBadge,
} from './ProjectStatusBadge'

interface FacultySupervisionInboxProps {
  requests: SupervisionRequest[]
  quota: SupervisionFacultySummary | null
  loading: boolean
  onResponded: (
    updated: SupervisionRequest,
    updatedQuota: SupervisionFacultySummary | null,
  ) => void
}

export function FacultySupervisionInbox({
  requests,
  quota,
  loading,
  onResponded,
}: FacultySupervisionInboxProps) {
  const [filterTab, setFilterTab] = useState<'pending' | 'all'>('pending')
  const [modalTarget, setModalTarget] = useState<{
    req: SupervisionRequest
    action: 'accept' | 'decline'
  } | null>(null)
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [confirmingId, setConfirmingId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const pendingRequests = requests.filter((r) => r.status === 'PENDING_FACULTY')
  const displayedRequests = filterTab === 'pending' ? pendingRequests : requests
  const quotaFull = (quota?.available_slots ?? 1) <= 0

  const handleOpenModal = (
    req: SupervisionRequest,
    action: 'accept' | 'decline',
  ) => {
    setModalTarget({ req, action })
    setNote('')
    setError(null)
  }

  const executeDecision = async (selfConfirm: boolean) => {
    if (!modalTarget) return
    setSubmitting(true)
    setError(null)
    try {
      const res = await respondToSupervisionRequest(
        modalTarget.req.id,
        modalTarget.action,
        note.trim(),
        selfConfirm,
      )
      onResponded(res.supervision_request, res.quota)
      setModalTarget(null)
      setNote('')
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to submit your supervision response.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleSubmitDecision = async (e: FormEvent) => {
    e.preventDefault()
    await executeDecision(modalTarget?.action === 'accept')
  }

  const handleDirectConfirmExisting = async (req: SupervisionRequest) => {
    setError(null)
    setConfirmingId(req.id)
    try {
      const res = await facultyConfirmSupervisionAssignment(req.id)
      onResponded(res.supervision_request, res.quota)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to confirm assignment directly.',
      )
    } finally {
      setConfirmingId(null)
    }
  }

  return (
    <section className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 p-6 shadow-2xs sm:p-7">
      <div className="-mx-6 -mt-6 mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-university-100/90 bg-gradient-to-r from-[#e7effd] via-[#f3f7ff] to-white px-6 py-4 sm:-mx-7 sm:-mt-7 sm:px-7">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-university-600 to-navy-950 text-white shadow-xs">
            <UserCheckIcon className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold text-navy-950">
              Team Supervision Requests
            </h3>
            <p className="text-xs text-slate-600">
              Review formal supervision pitches from formed student teams.
              Accepted teams proceed to department coordinator confirmation.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {quota && (
            <FacultyQuotaBadge
              availableSlots={quota.available_slots}
              maxQuota={quota.max_supervision_quota}
              confirmedLoad={quota.confirmed_load}
              reservedLoad={quota.reserved_load}
              usedSlots={quota.used_slots}
              showBreakdown
            />
          )}
          <div className="inline-flex rounded-lg border border-slate-200 bg-cool-grey p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setFilterTab('pending')}
              className={`cursor-pointer rounded-md px-3 py-1 font-semibold transition ${
                filterTab === 'pending'
                  ? 'bg-white text-university-700 shadow-2xs'
                  : 'text-slate-600 hover:text-charcoal'
              }`}
            >
              Pending ({pendingRequests.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('all')}
              className={`cursor-pointer rounded-md px-3 py-1 font-semibold transition ${
                filterTab === 'all'
                  ? 'bg-white text-university-700 shadow-2xs'
                  : 'text-slate-600 hover:text-charcoal'
              }`}
            >
              All ({requests.length})
            </button>
          </div>
        </div>
      </div>

      {quotaFull && (
        <div
          role="status"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
        >
          Your supervision quota ({quota?.active_load} /{' '}
          {quota?.max_supervision_quota}) is currently full. Accepting new
          requests is disabled until capacity opens.
        </div>
      )}

      {loading ? (
        <div className="mt-4 space-y-3">
          {[1, 2].map((slot) => (
            <div
              key={slot}
              className="h-28 animate-pulse rounded-xl bg-slate-100"
            />
          ))}
        </div>
      ) : displayedRequests.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-university-200/80 bg-white/75 p-6 text-center text-sm text-slate-500">
          {filterTab === 'pending'
            ? 'No pending team supervision requests awaiting your response.'
            : 'You have not received any team supervision requests yet.'}
        </div>
      ) : (
        <ul className="mt-4 space-y-4">
          {displayedRequests.map((req) => {
            const isPending = req.status === 'PENDING_FACULTY'
            return (
              <li
                key={req.id}
                className="info-box-3d rounded-xl border border-slate-200/85 bg-white/95 p-4 transition hover:border-university-300 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-university-50 px-2.5 py-0.5 text-xs font-semibold text-university-700">
                        {req.project_type_display}
                      </span>
                      <SupervisionRequestStatusBadge
                        status={req.status}
                        label={req.status_display}
                      />
                      <span className="text-xs font-medium text-slate-500">
                        {req.academic_term_name}
                      </span>
                    </div>
                    <h4 className="text-base font-bold text-charcoal">
                      {req.project_title}
                    </h4>
                    <p className="text-xs text-slate-600">
                      Team: <strong>{req.team.name}</strong> ({req.department}) ·
                      Submitted by {req.requested_by_name}
                      {req.opportunity ? (
                        <>
                          {' '}
                          · Linked Topic:{' '}
                          <Link
                            to={`/opportunities/${req.opportunity.id}`}
                            className="font-semibold text-university-600 hover:underline"
                          >
                            {req.opportunity.title}
                          </Link>
                        </>
                      ) : null}
                    </p>
                  </div>

                  {isPending && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={quotaFull}
                        title={
                          quotaFull
                            ? 'Supervision quota full (0 slots available)'
                            : undefined
                        }
                        onClick={() => handleOpenModal(req, 'accept')}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <CheckCircleIcon className="h-3.5 w-3.5" />
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenModal(req, 'decline')}
                        className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                      >
                        Decline
                      </button>
                    </div>
                  )}

                  {req.status === 'FACULTY_ACCEPTED' && (
                    <button
                      type="button"
                      disabled={confirmingId === req.id}
                      onClick={() => void handleDirectConfirmExisting(req)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <CheckCircleIcon className="h-3.5 w-3.5" />
                      {confirmingId === req.id
                        ? 'Confirming...'
                        : 'Confirm Assignment'}
                    </button>
                  )}
                </div>

                {req.pitch_message && (
                  <p className="mt-3 whitespace-pre-line rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-slate-700">
                    <span className="font-semibold text-slate-500">
                      Team Pitch:{' '}
                    </span>
                    {req.pitch_message}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  {req.team.members.map((m) => (
                    <Link
                      key={m.id}
                      to={`/students/${m.student.id}`}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs transition hover:border-university-300"
                    >
                      <UserAvatar
                        src={m.student.profile_picture}
                        firstName={m.student.first_name}
                        lastName={m.student.last_name}
                        fullName={m.student.full_name}
                        email={m.student.email}
                        size="xs"
                        shape="circle"
                      />
                      <span className="font-semibold text-charcoal">
                        {m.student.full_name}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {m.student.batch_or_semester}
                      </span>
                      {m.role === 'LEADER' && (
                        <span className="rounded bg-university-50 px-1.5 py-0.5 text-[10px] font-bold text-university-700">
                          Leader
                        </span>
                      )}
                    </Link>
                  ))}
                </div>

                {(req.faculty_note || req.coordinator_note) && (
                  <div className="mt-3 space-y-1.5 text-xs">
                    {req.faculty_note && (
                      <p className="rounded-lg bg-sky-50 px-3 py-1.5 text-sky-900">
                        <strong>Your Note:</strong> {req.faculty_note}
                      </p>
                    )}
                    {req.coordinator_note && (
                      <p className="rounded-lg bg-emerald-50 px-3 py-1.5 text-emerald-900">
                        <strong>Coordinator Note:</strong>{' '}
                        {req.coordinator_note}
                      </p>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {modalTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="faculty-supervision-decision-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
                  {modalTarget.action === 'accept'
                    ? 'Accept Supervision Request'
                    : 'Decline Supervision Request'}
                </p>
                <h3
                  id="faculty-supervision-decision-title"
                  className="text-base font-bold text-charcoal"
                >
                  {modalTarget.req.project_title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalTarget(null)}
                aria-label="Close modal"
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <XIcon className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSubmitDecision(e)}
              className="space-y-4 p-6"
            >
              {quota && (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-cool-grey px-3.5 py-2.5 text-xs">
                  <span className="font-semibold text-charcoal">
                    Your Supervision Quota
                  </span>
                  <FacultyQuotaBadge
                    availableSlots={quota.available_slots}
                    maxQuota={quota.max_supervision_quota}
                  />
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
                >
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="faculty-decision-note"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Note for Team &amp; Coordinator (optional)
                </label>
                <textarea
                  id="faculty-decision-note"
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    modalTarget.action === 'accept'
                      ? 'Confirm readiness to advise this team...'
                      : 'Briefly share why you are unable to take on this team...'
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalTarget(null)}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                {modalTarget.action === 'accept' ? (
                  <>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void executeDecision(false)}
                      className="cursor-pointer rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60"
                    >
                      Approve (Wait for Coordinator/Admin)
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="cursor-pointer rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {submitting
                        ? 'Confirming...'
                        : 'Approve & Confirm Directly'}
                    </button>
                  </>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="cursor-pointer rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
                  >
                    {submitting ? 'Saving...' : 'Confirm Decline'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  )
}
