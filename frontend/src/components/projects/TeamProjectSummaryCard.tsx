import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../../api/client'
import { withdrawSupervisionRequest } from '../../api/projects'
import type { ProjectDetail } from '../../types/project'
import { UserAvatar } from '../UserAvatar'
import {
  BookOpenIcon,
  CalendarIcon,
  FileTextIcon,
  PencilIcon,
  TrashIcon,
  TrendingUpIcon,
  UserCheckIcon,
} from '../icons'
import {
  FacultyQuotaBadge,
  ProjectLifecycleBadge,
  SupervisionRequestStatusBadge,
} from './ProjectStatusBadge'
import { EditProposalModal, WithdrawProposalModal } from './ProposalActionModals'
import { QuotaProgressBar } from './QuotaProgressBar'

interface TeamProjectSummaryCardProps {
  project: ProjectDetail
  isLeader: boolean
  onProjectUpdated: (project: ProjectDetail) => void
  onProjectWithdrawn?: () => void
}

export function TeamProjectSummaryCard({
  project,
  isLeader,
  onProjectUpdated,
  onProjectWithdrawn,
}: TeamProjectSummaryCardProps) {
  const [withdrawingId, setWithdrawingId] = useState<number | null>(null)
  const [editingProposal, setEditingProposal] = useState(false)
  const [withdrawingProposal, setWithdrawingProposal] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canModifyProposal =
    isLeader &&
    (project.status === 'TOPIC_PROPOSED' ||
      project.status === 'SUPERVISION_PENDING') &&
    !project.active_assignment

  const hasDefenseView = [
    'DEFENSE_SCHEDULED',
    'DEFENSE_EVALUATION',
    'COMPLETED',
  ].includes(project.status)

  const handleWithdraw = async (requestId: number) => {
    setWithdrawingId(requestId)
    setError(null)
    try {
      const res = await withdrawSupervisionRequest(requestId)
      onProjectUpdated(res.project)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to withdraw supervision request.',
      )
    } finally {
      setWithdrawingId(null)
    }
  }

  return (
    <section className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 p-6 shadow-2xs sm:p-7">
      <div className="-mx-6 -mt-6 mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-university-100/90 bg-gradient-to-r from-[#e7effd] via-[#f3f7ff] to-white px-6 py-4 sm:-mx-7 sm:-mt-7 sm:px-7">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-university-600 px-2.5 py-0.5 text-xs font-semibold text-white">
              {project.project_type_display}
            </span>
            <ProjectLifecycleBadge
              status={project.status}
              label={project.status_display}
            />
            <span className="rounded-md bg-white px-2.5 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200">
              {project.academic_term.name}
            </span>
          </div>
          <h2 className="pt-1 text-lg font-bold text-navy-950 sm:text-xl">
            {project.title}
          </h2>
        </div>

        {project.active_assignment ? (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/submissions"
              className="inline-flex items-center gap-1.5 rounded-lg bg-university-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-university-700"
            >
              <FileTextIcon className="h-3.5 w-3.5" />
              Open Submissions
            </Link>
            {hasDefenseView && (
              <Link
                to="/defense-schedule"
                className="inline-flex items-center gap-1.5 rounded-lg border border-university-200 bg-white px-3.5 py-2 text-xs font-semibold text-navy-950 transition hover:bg-university-50 hover:text-university-700"
              >
                <CalendarIcon className="h-3.5 w-3.5" />
                Defense Schedule
              </Link>
            )}
          </div>
        ) : (
          isLeader && (
            <div className="flex flex-wrap gap-2">
              {canModifyProposal && (
                <>
                  <button
                    type="button"
                    onClick={() => setEditingProposal(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-charcoal transition hover:bg-cool-grey"
                  >
                    <PencilIcon className="h-3.5 w-3.5" />
                    Edit Proposal
                  </button>
                  <button
                    type="button"
                    onClick={() => setWithdrawingProposal(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                    Withdraw
                  </button>
                </>
              )}
              <Link
                to="/faculty"
                className="inline-flex items-center gap-1.5 rounded-lg bg-university-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-university-700"
              >
                <BookOpenIcon className="h-3.5 w-3.5" />
                Find Faculty Supervisor
              </Link>
              <Link
                to="/opportunities"
                className="inline-flex items-center gap-1.5 rounded-lg border border-university-200 bg-white px-3.5 py-2 text-xs font-semibold text-navy-950 transition hover:bg-university-50 hover:text-university-700"
              >
                <TrendingUpIcon className="h-3.5 w-3.5" />
                Browse Topics
              </Link>
            </div>
          )
        )}
      </div>

      <p className="whitespace-pre-line rounded-xl border border-slate-200/80 bg-white/90 p-4 text-sm leading-relaxed text-slate-700">
        {project.problem_summary}
      </p>

      {project.keywords.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {project.keywords.map((kw) => (
            <span
              key={kw}
              className="rounded-md border border-university-200/80 bg-university-50/75 px-2.5 py-1 text-xs font-semibold text-university-800"
            >
              {kw}
            </span>
          ))}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
        >
          {error}
        </div>
      )}

      {/* Official Assigned Supervisor or Faculty-Accepted Reservation */}
      {project.active_assignment ? (
        <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <UserAvatar
                src={project.active_assignment.faculty.profile_picture}
                fullName={project.active_assignment.faculty.full_name}
                email={project.active_assignment.faculty.email}
                size="md"
                shape="rounded"
                tone="navy"
              />
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-800">
                  <UserCheckIcon className="h-4 w-4" />
                  Official Assigned Supervisor
                </p>
                <Link
                  to={`/faculty/${project.active_assignment.faculty.id}`}
                  className="text-sm font-bold text-charcoal hover:text-university-600 hover:underline"
                >
                  {project.active_assignment.faculty.full_name}
                </Link>
                <p className="text-xs text-slate-600">
                  {project.active_assignment.faculty.designation} ·{' '}
                  {project.active_assignment.faculty.department}
                </p>
              </div>
            </div>
            <div className="flex flex-col items-end gap-1.5 text-right text-xs text-emerald-900">
              <FacultyQuotaBadge
                availableSlots={project.active_assignment.faculty.available_slots}
                maxQuota={project.active_assignment.faculty.max_supervision_quota}
                confirmedLoad={project.active_assignment.faculty.confirmed_load}
                reservedLoad={project.active_assignment.faculty.reserved_load}
                usedSlots={project.active_assignment.faculty.used_slots}
                showBreakdown
              />
              <QuotaProgressBar
                confirmed={project.active_assignment.faculty.confirmed_load ?? 0}
                reserved={project.active_assignment.faculty.reserved_load ?? 0}
                max={project.active_assignment.faculty.max_supervision_quota ?? 5}
                compact
                className="w-44"
              />
              <p className="font-semibold">
                Confirmed by {project.active_assignment.confirmed_by_name}
              </p>
              <p className="text-[11px] text-emerald-700">
                {new Date(
                  project.active_assignment.assigned_at,
                ).toLocaleDateString()}
              </p>
            </div>
          </div>
        </div>
      ) : project.supervision_state === 'PENDING_COORDINATOR' &&
        project.supervisor ? (
        <div className="mt-5 rounded-xl border border-sky-200 bg-sky-50/70 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <UserAvatar
                src={project.supervisor.profile_picture}
                fullName={project.supervisor.full_name}
                email={project.supervisor.email}
                size="md"
                shape="rounded"
                tone="navy"
              />
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-sky-800">
                  <UserCheckIcon className="h-4 w-4" />
                  Faculty Accepted &middot; Awaiting Coordinator Confirmation
                </p>
                <Link
                  to={`/faculty/${project.supervisor.id}`}
                  className="text-sm font-bold text-charcoal hover:text-university-600 hover:underline"
                >
                  {project.supervisor.full_name}
                </Link>
                <p className="text-xs text-slate-600">
                  {project.supervisor.designation} &middot;{' '}
                  {project.supervisor.department}
                </p>
              </div>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <FacultyQuotaBadge
                availableSlots={project.supervisor.available_slots}
                maxQuota={project.supervisor.max_supervision_quota}
                confirmedLoad={project.supervisor.confirmed_load}
                reservedLoad={project.supervisor.reserved_load}
                usedSlots={project.supervisor.used_slots}
                showBreakdown
              />
              <QuotaProgressBar
                confirmed={project.supervisor.confirmed_load ?? 0}
                reserved={project.supervisor.reserved_load ?? 0}
                max={project.supervisor.max_supervision_quota ?? 5}
                compact
                className="w-44"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Supervision Requests Log */}
      <div className="mt-5 border-t border-slate-100 pt-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-charcoal">
            Supervision Requests
          </h3>
          <span className="text-xs text-slate-500 tabular-nums">
            {project.supervision_requests.length} total
          </span>
        </div>

        {project.supervision_requests.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-slate-200 bg-cool-grey/60 p-4 text-xs text-slate-600">
            No supervision requests sent yet.{' '}
            {isLeader
              ? 'Visit Browse Faculty or a faculty-posted Research Opportunity to request an advisor.'
              : 'Your Team Leader can submit supervision requests to active faculty advisors.'}
          </div>
        ) : (
          <ul className="mt-3 space-y-3">
            {project.supervision_requests.map((req) => {
              const canWithdraw =
                isLeader &&
                (req.status === 'PENDING_FACULTY' ||
                  req.status === 'FACULTY_ACCEPTED')
              return (
                <li
                  key={req.id}
                  className="info-box-3d rounded-xl border border-slate-200/80 bg-cool-grey/60 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/faculty/${req.faculty.id}`}
                          className="text-sm font-bold text-university-700 hover:underline"
                        >
                          {req.faculty.full_name}
                        </Link>
                        <SupervisionRequestStatusBadge
                          status={req.status}
                          label={req.status_display}
                        />
                        <FacultyQuotaBadge
                          availableSlots={req.faculty.available_slots}
                          maxQuota={req.faculty.max_supervision_quota}
                        />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {req.faculty.designation} · {req.faculty.department}
                        {req.opportunity ? ` · Topic: ${req.opportunity.title}` : ''}
                      </p>
                    </div>

                    {canWithdraw && (
                      <button
                        type="button"
                        disabled={withdrawingId === req.id}
                        onClick={() => void handleWithdraw(req.id)}
                        className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                      >
                        {withdrawingId === req.id ? 'Withdrawing...' : 'Withdraw'}
                      </button>
                    )}
                  </div>

                  {req.pitch_message && (
                    <p className="mt-2.5 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs text-slate-700">
                      <span className="font-semibold text-slate-500">Pitch: </span>
                      {req.pitch_message}
                    </p>
                  )}

                  {req.faculty_note && (
                    <p className="mt-2 rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-xs text-sky-900">
                      <span className="font-semibold">Faculty Note: </span>
                      {req.faculty_note}
                    </p>
                  )}

                  {req.coordinator_note && (
                    <p className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
                      <span className="font-semibold">Coordinator Note: </span>
                      {req.coordinator_note}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {editingProposal && (
        <EditProposalModal
          project={project}
          onClose={() => setEditingProposal(false)}
          onSaved={(updated) => onProjectUpdated(updated)}
        />
      )}

      {withdrawingProposal && (
        <WithdrawProposalModal
          project={project}
          onClose={() => setWithdrawingProposal(false)}
          onWithdrawn={() => {
            onProjectWithdrawn?.()
          }}
        />
      )}
    </section>
  )
}
