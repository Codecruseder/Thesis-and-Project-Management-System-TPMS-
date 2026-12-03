import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../../api/client'
import {
  createDefenseSession,
  fetchDefenseEligibleProjects,
  fetchDefenses,
  finalizeDefenseSession,
} from '../../api/projects'
import type {
  DefenseSession,
  EligibleEvaluator,
  PanelRole,
  ProjectDetail,
  Rubric,
} from '../../types/project'
import { formatDepartmentLabel } from '../../utils/profile'
import {
  CalendarIcon,
  CheckCircleIcon,
  PlusIcon,
  ShieldCheckIcon,
  TrashIcon,
} from '../icons'
import { ProjectLifecycleBadge } from './ProjectStatusBadge'

interface PanelDraftMember {
  localKey: string
  evaluator_id: string
  panel_role: PanelRole
}

interface DefenseSchedulerPanelProps {
  authorizedDepartment?: string | null
  isAdminMode?: boolean
}

export function DefenseSchedulerPanel({
  authorizedDepartment = null,
  isAdminMode = false,
}: DefenseSchedulerPanelProps) {
  const [eligibleProjects, setEligibleProjects] = useState<ProjectDetail[]>([])
  const [evaluators, setEvaluators] = useState<EligibleEvaluator[]>([])
  const [rubrics, setRubrics] = useState<Rubric[]>([])
  const [defenses, setDefenses] = useState<DefenseSession[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  const [schedulingProject, setSchedulingProject] =
    useState<ProjectDetail | null>(null)
  const [formRubricId, setFormRubricId] = useState('')
  const [formDateTime, setFormDateTime] = useState('')
  const [formLocation, setFormLocation] = useState('')
  const [formWeight, setFormWeight] = useState('40')
  const [formNotes, setFormNotes] = useState('')
  const [panelDraft, setPanelDraft] = useState<PanelDraftMember[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [finalizingId, setFinalizingId] = useState<number | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      fetchDefenseEligibleProjects(controller.signal),
      fetchDefenses(controller.signal),
    ])
      .then(([eligRes, defRes]) => {
        if (controller.signal.aborted) return
        setEligibleProjects(eligRes.eligible_projects)
        setEvaluators(eligRes.evaluators)
        setRubrics(eligRes.rubrics)
        setDefenses(defRes.defenses)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load defense scheduler data.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [reloadNonce])

  const openSchedulerForProject = (proj: ProjectDetail) => {
    setError(null)
    setBanner(null)
    setSchedulingProject(proj)
    const deptMatchRubric =
      rubrics.find(
        (r) => r.department.toLowerCase() === proj.department.toLowerCase(),
      ) ?? rubrics[0]
    setFormRubricId(deptMatchRubric ? String(deptMatchRubric.id) : '')
    const defaultDate = new Date(Date.now() + 72 * 3600 * 1000)
    const pad = (n: number) => String(n).padStart(2, '0')
    setFormDateTime(
      `${defaultDate.getFullYear()}-${pad(defaultDate.getMonth() + 1)}-${pad(defaultDate.getDate())}T10:00`,
    )
    setFormLocation('')
    setFormWeight('40')
    setFormNotes('')
    const firstPanel = evaluators.find((e) => e.role === 'DEFENSE_PANEL') ?? evaluators[0]
    setPanelDraft(
      firstPanel
        ? [
            {
              localKey: `pm-${Date.now()}-1`,
              evaluator_id: String(firstPanel.id),
              panel_role: 'CHAIR',
            },
          ]
        : [],
    )
  }

  const handleScheduleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!schedulingProject) return
    setError(null)
    setBanner(null)

    if (!formRubricId) {
      setError('Select a Final Defense Rubric before scheduling.')
      return
    }
    if (!formDateTime || !formLocation.trim()) {
      setError('Defense date/time and room or meeting link are required.')
      return
    }
    if (panelDraft.length === 0) {
      setError('Assign at least one evaluator to the defense panel.')
      return
    }

    const parsedDate = new Date(formDateTime)
    if (Number.isNaN(parsedDate.getTime())) {
      setError('Enter a valid scheduled date and time.')
      return
    }

    setSubmitting(true)
    try {
      await createDefenseSession({
        project_id: schedulingProject.id,
        rubric_id: Number(formRubricId),
        scheduled_at: parsedDate.toISOString(),
        location_or_link: formLocation.trim(),
        notes: formNotes.trim(),
        defense_weight_percentage: Number(formWeight) || 40,
        panel_members: panelDraft.map((item) => ({
          evaluator_id: Number(item.evaluator_id),
          panel_role: item.panel_role,
        })),
      })
      setBanner(
        `Scheduled final defense for "${schedulingProject.title}" and notified team & panelists.`,
      )
      setSchedulingProject(null)
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to schedule defense session.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleFinalize = async (defense: DefenseSession) => {
    setError(null)
    setBanner(null)
    setFinalizingId(defense.id)
    try {
      await finalizeDefenseSession(defense.id)
      setBanner(
        `Finalized "${defense.project.title}"! Project marked Completed and semester grades published.`,
      )
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to finalize defense session.',
      )
    } finally {
      setFinalizingId(null)
    }
  }

  return (
    <div className="space-y-6">
      {banner && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800"
        >
          {banner}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
        >
          {error}
        </div>
      )}

      {/* Ready for Defense (FINAL_SUBMITTED) */}
      <section
        data-card-tier="parent"
        className="rounded-2xl border border-slate-200/85 bg-white p-6 sm:p-7"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-university-50 text-university-600 ring-1 ring-university-600/10">
              <CalendarIcon className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-charcoal sm:text-lg">
                Ready for Defense Scheduling
              </h3>
              <p className="text-xs text-slate-500">
                {isAdminMode
                  ? 'Projects in Final Submitted status across all departments ready for panel assignment.'
                  : authorizedDepartment
                    ? `${formatDepartmentLabel(authorizedDepartment)} projects in Final Submitted status ready for panel assignment.`
                    : 'Department assignment required.'}
              </p>
            </div>
          </div>

          <span className="rounded-full bg-university-50 px-3 py-1 text-xs font-bold text-university-700 tabular-nums">
            {eligibleProjects.length} Ready
          </span>
        </div>

        {/* Inline Schedule Form */}
        {schedulingProject && (
          <form
            onSubmit={(e) => void handleScheduleSubmit(e)}
            className="mt-4 rounded-xl border border-university-200 bg-university-50/45 p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-university-100 pb-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-university-700">
                  Schedule Final Defense
                </p>
                <h4 className="text-sm font-bold text-charcoal">
                  {schedulingProject.title} ({schedulingProject.team.name})
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setSchedulingProject(null)}
                className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-charcoal"
              >
                Close
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-charcoal">
                  Defense Date &amp; Time *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={formDateTime}
                  onChange={(e) => setFormDateTime(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-charcoal">
                  Room or Meeting Link *
                </label>
                <input
                  type="text"
                  required
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  placeholder="e.g. Room 402 or https://meet..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-charcoal">
                  Final Defense Rubric *
                </label>
                <select
                  required
                  value={formRubricId}
                  onChange={(e) => setFormRubricId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal"
                >
                  <option value="">Select rubric...</option>
                  {rubrics.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.department})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-charcoal">
                  Defense Grade Weight (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="1"
                  value={formWeight}
                  onChange={(e) => setFormWeight(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal"
                />
              </div>
            </div>

            <div className="mt-3">
              <label className="block text-xs font-semibold text-charcoal">
                Session Notes (optional)
              </label>
              <input
                type="text"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Instructions for presenting team and evaluators..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal"
              />
            </div>

            {/* Dynamic Panelists List */}
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                  Assign Panel Evaluators ({panelDraft.length})
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const unused =
                      evaluators.find(
                        (ev) =>
                          !panelDraft.some(
                            (p) => Number(p.evaluator_id) === ev.id,
                          ),
                      ) ?? evaluators[0]
                    if (!unused) return
                    setPanelDraft((prev) => [
                      ...prev,
                      {
                        localKey: `pm-${Date.now()}-${prev.length + 1}`,
                        evaluator_id: String(unused.id),
                        panel_role: 'MEMBER',
                      },
                    ])
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-university-200 bg-white px-2.5 py-1 text-xs font-semibold text-university-700 hover:bg-university-50"
                >
                  <PlusIcon className="h-3.5 w-3.5" />
                  Add Panelist
                </button>
              </div>

              {panelDraft.map((row) => (
                <div
                  key={row.localKey}
                  className="grid items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 sm:grid-cols-12"
                >
                  <div className="sm:col-span-7">
                    <select
                      value={row.evaluator_id}
                      onChange={(e) =>
                        setPanelDraft((prev) =>
                          prev.map((item) =>
                            item.localKey === row.localKey
                              ? { ...item, evaluator_id: e.target.value }
                              : item,
                          ),
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-charcoal"
                    >
                      {evaluators.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.full_name} ({ev.role_display}
                          {ev.department ? ` · ${ev.department}` : ''})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-4">
                    <select
                      value={row.panel_role}
                      onChange={(e) =>
                        setPanelDraft((prev) =>
                          prev.map((item) =>
                            item.localKey === row.localKey
                              ? {
                                  ...item,
                                  panel_role: e.target.value as PanelRole,
                                }
                              : item,
                          ),
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-charcoal"
                    >
                      <option value="CHAIR">Panel Chair</option>
                      <option value="MEMBER">Panel Member</option>
                      <option value="EXTERNAL">External Examiner</option>
                    </select>
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      disabled={panelDraft.length <= 1}
                      onClick={() =>
                        setPanelDraft((prev) =>
                          prev.filter((item) => item.localKey !== row.localKey),
                        )
                      }
                      className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100 disabled:opacity-40"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSchedulingProject(null)}
                className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="cursor-pointer rounded-lg bg-university-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-university-700 disabled:opacity-60"
              >
                {submitting ? 'Scheduling...' : 'Confirm Defense Schedule'}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {[1, 2].map((slot) => (
              <div
                key={slot}
                className="h-24 animate-pulse rounded-xl border border-slate-200 bg-slate-50"
              />
            ))}
          </div>
        ) : eligibleProjects.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-cool-grey/60 p-6 text-center text-sm text-slate-500">
            No Final Submitted projects waiting for defense scheduling right now.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {eligibleProjects.map((proj) => (
              <article
                key={proj.id}
                data-card-tier="leaf"
                className="info-box-3d flex flex-col justify-between rounded-xl border border-slate-200/85 bg-cool-grey/45 p-4 sm:p-5"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ProjectLifecycleBadge
                      status={proj.status}
                      label={proj.status_display}
                    />
                    <span className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
                      {formatDepartmentLabel(proj.department)}
                    </span>
                  </div>
                  <h4 className="mt-2 text-sm font-bold text-charcoal sm:text-base">
                    {proj.title}
                  </h4>
                  <p className="mt-1 text-xs text-slate-600">
                    Team: <strong className="text-charcoal">{proj.team.name}</strong>{' '}
                    &middot; Supervisor:{' '}
                    {proj.supervisor?.full_name ?? 'N/A'}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-200/70 pt-3">
                  <Link
                    to={`/projects/${proj.id}/submissions`}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-charcoal hover:bg-slate-50"
                  >
                    Inspect Deliverables
                  </Link>
                  <button
                    type="button"
                    onClick={() => openSchedulerForProject(proj)}
                    className="cursor-pointer rounded-lg bg-university-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-university-700"
                  >
                    Schedule Defense
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Scheduled & Active Defenses Monitor */}
      <section
        data-card-tier="parent"
        className="rounded-2xl border border-slate-200/85 bg-white p-6 sm:p-7"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
              <ShieldCheckIcon className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-charcoal sm:text-lg">
                Scheduled &amp; Completed Defense Sessions
              </h3>
              <p className="text-xs text-slate-500">
                Monitor panelist grading completion and finalize defenses to publish semester grades
              </p>
            </div>
          </div>
          <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-700 tabular-nums">
            {defenses.length} Total
          </span>
        </div>

        {loading ? (
          <div className="mt-4 h-28 animate-pulse rounded-xl bg-slate-50" />
        ) : defenses.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-cool-grey/60 p-6 text-center text-sm text-slate-500">
            No defense sessions scheduled yet.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {defenses.map((d) => (
              <article
                key={d.id}
                data-card-tier="leaf"
                className="info-box-3d flex flex-col justify-between gap-4 rounded-xl border border-slate-200/85 bg-cool-grey/45 p-4 sm:p-5 lg:flex-row lg:items-center"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <ProjectLifecycleBadge
                      status={d.project.status}
                      label={d.status_display}
                    />
                    <span className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-university-700 ring-1 ring-slate-200 tabular-nums">
                      {d.evaluations_submitted_count} / {d.panel_members_count} Panelists Submitted
                    </span>
                    <span className="text-[11px] font-medium text-slate-500">
                      {formatDepartmentLabel(d.project.department)}
                    </span>
                  </div>

                  <h4 className="text-sm font-bold text-charcoal sm:text-base">
                    {d.project.title}
                  </h4>

                  <p className="text-xs text-slate-600">
                    Team:{' '}
                    <strong className="text-charcoal">
                      {d.project.team.name}
                    </strong>{' '}
                    &middot;{' '}
                    {new Date(d.scheduled_at).toLocaleString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}{' '}
                    &middot; {d.location_or_link}
                  </p>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {d.panel_members.map((pm) => (
                      <span
                        key={pm.id}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                          pm.has_submitted
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                            : 'bg-white text-slate-600 ring-1 ring-slate-200'
                        }`}
                      >
                        {pm.full_name} ({pm.panel_role_display}){' '}
                        {pm.has_submitted ? '✓' : ''}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Link
                    to={`/defenses/${d.id}/evaluate`}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-charcoal transition hover:bg-university-50 hover:text-university-700"
                  >
                    Open Chamber &amp; Grades
                  </Link>
                  {d.status !== 'COMPLETED' && (
                    <button
                      type="button"
                      disabled={
                        finalizingId === d.id ||
                        d.evaluations_submitted_count === 0
                      }
                      title={
                        d.evaluations_submitted_count === 0
                          ? 'At least one panelist evaluation is required first'
                          : undefined
                      }
                      onClick={() => void handleFinalize(d)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <CheckCircleIcon className="h-3.5 w-3.5" />
                      {finalizingId === d.id
                        ? 'Finalizing...'
                        : 'Finalize & Complete Project'}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
