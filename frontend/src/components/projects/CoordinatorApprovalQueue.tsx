import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../../api/client'
import {
  confirmSupervisionAssignment,
  rejectSupervisionAssignment,
} from '../../api/projects'
import type { SupervisionRequest } from '../../types/project'
import { UserAvatar } from '../UserAvatar'
import { CheckCircleIcon, ShieldCheckIcon, XIcon } from '../icons'
import { QuotaProgressBar } from './QuotaProgressBar'

interface CoordinatorApprovalQueueProps {
  pendingAssignments: SupervisionRequest[]
  authorizedDepartment: string | null
  activeTermName?: string | null
  loading: boolean
  isAdminMode?: boolean
  onQueueChanged: () => void
}

export function CoordinatorApprovalQueue({
  pendingAssignments,
  authorizedDepartment,
  activeTermName,
  loading,
  isAdminMode = false,
  onQueueChanged,
}: CoordinatorApprovalQueueProps) {
  const [modalTarget, setModalTarget] = useState<{
    req: SupervisionRequest
    mode: 'confirm' | 'reject'
  } | null>(null)
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const openModal = (req: SupervisionRequest, mode: 'confirm' | 'reject') => {
    setModalTarget({ req, mode })
    setNote('')
    setError(null)
    setFeedback(null)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!modalTarget) return
    const trimmed = note.trim()
    if (modalTarget.mode === 'reject' && !trimmed) {
      setError('A rejection reason is required when rejecting an assignment.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      if (modalTarget.mode === 'confirm') {
        await confirmSupervisionAssignment(modalTarget.req.id, trimmed)
        setFeedback(
          `Confirmed ${modalTarget.req.faculty.full_name} as official supervisor for "${modalTarget.req.project_title}".`,
        )
      } else {
        await rejectSupervisionAssignment(modalTarget.req.id, trimmed)
        setFeedback(
          `Rejected supervision assignment for "${modalTarget.req.project_title}".`,
        )
      }
      setModalTarget(null)
      setNote('')
      onQueueChanged()
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to complete coordinator decision.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 p-6 shadow-2xs sm:p-7">
      <div className="-mx-6 -mt-6 mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-university-100/90 bg-gradient-to-r from-[#e7effd] via-[#f3f7ff] to-white px-6 py-4 sm:-mx-7 sm:-mt-7 sm:px-7">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-university-50 text-university-600">
            <ShieldCheckIcon className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
              {isAdminMode
                ? 'University-Wide Quota Governance'
                : authorizedDepartment
                  ? `${authorizedDepartment} Quota Governance`
                  : 'Department Quota Governance'}
              {activeTermName ? ` · ${activeTermName}` : ''}
            </p>
            <h3 className="text-base font-bold text-charcoal sm:text-lg">
              {isAdminMode
                ? 'Supervision Approvals Queue'
                : 'Assignment Approval Queue'}
            </h3>
            <p className="text-xs text-slate-500">
              Review faculty-accepted supervision requests and confirm official
              appointments against live faculty supervision quotas.
            </p>
          </div>
        </div>

        <span className="rounded-full bg-university-50 px-3 py-1 text-xs font-bold text-university-700 tabular-nums">
          {pendingAssignments.length} Pending Approval
        </span>
      </div>

      {feedback && (
        <div
          role="status"
          className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="cursor-pointer rounded p-1 hover:bg-emerald-100"
          >
            <XIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="mt-5 space-y-4">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="animate-pulse rounded-2xl border border-slate-200 bg-slate-50/75 p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-2">
                  <div className="h-4 w-40 rounded bg-slate-200" />
                  <div className="h-5 w-72 rounded bg-slate-200" />
                  <div className="h-3 w-56 rounded bg-slate-100" />
                </div>
                <div className="flex gap-2">
                  <div className="h-9 w-32 rounded-xl bg-emerald-100" />
                  <div className="h-9 w-20 rounded-xl bg-rose-100" />
                </div>
              </div>
              <div className="mt-4 h-2 w-full rounded-full bg-slate-200" />
            </div>
          ))}
        </div>
      ) : pendingAssignments.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-cool-grey/60 p-8 text-center">
          <p className="text-sm font-semibold text-charcoal">
            No Pending Assignments in Queue
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {isAdminMode
              ? 'Faculty-accepted supervision requests across all departments will appear here for final quota verification and confirmation.'
              : 'Faculty-accepted supervision requests in your department will appear here for final quota verification and confirmation.'}
          </p>
        </div>
      ) : (
        <ul className="mt-5 space-y-4">
          {pendingAssignments.map((req) => {
            const confirmedLoad = req.faculty.confirmed_load ?? 0
            const reservedLoad = req.faculty.reserved_load ?? 0
            const usedSlots = req.faculty.used_slots ?? req.faculty.active_load
            const maxQuota = req.faculty.max_supervision_quota
            const availableSlots = req.faculty.available_slots
            const atCapacity = confirmedLoad >= maxQuota
            const projectedConfirmed = confirmedLoad + 1

            return (
              <li
                key={req.id}
                className="info-box-3d rounded-2xl border border-slate-200/90 bg-cool-grey/50 p-5"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-university-50 px-2.5 py-0.5 text-xs font-bold text-university-700">
                        {req.project_type_display}
                      </span>
                      <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800 ring-1 ring-sky-200">
                        {req.status_display}
                      </span>
                      <span
                        className={`rounded-full px-3 py-0.5 text-xs font-bold tabular-nums ${
                          atCapacity
                            ? 'bg-rose-100 text-rose-800 ring-1 ring-rose-300'
                            : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                        }`}
                      >
                        Confirmed: {confirmedLoad} / {maxQuota} &middot; Reserved:{' '}
                        {reservedLoad} &middot; Available: {availableSlots} &rarr;{' '}
                        Confirm: {projectedConfirmed} / {maxQuota}
                      </span>
                    </div>

                    <h4 className="text-base font-bold text-charcoal sm:text-lg">
                      {req.project_title}
                    </h4>

                    <p className="text-xs text-slate-600">
                      Team: <strong className="text-charcoal">{req.team.name}</strong>{' '}
                      ({req.team.members.length} members) &middot; Requested Advisor:{' '}
                      <strong className="text-university-700">
                        {req.faculty.full_name}
                      </strong>{' '}
                      ({req.faculty.designation} &middot; Used: {usedSlots}/{maxQuota})
                    </p>

                    <div className="pt-1">
                      <QuotaProgressBar
                        confirmed={confirmedLoad}
                        reserved={reservedLoad}
                        max={maxQuota}
                        compact
                        showLegend
                        className="max-w-md"
                      />
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={atCapacity}
                      title={
                        atCapacity
                          ? `${req.faculty.full_name} has already reached maximum supervision quota (${maxQuota})`
                          : undefined
                      }
                      onClick={() => openModal(req, 'confirm')}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <CheckCircleIcon className="h-4 w-4" />
                      Confirm Assignment
                    </button>
                    <button
                      type="button"
                      onClick={() => openModal(req, 'reject')}
                      className="cursor-pointer rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                    >
                      Reject
                    </button>
                  </div>
                </div>

                {req.faculty_note && (
                  <p className="mt-3 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900">
                    <strong>Faculty Acceptance Note:</strong> {req.faculty_note}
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
                        {m.student.student_id} · {m.student.batch_or_semester}
                      </span>
                      {m.role === 'LEADER' && (
                        <span className="rounded bg-university-50 px-1.5 py-0.5 text-[10px] font-bold text-university-700">
                          Leader
                        </span>
                      )}
                    </Link>
                  ))}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {modalTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="coord-approval-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
                  {modalTarget.mode === 'confirm'
                    ? 'Confirm Official Supervision'
                    : 'Reject Supervision Assignment'}
                </p>
                <h3
                  id="coord-approval-modal-title"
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
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-4 p-6"
            >
              <div className="rounded-xl border border-slate-200 bg-cool-grey px-3.5 py-2.5 text-xs text-slate-700">
                <p>
                  Advisor: <strong>{modalTarget.req.faculty.full_name}</strong>
                </p>
                <p className="mt-0.5 tabular-nums">
                  Confirmed:{' '}
                  <strong>{modalTarget.req.faculty.confirmed_load ?? 0}</strong> /{' '}
                  {modalTarget.req.faculty.max_supervision_quota} &middot;
                  Reserved: {modalTarget.req.faculty.reserved_load ?? 0} &middot;
                  Used:{' '}
                  {modalTarget.req.faculty.used_slots ??
                    modalTarget.req.faculty.active_load}
                  /{modalTarget.req.faculty.max_supervision_quota}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-university-700">
                  {modalTarget.mode === 'confirm'
                    ? `Confirming converts 1 reserved slot to Confirmed (${(modalTarget.req.faculty.confirmed_load ?? 0) + 1} / ${modalTarget.req.faculty.max_supervision_quota}).`
                    : 'Rejecting frees the reserved slot immediately.'}
                </p>
              </div>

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
                  htmlFor="coordinator-decision-note"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  {modalTarget.mode === 'confirm'
                    ? 'Coordinator Note (optional)'
                    : 'Rejection Reason (required) *'}
                </label>
                <textarea
                  id="coordinator-decision-note"
                  rows={3}
                  required={modalTarget.mode === 'reject'}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    modalTarget.mode === 'confirm'
                      ? 'Optional note for the team and assigned advisor...'
                      : 'Explain why this supervision assignment cannot be confirmed...'
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalTarget(null)}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-60 ${
                    modalTarget.mode === 'confirm'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {submitting
                    ? 'Processing...'
                    : modalTarget.mode === 'confirm'
                      ? 'Confirm Assignment'
                      : 'Reject Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  )
}
