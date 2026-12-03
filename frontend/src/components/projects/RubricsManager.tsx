import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import {
  createRubric,
  deleteRubric,
  fetchRubrics,
  updateRubric,
} from '../../api/projects'
import type {
  AcademicTerm,
  MilestoneTemplate,
  Rubric,
  RubricCriterionInput,
  RubricType,
  ScoringScope,
} from '../../types/project'
import { formatDepartmentLabel } from '../../utils/profile'
import {
  AwardIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from '../icons'

interface CriterionDraftRow {
  localKey: string
  id?: number
  title: string
  description: string
  weight_percentage: string
  max_score: string
  scoring_scope: ScoringScope
}

function makeDefaultDraftCriteria(): CriterionDraftRow[] {
  return [
    {
      localKey: `c-${Date.now()}-1`,
      title: 'Technical Quality & Rigor',
      description: '',
      weight_percentage: '60',
      max_score: '10',
      scoring_scope: 'TEAM',
    },
    {
      localKey: `c-${Date.now()}-2`,
      title: 'Individual Mastery & Contribution',
      description: '',
      weight_percentage: '40',
      max_score: '10',
      scoring_scope: 'INDIVIDUAL',
    },
  ]
}

interface RubricsManagerProps {
  authorizedDepartment?: string | null
  isAdminMode?: boolean
}

export function RubricsManager({
  authorizedDepartment = null,
  isAdminMode = false,
}: RubricsManagerProps) {
  const [rubrics, setRubrics] = useState<Rubric[]>([])
  const [departments, setDepartments] = useState<string[]>([])
  const [academicTerms, setAcademicTerms] = useState<AcademicTerm[]>([])
  const [activeTerm, setActiveTerm] = useState<AcademicTerm | null>(null)
  const [templates, setTemplates] = useState<MilestoneTemplate[]>([])

  const [selectedDepartment, setSelectedDepartment] = useState(
    authorizedDepartment ?? '',
  )
  const [selectedTermId, setSelectedTermId] = useState('')
  const [selectedType, setSelectedType] = useState<'' | RubricType>('')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  const [showForm, setShowForm] = useState(false)
  const [editingRubric, setEditingRubric] = useState<Rubric | null>(null)
  const [formName, setFormName] = useState('')
  const [formDept, setFormDept] = useState(authorizedDepartment ?? '')
  const [formTermId, setFormTermId] = useState('')
  const [formType, setFormType] = useState<RubricType>('MILESTONE')
  const [formTemplateId, setFormTemplateId] = useState('')
  const [formDescription, setFormDescription] = useState('')
  const [formActive, setFormActive] = useState(true)
  const [criteriaRows, setCriteriaRows] = useState<CriterionDraftRow[]>(() =>
    makeDefaultDraftCriteria(),
  )
  const [saving, setSaving] = useState(false)

  const [busyId, setBusyId] = useState<number | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchRubrics(
      {
        department: isAdminMode ? selectedDepartment : undefined,
        term_id: selectedTermId ? Number(selectedTermId) : undefined,
        rubric_type: selectedType || undefined,
        include_inactive: true,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return
        setRubrics(res.rubrics)
        setDepartments(res.departments)
        setAcademicTerms(res.academic_terms)
        setActiveTerm(res.active_term)
        setTemplates(res.milestone_templates)
        if (!selectedTermId && res.active_term) {
          setSelectedTermId(String(res.active_term.id))
        }
        if (isAdminMode && !formDept && res.departments.length > 0) {
          setFormDept(res.departments[0])
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof ApiError ? err.message : 'Unable to load rubrics.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [
    formDept,
    isAdminMode,
    reloadNonce,
    selectedDepartment,
    selectedTermId,
    selectedType,
  ])

  const totalWeight = useMemo(() => {
    return criteriaRows.reduce(
      (sum, row) => sum + (Number(row.weight_percentage) || 0),
      0,
    )
  }, [criteriaRows])

  const weightIsValid = Math.abs(totalWeight - 100) < 0.01

  const openCreate = () => {
    setError(null)
    setBanner(null)
    setEditingRubric(null)
    setFormName('')
    setFormDept(
      authorizedDepartment || selectedDepartment || departments[0] || 'CSE',
    )
    setFormTermId(selectedTermId || (activeTerm ? String(activeTerm.id) : ''))
    setFormType('MILESTONE')
    setFormTemplateId('')
    setFormDescription('')
    setFormActive(true)
    setCriteriaRows(makeDefaultDraftCriteria())
    setShowForm(true)
  }

  const openEdit = (r: Rubric) => {
    setError(null)
    setBanner(null)
    setEditingRubric(r)
    setFormName(r.name)
    setFormDept(r.department)
    setFormTermId(String(r.academic_term_id))
    setFormType(r.rubric_type)
    setFormTemplateId(
      r.milestone_template_id ? String(r.milestone_template_id) : '',
    )
    setFormDescription(r.description)
    setFormActive(r.is_active)
    setCriteriaRows(
      r.criteria.map((c, idx) => ({
        localKey: `existing-${c.id}-${idx}`,
        id: c.id,
        title: c.title,
        description: c.description,
        weight_percentage: String(Number(c.weight_percentage)),
        max_score: String(Number(c.max_score)),
        scoring_scope: c.scoring_scope,
      })),
    )
    setShowForm(true)
  }

  const addCriterionRow = () => {
    setCriteriaRows((prev) => [
      ...prev,
      {
        localKey: `new-${Date.now()}-${prev.length + 1}`,
        title: '',
        description: '',
        weight_percentage: '0',
        max_score: '10',
        scoring_scope: 'TEAM',
      },
    ])
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setBanner(null)

    if (!formName.trim()) {
      setError('Rubric name is required.')
      return
    }
    if (!weightIsValid) {
      setError('Criteria weights must sum to exactly 100.00%.')
      return
    }

    const mappedCriteria: RubricCriterionInput[] = criteriaRows.map(
      (row, idx) => ({
        id: row.id,
        title: row.title.trim(),
        description: row.description.trim(),
        weight_percentage: Number(row.weight_percentage) || 0,
        max_score: Number(row.max_score) || 10,
        scoring_scope: row.scoring_scope,
        order: idx + 1,
      }),
    )

    setSaving(true)
    try {
      const payload = {
        department: isAdminMode
          ? formDept.trim()
          : authorizedDepartment ?? formDept.trim(),
        academic_term_id: formTermId ? Number(formTermId) : undefined,
        name: formName.trim(),
        description: formDescription.trim(),
        rubric_type: formType,
        milestone_template_id:
          formType === 'MILESTONE' && formTemplateId
            ? Number(formTemplateId)
            : null,
        is_active: formActive,
        criteria: mappedCriteria,
      }

      if (editingRubric) {
        await updateRubric(editingRubric.id, payload)
        setBanner(`Updated rubric "${formName.trim()}".`)
      } else {
        await createRubric(payload)
        setBanner(`Created rubric "${formName.trim()}".`)
      }
      setShowForm(false)
      setEditingRubric(null)
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to save rubric.',
      )
    } finally {
      setSaving(false)
    }
  }

  const handleToggleActive = async (r: Rubric) => {
    setError(null)
    setBusyId(r.id)
    try {
      await updateRubric(r.id, { is_active: !r.is_active })
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to update rubric status.',
      )
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (r: Rubric) => {
    setError(null)
    setBusyId(r.id)
    try {
      await deleteRubric(r.id)
      setConfirmDeleteId(null)
      setBanner(`Deleted rubric "${r.name}".`)
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to delete rubric.',
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section
      data-card-tier="parent"
      className="rounded-2xl border border-slate-200/85 bg-white p-6 sm:p-7"
    >
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-university-50 text-university-600 ring-1 ring-university-600/10">
            <AwardIcon className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold text-charcoal sm:text-lg">
              Rubric Builder &amp; Grading Criteria
            </h3>
            <p className="text-xs text-slate-500">
              Define weighted TEAM and INDIVIDUAL grading criteria (summing strictly to 100%) for milestones and final defenses.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdminMode && departments.length > 0 && (
            <select
              aria-label="Filter rubrics by department"
              value={selectedDepartment}
              onChange={(e) => {
                setLoading(true)
                setSelectedDepartment(e.target.value)
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-charcoal focus:border-university-600 focus:outline-none"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {formatDepartmentLabel(d)}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Filter rubrics by type"
            value={selectedType}
            onChange={(e) => {
              setLoading(true)
              setSelectedType(e.target.value as '' | RubricType)
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-charcoal focus:border-university-600 focus:outline-none"
          >
            <option value="">All Rubric Types</option>
            <option value="MILESTONE">Milestone Rubrics</option>
            <option value="FINAL_DEFENSE">Final Defense Rubrics</option>
          </select>

          <button
            type="button"
            onClick={openCreate}
            disabled={!isAdminMode && !authorizedDepartment}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-university-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-university-700 disabled:opacity-50"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            New Rubric
          </button>
        </div>
      </div>

      {banner && (
        <div
          role="status"
          className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800"
        >
          {banner}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
        >
          {error}
        </div>
      )}

      {/* Rubric Create/Edit Form */}
      {showForm && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="mt-4 rounded-xl border border-university-200 bg-university-50/40 p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-university-100 pb-3">
            <h4 className="text-sm font-bold text-charcoal">
              {editingRubric ? `Edit Rubric: ${editingRubric.name}` : 'Create Weighted Rubric'}
            </h4>
            <span
              className={`rounded-full px-3 py-0.5 text-xs font-bold tabular-nums ${
                weightIsValid
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                  : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
              }`}
            >
              Total Weight: {totalWeight.toFixed(2)}% {weightIsValid ? '(Valid)' : '(Must equal 100%)'}
            </span>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-charcoal">
                Rubric Name *
              </label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. CSE Final Defense Rubric"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-charcoal">
                Department *
              </label>
              {isAdminMode ? (
                <input
                  type="text"
                  required
                  value={formDept}
                  onChange={(e) => setFormDept(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-600 focus:outline-none"
                />
              ) : (
                <input
                  type="text"
                  disabled
                  value={authorizedDepartment ?? ''}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-charcoal">
                Academic Term
              </label>
              <select
                value={formTermId}
                onChange={(e) => setFormTermId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-600 focus:outline-none"
              >
                {academicTerms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-charcoal">
                Rubric Type
              </label>
              <select
                value={formType}
                onChange={(e) => setFormType(e.target.value as RubricType)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-600 focus:outline-none"
              >
                <option value="MILESTONE">Milestone Grading</option>
                <option value="FINAL_DEFENSE">Final Defense</option>
              </select>
            </div>

            {formType === 'MILESTONE' && (
              <div>
                <label className="block text-xs font-semibold text-charcoal">
                  Default Milestone Template (optional)
                </label>
                <select
                  value={formTemplateId}
                  onChange={(e) => setFormTemplateId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-600 focus:outline-none"
                >
                  <option value="">Any Milestone</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.department})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-charcoal">
                Description
              </label>
              <input
                type="text"
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Instructions for faculty or panel evaluators..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Dynamic Criteria Rows */}
          <div className="mt-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Rubric Criteria ({criteriaRows.length})
              </p>
              <button
                type="button"
                onClick={addCriterionRow}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-university-200 bg-white px-2.5 py-1 text-xs font-semibold text-university-700 hover:bg-university-50"
              >
                <PlusIcon className="h-3.5 w-3.5" />
                Add Criterion
              </button>
            </div>

            {criteriaRows.map((row, idx) => (
              <div
                key={row.localKey}
                className="grid items-end gap-2.5 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    #{idx + 1} Criterion Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={row.title}
                    onChange={(e) =>
                      setCriteriaRows((prev) =>
                        prev.map((item) =>
                          item.localKey === row.localKey
                            ? { ...item, title: e.target.value }
                            : item,
                        ),
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-charcoal"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Scoring Scope
                  </label>
                  <select
                    value={row.scoring_scope}
                    onChange={(e) =>
                      setCriteriaRows((prev) =>
                        prev.map((item) =>
                          item.localKey === row.localKey
                            ? {
                                ...item,
                                scoring_scope: e.target.value as ScoringScope,
                              }
                            : item,
                        ),
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-charcoal"
                  >
                    <option value="TEAM">Team (shared)</option>
                    <option value="INDIVIDUAL">Individual (per student)</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Weight (%)
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    max={100}
                    step="0.5"
                    required
                    value={row.weight_percentage}
                    onChange={(e) =>
                      setCriteriaRows((prev) =>
                        prev.map((item) =>
                          item.localKey === row.localKey
                            ? { ...item, weight_percentage: e.target.value }
                            : item,
                        ),
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-charcoal"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Max Points
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="1"
                    required
                    value={row.max_score}
                    onChange={(e) =>
                      setCriteriaRows((prev) =>
                        prev.map((item) =>
                          item.localKey === row.localKey
                            ? { ...item, max_score: e.target.value }
                            : item,
                        ),
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-charcoal"
                  />
                </div>

                <div className="flex justify-end sm:col-span-1">
                  <button
                    type="button"
                    disabled={criteriaRows.length <= 1}
                    onClick={() =>
                      setCriteriaRows((prev) =>
                        prev.filter((item) => item.localKey !== row.localKey),
                      )
                    }
                    title="Remove criterion"
                    className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100 disabled:opacity-40"
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-charcoal">
              <input
                type="checkbox"
                checked={formActive}
                onChange={(e) => setFormActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-university-600"
              />
              Active for grading
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !weightIsValid}
                className="cursor-pointer rounded-lg bg-university-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving
                  ? 'Saving...'
                  : editingRubric
                    ? 'Save Rubric'
                    : 'Create Rubric'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Existing Rubrics List */}
      {loading ? (
        <div className="mt-4 space-y-3">
          {[1, 2].map((slot) => (
            <div
              key={slot}
              className="h-28 animate-pulse rounded-xl border border-slate-200 bg-slate-50"
            />
          ))}
        </div>
      ) : rubrics.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-cool-grey/60 p-6 text-center text-sm text-slate-500">
          No rubrics configured for this filter yet.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {rubrics.map((r) => (
            <article
              key={r.id}
              data-card-tier="leaf"
              className={`info-box-3d rounded-xl border p-4 sm:p-5 ${
                r.is_active
                  ? 'border-slate-200/85 bg-cool-grey/45'
                  : 'border-slate-200/60 bg-slate-50 opacity-75'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-bold text-charcoal sm:text-base">
                      {r.name}
                    </h4>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                        r.rubric_type === 'FINAL_DEFENSE'
                          ? 'bg-violet-50 text-violet-700 ring-1 ring-violet-200'
                          : 'bg-university-50 text-university-700 ring-1 ring-university-200'
                      }`}
                    >
                      {r.rubric_type_display}
                    </span>
                    <span className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
                      {formatDepartmentLabel(r.department)} &middot;{' '}
                      {r.academic_term_name}
                    </span>
                    {!r.is_active && (
                      <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                        Paused
                      </span>
                    )}
                  </div>
                  {r.description && (
                    <p className="text-xs text-slate-600">{r.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => openEdit(r)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-charcoal hover:bg-university-50 hover:text-university-700"
                  >
                    <PencilIcon className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void handleToggleActive(r)}
                    className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {r.is_active ? 'Pause' : 'Activate'}
                  </button>
                  {confirmDeleteId === r.id ? (
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void handleDelete(r)}
                      className="cursor-pointer rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                      Confirm Delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => setConfirmDeleteId(r.id)}
                      className="inline-flex cursor-pointer items-center rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {r.criteria.map((c) => (
                  <span
                    key={c.id}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-charcoal"
                  >
                    <strong>{c.order}.</strong> {c.title} &middot;{' '}
                    <span className="font-bold text-university-700 tabular-nums">
                      {Number(c.weight_percentage).toFixed(0)}%
                    </span>{' '}
                    ({c.scoring_scope})
                  </span>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
