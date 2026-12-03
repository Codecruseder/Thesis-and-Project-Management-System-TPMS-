import { useEffect, useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import {
  createDefenseSession,
  fetchDefenseSchedulerOptions,
  updateDefenseSession,
} from '../../api/projects'
import type {
  DefenseSession,
  EligibleEvaluator,
  PanelRole,
  ProjectDetail,
  Rubric,
} from '../../types/project'
import { formatDepartmentLabel } from '../../utils/profile'
import { CalendarIcon, PlusIcon, TrashIcon, XIcon } from '../icons'

export interface ScheduleDefenseProjectOption {
  id: number
  title: string
  department: string
  project_type_display?: string
  team: {
    id: number
    name: string
  }
}

interface PanelDraftMember {
  localKey: string
  evaluator_id: string
  panel_role: PanelRole
}

interface ScheduleDefenseModalProps {
  open: boolean
  initialProject?: ScheduleDefenseProjectOption | null
  existingDefense?: DefenseSession | null
  onClose: () => void
  onSuccess: (defense: DefenseSession, mode: 'create' | 'edit') => void
}

function toLocalDateTimeInput(isoValue: string | null | undefined): string {
  const date = isoValue
    ? new Date(isoValue)
    : new Date(Date.now() + 72 * 3600 * 1000)
  if (Number.isNaN(date.getTime())) {
    const fallback = new Date(Date.now() + 72 * 3600 * 1000)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${fallback.getFullYear()}-${pad(fallback.getMonth() + 1)}-${pad(fallback.getDate())}T10:00`
  }
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function ScheduleDefenseModal({
  open,
  initialProject = null,
  existingDefense = null,
  onClose,
  onSuccess,
}: ScheduleDefenseModalProps) {
  if (!open) return null

  const modalKey = existingDefense
    ? `edit-${existingDefense.id}-${existingDefense.updated_at}`
    : `create-${initialProject?.id ?? 'any'}`

  return (
    <ScheduleDefenseModalInner
      key={modalKey}
      initialProject={initialProject}
      existingDefense={existingDefense}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  )
}

function ScheduleDefenseModalInner({
  initialProject = null,
  existingDefense = null,
  onClose,
  onSuccess,
}: Omit<ScheduleDefenseModalProps, 'open'>) {
  const isEditMode = Boolean(existingDefense)

  const [loadingOptions, setLoadingOptions] = useState(true)
  const [eligibleProjects, setEligibleProjects] = useState<ProjectDetail[]>([])
  const [evaluators, setEvaluators] = useState<EligibleEvaluator[]>([])
  const [rubrics, setRubrics] = useState<Rubric[]>([])

  const [selectedProjectId, setSelectedProjectId] = useState(() =>
    existingDefense
      ? String(existingDefense.project.id)
      : initialProject
        ? String(initialProject.id)
        : '',
  )
  const [rubricId, setRubricId] = useState(() =>
    existingDefense ? String(existingDefense.rubric.id) : '',
  )
  const [scheduledAt, setScheduledAt] = useState(() =>
    toLocalDateTimeInput(existingDefense?.scheduled_at ?? null),
  )
  const [locationOrLink, setLocationOrLink] = useState(
    () => existingDefense?.location_or_link ?? '',
  )
  const [defenseWeight, setDefenseWeight] = useState(() =>
    existingDefense
      ? String(Number(existingDefense.defense_weight_percentage) || 40)
      : '40',
  )
  const [notes, setNotes] = useState(() => existingDefense?.notes ?? '')
  const [panelMembers, setPanelMembers] = useState<PanelDraftMember[]>(() =>
    existingDefense
      ? existingDefense.panel_members.map((pm, idx) => ({
          localKey: `pm-edit-${pm.id}-${idx}`,
          evaluator_id: String(pm.evaluator_id),
          panel_role: pm.panel_role,
        }))
      : [],
  )

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [submitting, onClose])

  useEffect(() => {
    const controller = new AbortController()

    fetchDefenseSchedulerOptions(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setError(null)
        const evalList = res.available_evaluators ?? res.evaluators ?? []
        const rubricList = res.defense_rubrics ?? res.rubrics ?? []
        setEligibleProjects(res.eligible_projects)
        setEvaluators(evalList)
        setRubrics(rubricList)

        if (!existingDefense) {
          const targetProject =
            initialProject ?? res.eligible_projects[0] ?? null
          if (targetProject) {
            setSelectedProjectId(String(targetProject.id))
            const deptRubric =
              rubricList.find(
                (r) =>
                  r.department.toLowerCase() ===
                  targetProject.department.toLowerCase(),
              ) ?? rubricList[0]
            if (deptRubric) {
              setRubricId(String(deptRubric.id))
            }
          } else if (rubricList[0]) {
            setRubricId(String(rubricList[0].id))
          }

          const firstPanel =
            evalList.find((e) => e.role === 'DEFENSE_PANEL') ?? evalList[0]
          setPanelMembers(
            firstPanel
              ? [
                  {
                    localKey: `pm-init-${Date.now()}`,
                    evaluator_id: String(firstPanel.id),
                    panel_role: 'CHAIR',
                  },
                ]
              : [],
          )
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load defense scheduler options.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingOptions(false)
        }
      })

    return () => controller.abort()
  }, [initialProject, existingDefense])

  const activeProject: ScheduleDefenseProjectOption | null = existingDefense
    ? existingDefense.project
    : initialProject ??
      eligibleProjects.find((p) => String(p.id) === selectedProjectId) ??
      null

  const handleProjectChange = (nextId: string) => {
    setSelectedProjectId(nextId)
    const matched = eligibleProjects.find((p) => String(p.id) === nextId)
    if (matched) {
      const deptRubric =
        rubrics.find(
          (r) => r.department.toLowerCase() === matched.department.toLowerCase(),
        ) ?? rubrics[0]
      if (deptRubric) {
        setRubricId(String(deptRubric.id))
      }
    }
  }

  const addPanelMember = () => {
    const usedIds = new Set(panelMembers.map((p) => p.evaluator_id))
    const nextEval = evaluators.find((e) => !usedIds.has(String(e.id)))
    if (!nextEval) {
      setError(
        'All eligible faculty & defense panel evaluators are already assigned.',
      )
      return
    }
    setPanelMembers((prev) => [
      ...prev,
      {
        localKey: `pm-${Date.now()}-${prev.length + 1}`,
        evaluator_id: String(nextEval.id),
        panel_role: prev.some((p) => p.panel_role === 'CHAIR')
          ? 'MEMBER'
          : 'CHAIR',
      },
    ])
  }

  const updatePanelRow = (
    localKey: string,
    patch: Partial<{ evaluator_id: string; panel_role: PanelRole }>,
  ) => {
    setPanelMembers((prev) =>
      prev.map((row) =>
        row.localKey === localKey ? { ...row, ...patch } : row,
      ),
    )
  }

  const removePanelRow = (localKey: string) => {
    setPanelMembers((prev) => prev.filter((row) => row.localKey !== localKey))
  }

  const rubricLocked = Boolean(
    existingDefense && existingDefense.evaluations_submitted_count > 0,
  )

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    const projectIdNum = existingDefense
      ? existingDefense.project.id
      : Number(selectedProjectId)

    if (!projectIdNum) {
      setError('Select a Final Submitted project to schedule.')
      return
    }
    if (!scheduledAt || !locationOrLink.trim()) {
      setError('Scheduled date/time and room or meeting link are required.')
      return
    }
    const parsedDate = new Date(scheduledAt)
    if (Number.isNaN(parsedDate.getTime())) {
      setError('Enter a valid date and time for the defense session.')
      return
    }
    if (panelMembers.length === 0) {
      setError('Assign at least one evaluator to the defense panel.')
      return
    }
    const seenIds = new Set<string>()
    for (const member of panelMembers) {
      if (!member.evaluator_id) {
        setError('Every defense panel slot must select an evaluator.')
        return
      }
      if (seenIds.has(member.evaluator_id)) {
        setError('Each evaluator may only appear once on the defense panel.')
        return
      }
      seenIds.add(member.evaluator_id)
    }

    setSubmitting(true)
    try {
      if (existingDefense) {
        const res = await updateDefenseSession(existingDefense.id, {
          ...(rubricLocked || !rubricId ? {} : { rubric_id: Number(rubricId) }),
          scheduled_at: parsedDate.toISOString(),
          location_or_link: locationOrLink.trim(),
          notes: notes.trim(),
          defense_weight_percentage: Number(defenseWeight) || 40,
          panel_members: panelMembers.map((pm) => ({
            evaluator_id: Number(pm.evaluator_id),
            panel_role: pm.panel_role,
          })),
        })
        onSuccess(res.defense, 'edit')
      } else {
        const res = await createDefenseSession({
          project_id: projectIdNum,
          rubric_id: rubricId ? Number(rubricId) : undefined,
          scheduled_at: parsedDate.toISOString(),
          location_or_link: locationOrLink.trim(),
          notes: notes.trim(),
          defense_weight_percentage: Number(defenseWeight) || 40,
          panel_members: panelMembers.map((pm) => ({
            evaluator_id: Number(pm.evaluator_id),
            panel_role: pm.panel_role,
          })),
        })
        onSuccess(res.defense, 'create')
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to save defense schedule.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-defense-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-100 bg-white px-6 py-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-university-50 text-university-600 ring-1 ring-university-600/10">
              <CalendarIcon className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
                {isEditMode ? 'Update Defense Session' : 'Final Defense Scheduler'}
              </p>
              <h2
                id="schedule-defense-modal-title"
                className="text-lg font-bold text-charcoal"
              >
                {isEditMode
                  ? `Reschedule: ${existingDefense?.project.title}`
                  : initialProject
                    ? `Schedule Defense: ${initialProject.title}`
                    : 'Schedule Final Defense'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close defense scheduler"
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-charcoal disabled:opacity-50"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5 px-6 py-5">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
            >
              {error}
            </div>
          )}

          {loadingOptions ? (
            <div className="space-y-3 py-4">
              <div className="h-10 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ) : (
            <>
              {/* Project Selector / Context */}
              {isEditMode || initialProject ? (
                activeProject && (
                  <div className="rounded-xl border border-university-100 bg-university-50/45 px-4 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-university-700">
                      Target Project &amp; Team
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-charcoal">
                      {activeProject.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Team:{' '}
                      <span className="font-semibold text-charcoal">
                        {activeProject.team.name}
                      </span>{' '}
                      &middot; {formatDepartmentLabel(activeProject.department)}
                      {activeProject.project_type_display
                        ? ` · ${activeProject.project_type_display}`
                        : ''}
                    </p>
                  </div>
                )
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-charcoal">
                    Eligible Project (Final Submitted) *
                  </label>
                  <select
                    required
                    value={selectedProjectId}
                    onChange={(e) => handleProjectChange(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-500 focus:outline-none"
                  >
                    <option value="">Select a Final Submitted project...</option>
                    {eligibleProjects.map((proj) => (
                      <option key={proj.id} value={proj.id}>
                        {proj.title} — {proj.team.name} ({formatDepartmentLabel(proj.department)})
                      </option>
                    ))}
                  </select>
                  {eligibleProjects.length === 0 && (
                    <p className="mt-1.5 text-xs text-slate-500">
                      No Final Submitted projects are currently waiting for a defense schedule.
                    </p>
                  )}
                </div>
              )}

              {/* Core Timing, Location, Weight, Rubric */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-charcoal">
                    Defense Date &amp; Time *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-charcoal">
                    Room Number or Online Link *
                  </label>
                  <input
                    type="text"
                    required
                    value={locationOrLink}
                    onChange={(e) => setLocationOrLink(e.target.value)}
                    placeholder="e.g. Room 402 or https://meet.google.com/..."
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-charcoal">
                    Final Defense Rubric
                  </label>
                  <select
                    value={rubricId}
                    disabled={rubricLocked}
                    onChange={(e) => setRubricId(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-500 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100"
                  >
                    {rubrics.length === 0 ? (
                      <option value="">Auto-assign department default rubric</option>
                    ) : (
                      <>
                        <option value="">Auto-select default rubric</option>
                        {rubrics.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} ({formatDepartmentLabel(r.department)})
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                  {rubricLocked && (
                    <p className="mt-1 text-[11px] text-amber-700">
                      Locked because panelist evaluations have already been submitted.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-charcoal">
                    Defense Weight (%) in Final Grade
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={defenseWeight}
                    onChange={(e) => setDefenseWeight(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal tabular-nums focus:border-university-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Defense Panel Roster */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/75 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-charcoal">
                      Defense Evaluation Panel *
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Assign faculty members or defense panelists as Chair, Member, or External Examiner.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addPanelMember}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-university-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-university-700 transition hover:bg-university-50"
                  >
                    <PlusIcon className="h-3.5 w-3.5" />
                    Add Panelist
                  </button>
                </div>

                {panelMembers.length === 0 ? (
                  <p className="mt-3 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-4 text-center text-xs text-slate-500">
                    No panelists assigned yet. Click &ldquo;Add Panelist&rdquo; to assign evaluators.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {panelMembers.map((row) => (
                      <div
                        key={row.localKey}
                        className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5 sm:flex-nowrap"
                      >
                        <select
                          aria-label="Panelist evaluator"
                          value={row.evaluator_id}
                          onChange={(e) =>
                            updatePanelRow(row.localKey, {
                              evaluator_id: e.target.value,
                            })
                          }
                          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-charcoal"
                        >
                          {evaluators.map((ev) => (
                            <option key={ev.id} value={ev.id}>
                              {ev.full_name} — {ev.role_display}
                              {ev.department
                                ? ` (${formatDepartmentLabel(ev.department)})`
                                : ''}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="Panel role"
                          value={row.panel_role}
                          onChange={(e) =>
                            updatePanelRow(row.localKey, {
                              panel_role: e.target.value as PanelRole,
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-charcoal sm:w-44"
                        >
                          <option value="CHAIR">Panel Chair</option>
                          <option value="MEMBER">Panel Member</option>
                          <option value="EXTERNAL">External Examiner</option>
                        </select>

                        <button
                          type="button"
                          onClick={() => removePanelRow(row.localKey)}
                          aria-label="Remove panelist"
                          className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Logistics Notes */}
              <div>
                <label className="block text-xs font-semibold text-charcoal">
                  Session Logistics &amp; Preparation Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Instructions for slide deck length, prototype setup, demo order, etc."
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-500 focus:outline-none"
                />
              </div>
            </>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                loadingOptions ||
                (!isEditMode && !activeProject && !selectedProjectId)
              }
              className="cursor-pointer rounded-xl bg-university-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? 'Saving Schedule...'
                : isEditMode
                  ? 'Save Defense Changes'
                  : 'Schedule Defense & Notify'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
