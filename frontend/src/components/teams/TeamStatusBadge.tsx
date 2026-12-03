import type { InvitationStatus, MembershipRole, TeamStatus } from '../../types/team'

export function TeamStatusBadge({ status }: { status: TeamStatus }) {
  if (status === 'FORMED') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        Formed
      </span>
    )
  }
  if (status === 'DISBANDED') {
    return (
      <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">
        Disbanded
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
      Draft
    </span>
  )
}

export function MembershipRoleBadge({ role }: { role: MembershipRole }) {
  if (role === 'LEADER') {
    return (
      <span className="inline-flex items-center rounded-md bg-navy-950 px-2.5 py-0.5 text-[11px] font-semibold text-white">
        Team Leader
      </span>
    )
  }
  return (
    <span className="inline-flex items-center rounded-md bg-university-50 px-2.5 py-0.5 text-[11px] font-semibold text-university-700 ring-1 ring-university-100">
      Member
    </span>
  )
}

export function InvitationStatusBadge({ status }: { status: InvitationStatus }) {
  const styles: Record<InvitationStatus, string> = {
    PENDING: 'bg-university-50 text-university-700 ring-university-100',
    ACCEPTED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    DECLINED: 'bg-slate-100 text-slate-600 ring-slate-200',
    CANCELLED: 'bg-slate-100 text-slate-500 ring-slate-200',
  }
  const labels: Record<InvitationStatus, string> = {
    PENDING: 'Pending Response',
    ACCEPTED: 'Accepted',
    DECLINED: 'Declined',
    CANCELLED: 'Cancelled',
  }

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${styles[status]}`}
    >
      {labels[status]}
    </span>
  )
}
