import { useState } from 'react'
import type {
  CriterionBreakdownRow,
  ProjectGradesSummary,
} from '../../types/project'
import { AwardIcon, ChevronDownIcon, ClipboardCheckIcon } from '../icons'
import { MilestoneStageBadge, MilestoneStatusBadge } from './ProjectStatusBadge'

function CriteriaReadonlyTable({
  criteria,
}: {
  criteria: CriterionBreakdownRow[]
}) {
  if (criteria.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-200 bg-cool-grey/60 px-3 py-3 text-xs text-slate-500">
        No criterion marks recorded yet.
      </p>
    )
  }

  return (
    <div className="space-y-2.5">
      {criteria.map((crit) => (
        <div
          key={crit.criterion_id}
          className="rounded-xl border border-slate-200/85 bg-white p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-charcoal">
                {crit.title}
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                {crit.scoring_scope}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold tabular-nums">
              <span className="text-slate-500">
                Weight {Number(crit.weight_percentage).toFixed(0)}%
              </span>
              {crit.scoring_scope === 'TEAM' && crit.average_team_score && (
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
                  {Number(crit.average_team_score).toFixed(2)} /{' '}
                  {Number(crit.max_score)}
                </span>
              )}
            </div>
          </div>

          {crit.scoring_scope === 'TEAM' && crit.comments.length > 0 && (
            <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
              {crit.comments.map((c, idx) => (
                <li key={idx}>
                  <strong className="text-charcoal">{c.evaluator_name}:</strong>{' '}
                  {c.comment}
                </li>
              ))}
            </ul>
          )}

          {crit.scoring_scope === 'INDIVIDUAL' &&
            crit.student_scores.length > 0 && (
              <div className="mt-2.5 grid gap-2 border-t border-slate-100 pt-2.5 sm:grid-cols-2">
                {crit.student_scores.map((ss) => (
                  <div
                    key={ss.student_user_id}
                    className="rounded-lg border border-slate-200/75 bg-cool-grey/50 px-2.5 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-charcoal">
                        {ss.full_name}
                      </span>
                      <span className="font-bold text-university-700 tabular-nums">
                        {ss.average_score !== null
                          ? `${Number(ss.average_score).toFixed(2)} / ${Number(crit.max_score)}`
                          : '—'}
                      </span>
                    </div>
                    {ss.comments.map((c, idx) => (
                      <p
                        key={idx}
                        className="mt-1 text-[11px] text-slate-600"
                      >
                        <strong>{c.evaluator_name}:</strong> {c.comment}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            )}
        </div>
      ))}
    </div>
  )
}

export function ProjectGradesBreakdownCard({
  grades,
}: {
  grades: ProjectGradesSummary
}) {
  const [expandedKey, setExpandedKey] = useState<string | null>(
    grades.defense_component?.is_graded
      ? 'defense'
      : grades.milestone_components.find((m) => m.is_graded)
        ? `ms-${grades.milestone_components.find((m) => m.is_graded)!.milestone_id}`
        : null,
  )

  const totalConfigured = Number(grades.total_configured_weight) || 0
  const milestoneSharePct =
    totalConfigured > 0
      ? Math.round((Number(grades.total_milestone_weight) / totalConfigured) * 100)
      : 60
  const defenseSharePct = totalConfigured > 0 ? 100 - milestoneSharePct : 40

  return (
    <div className="space-y-6">
      {/* Overall Semester Grade Summary & Weight Bar */}
      <section
        data-card-tier="parent"
        className="rounded-2xl border border-slate-200/85 bg-white p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-university-50 text-university-600 ring-1 ring-university-600/10">
              <AwardIcon className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-charcoal sm:text-lg">
                Semester Grade Distribution &amp; Rubric Breakdown
              </h3>
              <p className="text-xs text-slate-500">
                Weighted combination of graded milestones ({Number(grades.total_milestone_weight).toFixed(0)} wt) and averaged defense panel scores ({Number(grades.defense_weight).toFixed(0)} wt)
              </p>
            </div>
          </div>

          <span className="rounded-full bg-university-50 px-3 py-1 text-xs font-bold text-university-700">
            {grades.project_status_display}
          </span>
        </div>

        {/* Visual Milestone vs Defense Weight Bar */}
        <div className="mt-4 rounded-xl border border-slate-200/80 bg-cool-grey/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <span className="text-university-700">
              Milestones Weight Share: {milestoneSharePct}%
            </span>
            <span className="text-violet-700">
              Final Defense Share: {defenseSharePct}%
            </span>
          </div>
          <div className="mt-2 flex h-3 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="bg-university-600 transition-all duration-300"
              style={{ width: `${milestoneSharePct}%` }}
            />
            <div
              className="bg-violet-600 transition-all duration-300"
              style={{ width: `${defenseSharePct}%` }}
            />
          </div>
        </div>

        {/* Per-Student Weighted Grade Cards */}
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {grades.student_grades.map((sg) => (
            <article
              key={sg.student_user_id}
              data-card-tier="leaf"
              className="info-box-3d rounded-xl border border-slate-200/85 bg-cool-grey/45 p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-charcoal">
                    {sg.full_name}
                  </h4>
                  <p className="font-mono text-[11px] text-slate-500">
                    {sg.student_id} &middot; {sg.role_display}
                  </p>
                </div>

                {sg.letter_grade ? (
                  <div className="flex items-center gap-2">
                    <span className="rounded-lg bg-emerald-600 px-2.5 py-1 text-sm font-bold text-white tabular-nums shadow-2xs">
                      {sg.letter_grade}
                    </span>
                    <div className="text-right">
                      <p className="text-sm font-bold text-charcoal tabular-nums">
                        {sg.final_percentage}%
                      </p>
                      <p className="text-[10px] font-semibold text-slate-500 tabular-nums">
                        GPA {sg.gpa_points}
                      </p>
                    </div>
                  </div>
                ) : (
                  <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500">
                    Pending Grades
                  </span>
                )}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-200/70 pt-3 text-xs">
                <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200/70">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">
                    Milestones Avg
                  </p>
                  <p className="mt-0.5 font-bold text-university-700 tabular-nums">
                    {sg.milestone_weighted_average !== null
                      ? `${sg.milestone_weighted_average}%`
                      : '—'}
                  </p>
                </div>
                <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200/70">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">
                    Defense Panel Avg
                  </p>
                  <p className="mt-0.5 font-bold text-violet-700 tabular-nums">
                    {sg.defense_average !== null
                      ? `${sg.defense_average}%`
                      : '—'}
                  </p>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Expandable Milestone & Final Defense Rubric Scorecards */}
      <section
        data-card-tier="parent"
        className="rounded-2xl border border-slate-200/85 bg-white p-6"
      >
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-university-50 text-university-600">
            <ClipboardCheckIcon className="h-4.5 w-4.5" />
          </span>
          <div>
            <h3 className="text-base font-bold text-charcoal">
              Detailed Rubric Scorecards
            </h3>
            <p className="text-xs text-slate-500">
              Expand any graded milestone or defense evaluation to inspect criterion marks
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {grades.milestone_components.map((ms) => {
            const key = `ms-${ms.milestone_id}`
            const isOpen = expandedKey === key
            return (
              <div
                key={key}
                className="rounded-xl border border-slate-200/85 bg-cool-grey/40"
              >
                <button
                  type="button"
                  onClick={() => setExpandedKey(isOpen ? null : key)}
                  className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 text-left"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-charcoal sm:text-sm">
                      {ms.order}. {ms.title}
                    </span>
                    <MilestoneStageBadge
                      stageKind={ms.stage_kind}
                      label={ms.stage_kind_display}
                    />
                    <MilestoneStatusBadge
                      status={ms.status}
                      label={ms.status_display}
                    />
                    <span className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 tabular-nums">
                      Weight {Number(ms.weight_percentage).toFixed(0)}%
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span
                      className={
                        ms.is_graded ? 'text-emerald-700' : 'text-slate-400'
                      }
                    >
                      {ms.is_graded
                        ? `${ms.evaluations.length} evaluation(s)`
                        : 'Not graded yet'}
                    </span>
                    <ChevronDownIcon
                      className={`h-4 w-4 text-slate-500 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                {isOpen && (
                  <div className="space-y-3 border-t border-slate-200/80 px-4 py-3.5">
                    {ms.evaluations.map((ev) => (
                      <div
                        key={ev.evaluation_id}
                        className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            Graded by{' '}
                            <strong className="text-charcoal">
                              {ev.evaluator_name}
                            </strong>{' '}
                            &middot; {ev.rubric_name}
                          </span>
                        </div>
                        {ev.overall_comments && (
                          <p className="mt-1 italic text-slate-600">
                            &ldquo;{ev.overall_comments}&rdquo;
                          </p>
                        )}
                      </div>
                    ))}
                    <CriteriaReadonlyTable criteria={ms.criteria_breakdown} />
                  </div>
                )}
              </div>
            )
          })}

          {grades.defense_component && (
            <div className="rounded-xl border border-violet-200 bg-violet-50/35">
              <button
                type="button"
                onClick={() =>
                  setExpandedKey(expandedKey === 'defense' ? null : 'defense')
                }
                className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 text-left"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-charcoal sm:text-sm">
                    Final Defense Evaluation ({grades.defense_component.rubric_name})
                  </span>
                  <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-bold text-violet-800">
                    {grades.defense_component.status_display}
                  </span>
                  <span className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-violet-700 ring-1 ring-violet-200 tabular-nums">
                    Weight {Number(grades.defense_component.defense_weight_percentage).toFixed(0)}%
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs font-semibold">
                  <span className="text-violet-700 tabular-nums">
                    {grades.defense_component.panel_submitted_count} /{' '}
                    {grades.defense_component.panel_assigned_count} Panelists Submitted
                  </span>
                  <ChevronDownIcon
                    className={`h-4 w-4 text-violet-600 transition-transform ${
                      expandedKey === 'defense' ? 'rotate-180' : ''
                    }`}
                  />
                </div>
              </button>

              {expandedKey === 'defense' && (
                <div className="space-y-3 border-t border-violet-200/70 px-4 py-3.5">
                  {grades.defense_component.evaluations.map((ev) => (
                    <div
                      key={ev.evaluation_id}
                      className="rounded-lg border border-violet-200/75 bg-white px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          Panelist:{' '}
                          <strong className="text-charcoal">
                            {ev.evaluator_name}
                          </strong>
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {new Date(ev.submitted_at).toLocaleDateString()}
                        </span>
                      </div>
                      {ev.overall_comments && (
                        <p className="mt-1 italic text-slate-600">
                          &ldquo;{ev.overall_comments}&rdquo;
                        </p>
                      )}
                    </div>
                  ))}
                  <CriteriaReadonlyTable
                    criteria={grades.defense_component.criteria_breakdown}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
