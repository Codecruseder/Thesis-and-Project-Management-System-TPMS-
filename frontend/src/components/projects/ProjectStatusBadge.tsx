import type {
  MilestoneFeedbackAction,
  MilestoneStageKind,
  ProjectMilestoneStatus,
  ProjectStatus,
  SupervisionRequestStatus,
} from '../../types/project'

const PROJECT_STATUS_STYLES: Record<ProjectStatus, string> = {
  TOPIC_PROPOSED: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  SUPERVISION_PENDING: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  SUPERVISOR_ASSIGNED: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
  PROPOSAL_SUBMITTED: 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200',
  PROPOSAL_REVISION: 'bg-orange-50 text-orange-800 ring-1 ring-orange-200',
  IN_PROGRESS: 'bg-university-50 text-university-700 ring-1 ring-university-200',
  FINAL_SUBMITTED: 'bg-violet-50 text-violet-800 ring-1 ring-violet-200',
  DEFENSE_SCHEDULED: 'bg-cyan-50 text-cyan-800 ring-1 ring-cyan-200',
  DEFENSE_EVALUATION: 'bg-fuchsia-50 text-fuchsia-800 ring-1 ring-fuchsia-200',
  COMPLETED: 'bg-emerald-100 text-emerald-900 ring-1 ring-emerald-300',
  ON_HOLD: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
  WITHDRAWN: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
}

const REQUEST_STATUS_STYLES: Record<SupervisionRequestStatus, string> = {
  PENDING_FACULTY: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  FACULTY_ACCEPTED: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  FACULTY_DECLINED: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  COORDINATOR_CONFIRMED: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
  COORDINATOR_REJECTED: 'bg-rose-50 text-rose-800 ring-1 ring-rose-200',
  WITHDRAWN: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
  EXPIRED: 'bg-slate-100 text-slate-500 ring-1 ring-slate-200',
}

export function ProjectLifecycleBadge({
  status,
  label,
}: {
  status: ProjectStatus
  label: string
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${PROJECT_STATUS_STYLES[status]}`}
    >
      {label}
    </span>
  )
}

export function SupervisionRequestStatusBadge({
  status,
  label,
}: {
  status: SupervisionRequestStatus
  label: string
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${REQUEST_STATUS_STYLES[status]}`}
    >
      {label}
    </span>
  )
}

export function FacultyQuotaBadge({
  availableSlots,
  maxQuota,
  confirmedLoad,
  reservedLoad,
  usedSlots,
  showBreakdown = false,
  tone = 'light',
  className = '',
}: {
  availableSlots?: number
  maxQuota?: number
  confirmedLoad?: number
  reservedLoad?: number
  usedSlots?: number
  showBreakdown?: boolean
  tone?: 'light' | 'dark'
  className?: string
}) {
  const max = maxQuota ?? 5
  const used =
    usedSlots ??
    (confirmedLoad !== undefined || reservedLoad !== undefined
      ? (confirmedLoad ?? 0) + (reservedLoad ?? 0)
      : undefined)
  const available =
    availableSlots ?? (used !== undefined ? Math.max(0, max - used) : max)
  const isFull = available <= 0
  const breakdownTitle =
    confirmedLoad !== undefined || reservedLoad !== undefined
      ? `${confirmedLoad ?? 0} confirmed, ${reservedLoad ?? 0} reserved of ${max} max`
      : undefined

  const badgeColors =
    tone === 'dark'
      ? isFull
        ? 'bg-rose-400/20 text-rose-100 ring-1 ring-rose-300/35'
        : 'bg-emerald-400/20 text-emerald-100 ring-1 ring-emerald-300/35'
      : isFull
        ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
        : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'

  return (
    <span
      title={breakdownTitle}
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums ${badgeColors} ${className}`}
    >
      {available} / {max} slots available
      {showBreakdown && (confirmedLoad !== undefined || reservedLoad !== undefined)
        ? ` (${confirmedLoad ?? 0} confirmed · ${reservedLoad ?? 0} reserved)`
        : ''}
    </span>
  )
}

const MILESTONE_STATUS_STYLES: Record<ProjectMilestoneStatus, string> = {
  NOT_STARTED: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
  SUBMITTED: 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200',
  REVISION_REQUIRED: 'bg-orange-50 text-orange-800 ring-1 ring-orange-200',
  APPROVED: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
}

const MILESTONE_STAGE_STYLES: Record<MilestoneStageKind, string> = {
  PROPOSAL: 'bg-university-50 text-university-700 ring-1 ring-university-200',
  INTERIM: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  FINAL: 'bg-violet-50 text-violet-800 ring-1 ring-violet-200',
}

const FEEDBACK_ACTION_STYLES: Record<MilestoneFeedbackAction, string> = {
  COMMENT: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200',
  REQUEST_REVISION: 'bg-orange-50 text-orange-800 ring-1 ring-orange-200',
  APPROVE: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
  REPLY: 'bg-university-50 text-university-700 ring-1 ring-university-200',
}

export function MilestoneStatusBadge({
  status,
  label,
}: {
  status: ProjectMilestoneStatus
  label: string
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${MILESTONE_STATUS_STYLES[status]}`}
    >
      {label}
    </span>
  )
}

export function MilestoneStageBadge({
  stageKind,
  label,
}: {
  stageKind: MilestoneStageKind
  label: string
}) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${MILESTONE_STAGE_STYLES[stageKind]}`}
    >
      {label}
    </span>
  )
}

export function FeedbackActionBadge({
  action,
  label,
}: {
  action: MilestoneFeedbackAction
  label: string
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${FEEDBACK_ACTION_STYLES[action]}`}
    >
      {label}
    </span>
  )
}
