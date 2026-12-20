import { useState, type FormEvent } from 'react'
import { updateProject, withdrawProject } from '../../api/projects'
import type { ProjectDetail, ProjectType } from '../../types/project'
import { AlertTriangleIcon, PencilIcon, TrashIcon, XIcon } from '../icons'

interface EditProposalModalProps {
  project: ProjectDetail
  onClose: () => void
  onSaved: (updated: ProjectDetail) => void
}

export function EditProposalModal({
  project,
  onClose,
  onSaved,
}: EditProposalModalProps) {
  const [title, setTitle] = useState(project.title)
  const [problemSummary, setProblemSummary] = useState(project.problem_summary)
  const [keywordsInput, setKeywordsInput] = useState(
    (project.keywords ?? []).join(', '),
  )
  const [projectType, setProjectType] = useState<ProjectType>(
    project.project_type,
  )
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const cleanedTitle = title.trim()
    const cleanedSummary = problemSummary.trim()
    if (!cleanedTitle) {
      setError('Project title is required.')
      return
    }
    if (!cleanedSummary) {
      setError('Problem summary is required.')
      return
    }

    const parsedKeywords = keywordsInput
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)

    setSubmitting(true)
    setError(null)
    try {
      const res = await updateProject(project.id, {
        title: cleanedTitle,
        problem_summary: cleanedSummary,
        keywords: parsedKeywords,
        project_type: projectType,
      })
      onSaved(res.project)
      onClose()
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update project proposal.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-proposal-heading"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-university-50 text-university-600">
              <PencilIcon className="h-4 w-4" />
            </span>
            <div>
              <h3
                id="edit-proposal-heading"
                className="text-base font-bold text-charcoal"
              >
                Edit Project Proposal
              </h3>
              <p className="text-xs text-slate-500">
                Update topic metadata before supervisor assignment.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-charcoal"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-charcoal">
              Project Type
            </label>
            <div className="mt-1.5 grid grid-cols-2 gap-2.5">
              {(['CAPSTONE', 'THESIS'] as ProjectType[]).map((kind) => {
                const selected = projectType === kind
                return (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setProjectType(kind)}
                    className={`cursor-pointer rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                      selected
                        ? 'border-university-600 bg-university-50 text-university-700 ring-1 ring-university-600'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {kind === 'THESIS'
                      ? 'Thesis (9th+ Sem Team)'
                      : 'Capstone Project'}
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="proposal-edit-title"
              className="block text-xs font-semibold text-charcoal"
            >
              Project Title
            </label>
            <input
              id="proposal-edit-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={255}
              required
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-charcoal focus:border-university-600 focus:ring-2 focus:ring-university-500/20 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="proposal-edit-summary"
              className="block text-xs font-semibold text-charcoal"
            >
              Problem Summary
            </label>
            <textarea
              id="proposal-edit-summary"
              rows={4}
              value={problemSummary}
              onChange={(e) => setProblemSummary(e.target.value)}
              required
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-charcoal focus:border-university-600 focus:ring-2 focus:ring-university-500/20 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="proposal-edit-keywords"
              className="block text-xs font-semibold text-charcoal"
            >
              Keywords (comma-separated, up to 12)
            </label>
            <input
              id="proposal-edit-keywords"
              type="text"
              value={keywordsInput}
              onChange={(e) => setKeywordsInput(e.target.value)}
              placeholder="e.g., Computer Vision, Healthcare, React"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-charcoal focus:border-university-600 focus:ring-2 focus:ring-university-500/20 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-charcoal transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="cursor-pointer rounded-xl bg-university-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-university-700 disabled:opacity-60"
            >
              {submitting ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

interface WithdrawProposalModalProps {
  project: ProjectDetail
  onClose: () => void
  onWithdrawn: () => void
}

export function WithdrawProposalModal({
  project,
  onClose,
  onWithdrawn,
}: WithdrawProposalModalProps) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const openRequestsCount = project.supervision_requests.filter(
    (req) =>
      req.status === 'PENDING_FACULTY' || req.status === 'FACULTY_ACCEPTED',
  ).length

  const handleConfirmWithdraw = async () => {
    setSubmitting(true)
    setError(null)
    try {
      await withdrawProject(project.id)
      onWithdrawn()
      onClose()
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to withdraw project proposal.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="withdraw-proposal-heading"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <AlertTriangleIcon className="h-4 w-4" />
            </span>
            <div>
              <h3
                id="withdraw-proposal-heading"
                className="text-base font-bold text-charcoal"
              >
                Withdraw Project Proposal?
              </h3>
              <p className="text-xs text-slate-500">
                {project.title} &middot; {project.project_type_display}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-charcoal"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-slate-600">
          Withdrawing this proposal marks the topic as withdrawn so your team can
          propose a fresh topic or adjust team membership.
          {openRequestsCount > 0 && (
            <>
              {' '}
              It will also automatically withdraw{' '}
              <strong className="text-charcoal">
                {openRequestsCount} open supervision{' '}
                {openRequestsCount === 1 ? 'request' : 'requests'}
              </strong>{' '}
              and release any reserved faculty slots.
            </>
          )}
        </p>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
          >
            {error}
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-charcoal transition hover:bg-slate-50"
          >
            Keep Proposal
          </button>
          <button
            type="button"
            onClick={handleConfirmWithdraw}
            disabled={submitting}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
          >
            <TrashIcon className="h-3.5 w-3.5" />
            {submitting ? 'Withdrawing...' : 'Withdraw Proposal'}
          </button>
        </div>
      </div>
    </div>
  )
}
