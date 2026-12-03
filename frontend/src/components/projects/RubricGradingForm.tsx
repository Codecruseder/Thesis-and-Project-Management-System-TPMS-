import { useMemo, useState, type FormEvent } from 'react'
import type {
  Evaluation,
  EvaluationScoreInput,
  ProjectTeamMember,
  Rubric,
} from '../../types/project'
import { CheckCircleIcon } from '../icons'

function previewLetterGrade(pct: number): string {
  if (pct >= 80) return 'A+'
  if (pct >= 75) return 'A'
  if (pct >= 70) return 'A-'
  if (pct >= 65) return 'B+'
  if (pct >= 60) return 'B'
  if (pct >= 55) return 'B-'
  if (pct >= 50) return 'C+'
  if (pct >= 45) return 'C'
  if (pct >= 40) return 'D'
  return 'F'
}

interface RubricGradingFormProps {
  rubric: Rubric
  teamMembers: ProjectTeamMember[]
  existingEvaluation?: Evaluation | null
  submitting?: boolean
  submitLabel?: string
  errorMessage?: string | null
  onSubmit: (payload: {
    overall_comments: string
    scores: EvaluationScoreInput[]
  }) => Promise<void> | void
  onCancel?: () => void
}

function buildInitialScoreMap(
  rubric: Rubric,
  teamMembers: ProjectTeamMember[],
  existingEvaluation?: Evaluation | null,
): Record<string, string> {
  const map: Record<string, string> = {}
  for (const crit of rubric.criteria) {
    if (crit.scoring_scope === 'TEAM') {
      const match = existingEvaluation?.scores.find(
        (s) => s.criterion_id === crit.id && s.student_id === null,
      )
      map[`${crit.id}:team`] = match ? String(Number(match.score)) : ''
    } else {
      for (const m of teamMembers) {
        const uid = m.student.user_id
        const match = existingEvaluation?.scores.find(
          (s) => s.criterion_id === crit.id && s.student_id === uid,
        )
        map[`${crit.id}:${uid}`] = match ? String(Number(match.score)) : ''
      }
    }
  }
  return map
}

function buildInitialCommentMap(
  rubric: Rubric,
  teamMembers: ProjectTeamMember[],
  existingEvaluation?: Evaluation | null,
): Record<string, string> {
  const map: Record<string, string> = {}
  for (const crit of rubric.criteria) {
    if (crit.scoring_scope === 'TEAM') {
      const match = existingEvaluation?.scores.find(
        (s) => s.criterion_id === crit.id && s.student_id === null,
      )
      map[`${crit.id}:team`] = match?.comment ?? ''
    } else {
      for (const m of teamMembers) {
        const uid = m.student.user_id
        const match = existingEvaluation?.scores.find(
          (s) => s.criterion_id === crit.id && s.student_id === uid,
        )
        map[`${crit.id}:${uid}`] = match?.comment ?? ''
      }
    }
  }
  return map
}

export function RubricGradingForm({
  rubric,
  teamMembers,
  existingEvaluation = null,
  submitting = false,
  submitLabel = 'Submit Rubric Evaluation',
  errorMessage = null,
  onSubmit,
  onCancel,
}: RubricGradingFormProps) {
  const [scoresMap, setScoresMap] = useState<Record<string, string>>(() =>
    buildInitialScoreMap(rubric, teamMembers, existingEvaluation),
  )
  const [commentsMap, setCommentsMap] = useState<Record<string, string>>(() =>
    buildInitialCommentMap(rubric, teamMembers, existingEvaluation),
  )
  const [overallComments, setOverallComments] = useState(
    existingEvaluation?.overall_comments ?? '',
  )
  const [localError, setLocalError] = useState<string | null>(null)

  const livePreviews = useMemo(() => {
    return teamMembers.map((m) => {
      const uid = m.student.user_id
      let total = 0
      let filled = true
      for (const crit of rubric.criteria) {
        const key =
          crit.scoring_scope === 'TEAM'
            ? `${crit.id}:team`
            : `${crit.id}:${uid}`
        const raw = scoresMap[key] ?? ''
        if (raw.trim() === '') {
          filled = false
          continue
        }
        const val = Number(raw)
        const max = Number(crit.max_score)
        const weight = Number(crit.weight_percentage)
        if (Number.isFinite(val) && max > 0) {
          total += (Math.min(Math.max(val, 0), max) / max) * weight
        }
      }
      const rounded = Math.round(total * 100) / 100
      return {
        userId: uid,
        fullName: m.student.full_name,
        studentId: m.student.student_id,
        percentage: rounded,
        letter: previewLetterGrade(rounded),
        filled,
      }
    })
  }, [rubric.criteria, scoresMap, teamMembers])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setLocalError(null)

    const payloadScores: EvaluationScoreInput[] = []
    for (const crit of rubric.criteria) {
      const max = Number(crit.max_score)
      if (crit.scoring_scope === 'TEAM') {
        const key = `${crit.id}:team`
        const raw = (scoresMap[key] ?? '').trim()
        const num = Number(raw)
        if (!raw || !Number.isFinite(num) || num < 0 || num > max) {
          setLocalError(
            `Enter a valid team score between 0 and ${max} for "${crit.title}".`,
          )
          return
        }
        payloadScores.push({
          criterion_id: crit.id,
          student_id: null,
          score: num,
          comment: (commentsMap[key] ?? '').trim(),
        })
      } else {
        for (const m of teamMembers) {
          const uid = m.student.user_id
          const key = `${crit.id}:${uid}`
          const raw = (scoresMap[key] ?? '').trim()
          const num = Number(raw)
          if (!raw || !Number.isFinite(num) || num < 0 || num > max) {
            setLocalError(
              `Enter a valid score between 0 and ${max} for ${m.student.full_name} on "${crit.title}".`,
            )
            return
          }
          payloadScores.push({
            criterion_id: crit.id,
            student_id: uid,
            score: num,
            comment: (commentsMap[key] ?? '').trim(),
          })
        }
      }
    }

    await onSubmit({
      overall_comments: overallComments.trim(),
      scores: payloadScores,
    })
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      {(localError || errorMessage) && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
        >
          {localError || errorMessage}
        </div>
      )}

      {/* Live Auto-Calculated Per-Student Score Preview */}
      <div className="rounded-xl border border-university-200 bg-university-50/55 p-3.5">
        <p className="text-[11px] font-bold uppercase tracking-wide text-university-700">
          Live Weighted Score Preview ({rubric.name})
        </p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {livePreviews.map((p) => (
            <div
              key={p.userId}
              className="flex items-center justify-between rounded-lg border border-university-200/70 bg-white px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <p className="truncate font-bold text-charcoal">{p.fullName}</p>
                <p className="font-mono text-[10px] text-slate-500">
                  {p.studentId}
                </p>
              </div>
              <div className="text-right">
                <span className="font-bold text-university-700 tabular-nums">
                  {p.percentage.toFixed(2)}%
                </span>
                <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                  {p.letter}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Criteria Scoring Inputs */}
      <div className="space-y-3">
        {rubric.criteria.map((crit) => (
          <div
            key={crit.id}
            data-card-tier="leaf"
            className="rounded-xl border border-slate-200/85 bg-white p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-university-600 text-[10px] font-bold text-white">
                    {crit.order}
                  </span>
                  <h4 className="text-xs font-bold text-charcoal sm:text-sm">
                    {crit.title}
                  </h4>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                      crit.scoring_scope === 'INDIVIDUAL'
                        ? 'bg-violet-50 text-violet-700 ring-1 ring-violet-200'
                        : 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                    }`}
                  >
                    {crit.scoring_scope === 'INDIVIDUAL'
                      ? 'Individual Per Student'
                      : 'Shared Team Score'}
                  </span>
                </div>
                {crit.description && (
                  <p className="mt-1 text-xs text-slate-500">
                    {crit.description}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 text-[11px] font-semibold">
                <span className="rounded bg-university-50 px-2 py-0.5 text-university-700 tabular-nums">
                  Weight {Number(crit.weight_percentage).toFixed(0)}%
                </span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700 tabular-nums">
                  Max {Number(crit.max_score)} pts
                </span>
              </div>
            </div>

            {crit.scoring_scope === 'TEAM' ? (
              <div className="mt-3 grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Team Score (0 – {Number(crit.max_score)})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={Number(crit.max_score)}
                    step="0.5"
                    required
                    value={scoresMap[`${crit.id}:team`] ?? ''}
                    onChange={(e) => {
                      setLocalError(null)
                      setScoresMap((prev) => ({
                        ...prev,
                        [`${crit.id}:team`]: e.target.value,
                      }))
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-charcoal focus:border-university-600 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-9">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Criterion Remarks (optional)
                  </label>
                  <input
                    type="text"
                    value={commentsMap[`${crit.id}:team`] ?? ''}
                    onChange={(e) =>
                      setCommentsMap((prev) => ({
                        ...prev,
                        [`${crit.id}:team`]: e.target.value,
                      }))
                    }
                    placeholder="Specific feedback on this team criterion..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-charcoal focus:border-university-600 focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-2.5">
                {teamMembers.map((member) => {
                  const uid = member.student.user_id
                  const key = `${crit.id}:${uid}`
                  return (
                    <div
                      key={uid}
                      className="grid items-center gap-2.5 rounded-lg border border-slate-200/75 bg-cool-grey/50 p-2.5 sm:grid-cols-12"
                    >
                      <div className="sm:col-span-4">
                        <p className="text-xs font-bold text-charcoal">
                          {member.student.full_name}
                        </p>
                        <p className="font-mono text-[10px] text-slate-500">
                          {member.student.student_id} &middot;{' '}
                          {member.role_display}
                        </p>
                      </div>
                      <div className="sm:col-span-3">
                        <input
                          type="number"
                          min={0}
                          max={Number(crit.max_score)}
                          step="0.5"
                          required
                          aria-label={`Score for ${member.student.full_name} on ${crit.title}`}
                          value={scoresMap[key] ?? ''}
                          onChange={(e) => {
                            setLocalError(null)
                            setScoresMap((prev) => ({
                              ...prev,
                              [key]: e.target.value,
                            }))
                          }}
                          placeholder={`0 – ${Number(crit.max_score)}`}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-charcoal focus:border-university-600 focus:outline-none"
                        />
                      </div>
                      <div className="sm:col-span-5">
                        <input
                          type="text"
                          value={commentsMap[key] ?? ''}
                          onChange={(e) =>
                            setCommentsMap((prev) => ({
                              ...prev,
                              [key]: e.target.value,
                            }))
                          }
                          placeholder={`Note for ${member.student.first_name}...`}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-charcoal focus:border-university-600 focus:outline-none"
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Overall Evaluation Summary */}
      <div>
        <label className="block text-xs font-semibold text-charcoal">
          Overall Evaluation Summary (optional)
        </label>
        <textarea
          rows={2}
          value={overallComments}
          onChange={(e) => setOverallComments(e.target.value)}
          placeholder="Overall strengths, recommendations, and rubric summary..."
          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-600 focus:outline-none"
        />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-700 disabled:opacity-60"
        >
          <CheckCircleIcon className="h-4 w-4" />
          {submitting ? 'Saving Grades...' : submitLabel}
        </button>
      </div>
    </form>
  )
}
