import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import {
  createMilestoneTemplate,
  deleteMilestoneTemplate,
  fetchMilestoneTemplates,
  updateMilestoneTemplate,
} from '../../api/projects'
import type {
  AcademicTerm,
  MilestoneStageKind,
  MilestoneTemplate,
} from '../../types/project'
import { formatDepartmentLabel } from '../../utils/profile'
import {
  CalendarIcon,
  ClipboardCheckIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from '../icons'
import { MilestoneStageBadge } from './ProjectStatusBadge'

function toDateTimeLocalValue(iso: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function toIsoOrNull(localValue: string): string | null {
  const trimmed = localValue.trim()
  if (!trimmed) return null
  const parsed = new Date(trimmed)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

function formatDueDate(iso: string | null): string {
  if (!iso) return 'No due date'
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

interface MilestoneTemplatesManagerProps {
  authorizedDepartment?: string | null
  isAdminMode?: boolean
}

export function MilestoneTemplatesManager({
  authorizedDepartment = null,
  isAdminMode = false,
}: MilestoneTemplatesManagerProps) {
  const [templates, setTemplates] = useState<MilestoneTemplate[]>([])
  const [departments, setDepartments] = useState<string[]>([])
  const [academicTerms, setAcademicTerms] = useState<AcademicTerm[]>([])
  const [activeTerm, setActiveTerm] = useState<AcademicTerm | null>(null)

  const [selectedDepartment, setSelectedDepartment] = useState<string>(
    authorizedDepartment ?? '',
  )
  const [selectedTermId, setSelectedTermId] = useState<string>('')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  const [showForm, setShowForm] = useState(false)
  const [editingTemplate, setEditingTemplate] =
    useState<MilestoneTemplate | null>(null)
  const [formDept, setFormDept] = useState(authorizedDepartment ?? '')
  const [formTermId, setFormTermId] = useState('')
  const [formTitle, setFormTitle] = useState('')
  const [formDescription, setFormDescription] = useState('')
  const [formStageKind, setFormStageKind] =
    useState<MilestoneStageKind>('INTERIM')
  const [formOrder, setFormOrder] = useState('1')
  const [formWeight, setFormWeight] = useState('0')
  const [formDueDate, setFormDueDate] = useState('')
  const [formActive, setFormActive] = useState(true)
  const [saving, setSaving] = useState(false)

  const [busyId, setBusyId] = useState<number | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchMilestoneTemplates(
      {
        department: isAdminMode ? selectedDepartment : undefined,
        term_id: selectedTermId ? Number(selectedTermId) : undefined,
        include_inactive: true,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return
        setTemplates(res.templates)
        setDepartments(res.departments)
        setAcademicTerms(res.academic_terms)
        setActiveTerm(res.active_term)
        if (!selectedTermId && res.active_term) {
          setSelectedTermId(String(res.active_term.id))
        }
        if (isAdminMode && !selectedDepartment && res.departments.length > 0) {
          setFormDept((prev) => prev || res.departments[0])
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load milestone templates.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [isAdminMode, reloadNonce, selectedDepartment, selectedTermId])

  const activeWeightSum = useMemo(
    () =>
      templates
        .filter((t) => t.is_active)
        .reduce((sum, t) => sum + (Number(t.weight_percentage) || 0), 0),
    [templates],
  )

  const openCreateForm = () => {
    setError(null)
    setBanner(null)
    setEditingTemplate(null)
    setFormDept(
      authorizedDepartment ||
        selectedDepartment ||
        departments[0] ||
        'CSE',
    )
    setFormTermId(
      selectedTermId || (activeTerm ? String(activeTerm.id) : ''),
    )
    const maxOrder = templates.reduce((m, t) => Math.max(m, t.order), 0)
    setFormTitle('')
    setFormDescription('')
    setFormStageKind('INTERIM')
    setFormOrder(String(maxOrder + 1))
    setFormWeight('20')
    setFormDueDate('')
    setFormActive(true)
    setShowForm(true)
  }

  const openEditForm = (tpl: MilestoneTemplate) => {
    setError(null)
    setBanner(null)
    setEditingTemplate(tpl)
    setFormDept(tpl.department)
    setFormTermId(String(tpl.academic_term_id))
    setFormTitle(tpl.title)
    setFormDescription(tpl.description)
    setFormStageKind(tpl.stage_kind)
    setFormOrder(String(tpl.order))
    setFormWeight(String(Number(tpl.weight_percentage)))
    setFormDueDate(toDateTimeLocalValue(tpl.due_date))
    setFormActive(tpl.is_active)
    setShowForm(true)
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setBanner(null)

    const trimmedTitle = formTitle.trim()
    if (!trimmedTitle) {
      setError('Milestone title is required.')
      return
    }

    setSaving(true)
    try {
      const payload = {
        department: isAdminMode ? formDept.trim() : authorizedDepartment ?? formDept.trim(),
        academic_term_id: formTermId ? Number(formTermId) : undefined,
        title: trimmedTitle,
        description: formDescription.trim(),
        order: Math.max(1, Number(formOrder) || 1),
        stage_kind: formStageKind,
        weight_percentage: Number(formWeight) || 0,
        due_date: toIsoOrNull(formDueDate),
        is_active: formActive,
      }

      if (editingTemplate) {
        await updateMilestoneTemplate(editingTemplate.id, payload)
        setBanner(`Updated template "${trimmedTitle}".`)
      } else {
        await createMilestoneTemplate(payload)
        setBanner(`Created milestone template "${trimmedTitle}".`)
      }
      setShowForm(false)
      setEditingTemplate(null)
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to save milestone template.',
      )
    } finally {
      setSaving(false)
    }
  }

  const handleMove = async (
    tpl: MilestoneTemplate,
    direction: 'up' | 'down',
  ) => {
    const idx = templates.findIndex((item) => item.id === tpl.id)
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1
    if (idx === -1 || swapIdx < 0 || swapIdx >= templates.length) return
    const sibling = templates[swapIdx]

    setError(null)
    setBusyId(tpl.id)
    try {
      const targetOrder =
        sibling.order !== tpl.order
          ? sibling.order
          : direction === 'up'
            ? Math.max(1, tpl.order - 1)
            : tpl.order + 1
      const siblingOrder =
        sibling.order !== tpl.order ? tpl.order : tpl.order + (direction === 'up' ? 1 : -1)

      await Promise.all([
        updateMilestoneTemplate(tpl.id, { order: Math.max(1, targetOrder) }),
        updateMilestoneTemplate(sibling.id, { order: Math.max(1, siblingOrder) }),
      ])
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to reorder milestone templates.',
      )
    } finally {
      setBusyId(null)
    }
  }

  const handleToggleActive = async (tpl: MilestoneTemplate) => {
    setError(null)
    setBusyId(tpl.id)
    try {
      await updateMilestoneTemplate(tpl.id, { is_active: !tpl.is_active })
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to update template status.',
      )
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (tpl: MilestoneTemplate) => {
    setError(null)
    setBusyId(tpl.id)
    try {
      await deleteMilestoneTemplate(tpl.id)
      setConfirmDeleteId(null)
      setBanner(`Deleted milestone template "${tpl.title}".`)
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to delete milestone template.',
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
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-university-50 text-university-600 ring-1 ring-university-600/10">
            <ClipboardCheckIcon className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold text-charcoal sm:text-lg">
              Department Milestone Templates
            </h3>
            <p className="text-xs text-slate-500">
              {isAdminMode
                ? 'Configure deliverable stages, due dates, and rubric weights across departments.'
                : authorizedDepartment
                  ? `Configure deliverable stages, deadlines, and weights seeded into new ${formatDepartmentLabel(authorizedDepartment)} projects.`
                  : 'Assign a coordinator department to manage milestone templates.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdminMode && departments.length > 0 && (
            <select
              aria-label="Filter templates by department"
              value={selectedDepartment}
              onChange={(e) => {
                setLoading(true)
                setSelectedDepartment(e.target.value)
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-charcoal focus:border-university-600 focus:outline-none"
            >
              <option value="">All Departments</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {formatDepartmentLabel(dept)}
                </option>
              ))}
            </select>
          )}

          {academicTerms.length > 0 && (
            <select
              aria-label="Filter templates by academic term"
              value={selectedTermId}
              onChange={(e) => {
                setLoading(true)
                setSelectedTermId(e.target.value)
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-charcoal focus:border-university-600 focus:outline-none"
            >
              <option value="">All Terms</option>
              {academicTerms.map((term) => (
                <option key={term.id} value={term.id}>
                  {term.name}
                  {term.is_active ? ' (Active)' : ''}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={openCreateForm}
            disabled={!isAdminMode && !authorizedDepartment}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-university-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            Add Milestone Template
          </button>
        </div>
      </div>

      {/* Weight / Scope Pill Row */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-500">
          Active templates are auto-copied into newly confirmed team projects.
        </span>
        <span
          className={`rounded-full px-3 py-1 font-semibold tabular-nums ${
            Math.abs(activeWeightSum - 100) < 0.01
              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
              : 'bg-slate-100 text-slate-700'
          }`}
        >
          Active Weight Sum: {activeWeightSum.toFixed(0)}%
        </span>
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

      {/* Create / Edit Template Form */}
      {showForm && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="mt-4 rounded-xl border border-university-200 bg-university-50/45 p-5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-university-100 pb-3">
            <h4 className="text-sm font-bold text-charcoal">
              {editingTemplate
                ? `Edit Milestone: ${editingTemplate.title}`
                : 'New Department Milestone Template'}
            </h4>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-charcoal"
            >
              Close
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-charcoal">
                Title *
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g. Proposal & Methodology"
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
                  list="tpms-template-departments"
                  value={formDept}
                  onChange={(e) => setFormDept(e.target.value)}
                  placeholder="e.g. CSE"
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
              {isAdminMode && (
                <datalist id="tpms-template-departments">
                  {departments.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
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
                {academicTerms.map((term) => (
                  <option key={term.id} value={term.id}>
                    {term.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-charcoal">
                Stage Kind
              </label>
              <select
                value={formStageKind}
                onChange={(e) =>
                  setFormStageKind(e.target.value as MilestoneStageKind)
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-600 focus:outline-none"
              >
                <option value="PROPOSAL">Proposal</option>
                <option value="INTERIM">Interim</option>
                <option value="FINAL">Final</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-charcoal">
                Sequence Order
              </label>
              <input
                type="number"
                min={1}
                value={formOrder}
                onChange={(e) => setFormOrder(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-charcoal">
                Rubric Weight (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={formWeight}
                onChange={(e) => setFormWeight(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-charcoal">
                Due Date (optional)
              </label>
              <input
                type="datetime-local"
                value={formDueDate}
                onChange={(e) => setFormDueDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-semibold text-charcoal">
                Instructions / Description
              </label>
              <input
                type="text"
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Brief deliverable expectations for student teams..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal focus:border-university-600 focus:outline-none"
              />
            </div>

            <div className="flex items-end pb-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-charcoal">
                <input
                  type="checkbox"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-university-600"
                />
                Active for new projects
              </label>
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer rounded-lg bg-university-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-university-700 disabled:opacity-60"
            >
              {saving
                ? 'Saving...'
                : editingTemplate
                  ? 'Save Changes'
                  : 'Create Template'}
            </button>
          </div>
        </form>
      )}

      {/* Templates List */}
      {loading ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((slot) => (
            <div
              key={slot}
              className="h-20 animate-pulse rounded-xl border border-slate-200 bg-slate-50"
            />
          ))}
        </div>
      ) : templates.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-cool-grey/60 p-6 text-center text-sm text-slate-500">
          No milestone templates found for the selected filter. Click{' '}
          <strong>Add Milestone Template</strong> to define stages for this term.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {templates.map((tpl, idx) => (
            <article
              key={tpl.id}
              data-card-tier="leaf"
              className={`info-box-3d flex flex-col justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center ${
                tpl.is_active
                  ? 'border-slate-200/85 bg-cool-grey/45'
                  : 'border-slate-200/60 bg-slate-50 opacity-75'
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-university-600 text-[11px] font-bold text-white tabular-nums">
                    {tpl.order}
                  </span>
                  <h4 className="text-sm font-bold text-charcoal">
                    {tpl.title}
                  </h4>
                  <MilestoneStageBadge
                    stageKind={tpl.stage_kind}
                    label={tpl.stage_kind_display}
                  />
                  {isAdminMode && (
                    <span className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200">
                      {formatDepartmentLabel(tpl.department)}
                    </span>
                  )}
                  <span className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-university-700 ring-1 ring-slate-200 tabular-nums">
                    {Number(tpl.weight_percentage).toFixed(0)}% weight
                  </span>
                  {!tpl.is_active && (
                    <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                      Paused
                    </span>
                  )}
                </div>

                {tpl.description && (
                  <p className="text-xs leading-relaxed text-slate-600">
                    {tpl.description}
                  </p>
                )}

                <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                  <CalendarIcon className="h-3 w-3 text-slate-400" />
                  <span>{tpl.academic_term_name}</span>
                  <span>&middot;</span>
                  <span>Due: {formatDueDate(tpl.due_date)}</span>
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={idx === 0 || busyId === tpl.id}
                  onClick={() => void handleMove(tpl, 'up')}
                  title="Move up"
                  className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  &uarr;
                </button>
                <button
                  type="button"
                  disabled={idx === templates.length - 1 || busyId === tpl.id}
                  onClick={() => void handleMove(tpl, 'down')}
                  title="Move down"
                  className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  &darr;
                </button>
                <button
                  type="button"
                  disabled={busyId === tpl.id}
                  onClick={() => openEditForm(tpl)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-charcoal transition hover:bg-university-50 hover:text-university-700"
                >
                  <PencilIcon className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  disabled={busyId === tpl.id}
                  onClick={() => void handleToggleActive(tpl)}
                  className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  {tpl.is_active ? 'Pause' : 'Activate'}
                </button>
                {confirmDeleteId === tpl.id ? (
                  <button
                    type="button"
                    disabled={busyId === tpl.id}
                    onClick={() => void handleDelete(tpl)}
                    className="cursor-pointer rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700"
                  >
                    Confirm Delete
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === tpl.id}
                    onClick={() => setConfirmDeleteId(tpl.id)}
                    title="Delete template"
                    className="inline-flex cursor-pointer items-center rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
