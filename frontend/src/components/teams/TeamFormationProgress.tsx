import type { TeamPolicyCompliance, TeamStatus } from '../../types/team'
import { AlertTriangleIcon, CheckCircleIcon, ClockIcon } from '../icons'

interface TeamFormationProgressProps {
  status: TeamStatus
  compliance: TeamPolicyCompliance
}

export function TeamFormationProgress({
  status,
  compliance,
}: TeamFormationProgressProps) {
  const {
    department,
    min_team_size: minSize,
    max_team_size: maxSize,
    current_member_count: currentCount,
    missing_for_formation: missingCount,
    remaining_slots: remainingSlots,
    is_oversized: isOversized,
    is_compliant: isCompliant,
    policy_warning: policyWarning,
    require_same_department: requireSameDept,
  } = compliance

  const targetDenominator = Math.max(minSize, 1)
  const progressPercent = Math.min(
    100,
    Math.round((currentCount / targetDenominator) * 100),
  )

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
            Department Formation Criteria
          </p>
          <h2 className="mt-1 text-base font-bold text-charcoal">
            {department} Policy: {minSize}–{maxSize}{' '}
            {maxSize === 1 ? 'Member' : 'Members'}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {requireSameDept
              ? `All confirmed members must belong to the ${department} department.`
              : 'Cross-department collaboration permitted by department policy.'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-cool-grey/80 px-4 py-2.5 text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Confirmed Roster
          </p>
          <p className="mt-0.5 text-lg font-bold text-charcoal">
            {currentCount}{' '}
            <span className="text-xs font-medium text-slate-500">
              / {maxSize} max
            </span>
          </p>
        </div>
      </div>

      {/* Formation Progress Bar */}
      <div className="mt-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-slate-700">
            Minimum required for official formation: {minSize}{' '}
            {minSize === 1 ? 'member' : 'members'}
          </span>
          <span className="font-semibold text-university-700">
            {isOversized
              ? `${currentCount} confirmed (exceeds max ${maxSize})`
              : `${Math.min(currentCount, minSize)} of ${minSize} minimum met`}
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Team formation minimum member progress"
          className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              isOversized
                ? 'bg-amber-500'
                : isCompliant
                  ? 'bg-emerald-600'
                  : 'bg-university-600'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Validation & Policy Feedback */}
      {policyWarning ? (
        <div
          role="alert"
          className="mt-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <AlertTriangleIcon className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="space-y-1">
            <p className="font-semibold">Policy Compliance Warning</p>
            <p className="text-xs leading-relaxed text-amber-800">
              {policyWarning}
            </p>
          </div>
        </div>
      ) : status === 'FORMED' && isCompliant ? (
        <div className="mt-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <CheckCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          <div className="space-y-1">
            <p className="font-semibold">Team Officially Formed</p>
            <p className="text-xs leading-relaxed text-emerald-800">
              Your team satisfies all {department} formation requirements and is
              ready for upcoming proposal and supervisor workflows.
              {remainingSlots > 0
                ? ` You may still invite up to ${remainingSlots} additional ${
                    remainingSlots === 1 ? 'member' : 'members'
                  }.`
                : ' Maximum team capacity has been reached.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-5 flex items-start gap-3 rounded-xl border border-university-100 bg-university-50/70 p-4 text-sm text-navy-950">
          <ClockIcon className="mt-0.5 h-5 w-5 shrink-0 text-university-600" />
          <div className="space-y-1">
            <p className="font-semibold">Draft Team — Formation Incomplete</p>
            <p className="text-xs leading-relaxed text-slate-700">
              Your team needs{' '}
              <span className="font-semibold text-university-700">
                {missingCount} more confirmed{' '}
                {missingCount === 1 ? 'member' : 'members'}
              </span>{' '}
              from {department} to transition automatically from Draft to Formed.
            </p>
          </div>
        </div>
      )}
    </section>
  )
}
