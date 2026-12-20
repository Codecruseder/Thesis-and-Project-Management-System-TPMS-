import type { ProjectStatus } from '../../types/project'
import { CheckCircleIcon } from '../icons'

interface CapstoneJourneyStepperProps {
  hasTeam: boolean
  isTeamFormed: boolean
  hasProject: boolean
  supervisionState?: 'CONFIRMED' | 'PENDING_COORDINATOR' | 'PENDING_FACULTY' | 'NONE'
  projectStatus?: ProjectStatus
}

export function CapstoneJourneyStepper({
  hasTeam,
  isTeamFormed,
  hasProject,
  supervisionState = 'NONE',
  projectStatus,
}: CapstoneJourneyStepperProps) {
  const supervisorConfirmed =
    supervisionState === 'CONFIRMED' ||
    Boolean(
      projectStatus &&
        [
          'SUPERVISOR_ASSIGNED',
          'PROPOSAL_SUBMITTED',
          'PROPOSAL_REVISION',
          'IN_PROGRESS',
          'FINAL_SUBMITTED',
          'DEFENSE_SCHEDULED',
          'DEFENSE_EVALUATION',
          'COMPLETED',
        ].includes(projectStatus),
    )
  const milestonesActive = Boolean(
    supervisorConfirmed ||
      (projectStatus &&
        [
          'PROPOSAL_SUBMITTED',
          'PROPOSAL_REVISION',
          'IN_PROGRESS',
          'FINAL_SUBMITTED',
        ].includes(projectStatus)),
  )
  const milestonesDone = Boolean(
    projectStatus &&
      [
        'FINAL_SUBMITTED',
        'DEFENSE_SCHEDULED',
        'DEFENSE_EVALUATION',
        'COMPLETED',
      ].includes(projectStatus),
  )
  const defenseDone = projectStatus === 'COMPLETED'

  const steps: {
    key: string
    label: string
    state: 'completed' | 'current' | 'upcoming'
  }[] = [
    {
      key: 'discover',
      label: 'Discover',
      state: hasTeam || hasProject ? 'completed' : 'current',
    },
    {
      key: 'team',
      label: 'Team',
      state: isTeamFormed
        ? 'completed'
        : hasTeam
          ? 'current'
          : 'upcoming',
    },
    {
      key: 'supervisor',
      label: 'Supervisor',
      state: supervisorConfirmed
        ? 'completed'
        : isTeamFormed || hasProject
          ? 'current'
          : 'upcoming',
    },
    {
      key: 'milestones',
      label: 'Milestones',
      state: milestonesDone
        ? 'completed'
        : milestonesActive
          ? 'current'
          : 'upcoming',
    },
    {
      key: 'defense',
      label: 'Defense',
      state: defenseDone
        ? 'completed'
        : milestonesDone
          ? 'current'
          : 'upcoming',
    },
  ]

  return (
    <div
      data-plain-box="true"
      className="rounded-xl border border-university-200/75 bg-white/95 px-4 py-3.5 ring-1 ring-university-900/5"
      aria-label="5-step capstone journey progress"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
          5-Step Capstone Journey
        </span>
        <span className="text-[11px] font-semibold text-university-700 tabular-nums">
          {steps.filter((s) => s.state === 'completed').length} / 5 steps
          completed
        </span>
      </div>

      <ol className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {steps.map((step, index) => {
          const isCompleted = step.state === 'completed'
          const isCurrent = step.state === 'current'
          return (
            <li key={step.key} className="flex flex-col items-center text-center">
              <div className="flex w-full items-center">
                <span
                  aria-hidden="true"
                  className={`h-0.5 flex-1 ${
                    index === 0
                      ? 'bg-transparent'
                      : isCompleted || isCurrent
                        ? 'bg-university-600/60'
                        : 'bg-slate-200'
                  }`}
                />
                <span
                  className={`relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition ${
                    isCompleted
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : isCurrent
                        ? 'bg-university-600 text-white ring-4 ring-university-600/20'
                        : 'border border-slate-300 bg-white text-slate-400'
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircleIcon className="h-3.5 w-3.5" />
                  ) : (
                    index + 1
                  )}
                  {isCurrent && (
                    <span
                      aria-hidden="true"
                      className="absolute -inset-0.5 animate-ping rounded-full bg-university-600/25"
                    />
                  )}
                </span>
                <span
                  aria-hidden="true"
                  className={`h-0.5 flex-1 ${
                    index === steps.length - 1
                      ? 'bg-transparent'
                      : isCompleted
                        ? 'bg-emerald-500/70'
                        : 'bg-slate-200'
                  }`}
                />
              </div>

              <span
                className={`mt-1.5 text-[11px] font-semibold leading-tight ${
                  isCompleted
                    ? 'text-emerald-800'
                    : isCurrent
                      ? 'text-university-700'
                      : 'text-slate-400'
                }`}
              >
                {step.label}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
