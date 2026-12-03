import { useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import { createProject } from '../../api/projects'
import type { ProjectDetail, ProjectType } from '../../types/project'
import type { TeamDetail } from '../../types/team'
import { extractSemesterNumber, MIN_THESIS_SEMESTER } from '../../utils/profile'
import { BookOpenIcon, PlusIcon, XIcon } from '../icons'

interface InitializeProjectCardProps {
  team: TeamDetail
  activeTermName?: string | null
  onCreated: (project: ProjectDetail) => void
}

export function InitializeProjectCard({
  team,
  activeTermName,
  onCreated,
}: InitializeProjectCardProps) {
  const [title, setTitle] = useState('')
  const [problemSummary, setProblemSummary] = useState('')
  const [keywordInput, setKeywordInput] = useState('')
  const [keywords, setKeywords] = useState<string[]>([])

  const ineligibleMembers = team.members.filter((m) => {
    const sem = extractSemesterNumber(m.student.batch_or_semester)
    return sem === null || sem < MIN_THESIS_SEMESTER
  })
  const thesisAllowed = ineligibleMembers.length === 0

  const [projectType, setProjectType] = useState<ProjectType>(
    thesisAllowed ? 'THESIS' : 'CAPSTONE',
  )
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const addKeyword = () => {
    const cleaned = keywordInput.trim().replace(/\s+/g, ' ')
    if (!cleaned) return
    if (
      keywords.some((item) => item.toLowerCase() === cleaned.toLowerCase()) ||
      keywords.length >= 12
    ) {
      setKeywordInput('')
      return
    }
    setKeywords((prev) => [...prev, cleaned.slice(0, 60)])
    setKeywordInput('')
  }

  const removeKeyword = (target: string) => {
    setKeywords((prev) => prev.filter((item) => item !== target))
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !problemSummary.trim()) {
      setError('Please enter both a project title and problem summary.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const result = await createProject({
        title: title.trim(),
        problem_summary: problemSummary.trim(),
        keywords,
        project_type: projectType,
      })
      onCreated(result.project)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to initialize your project. Please verify all inputs.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="rounded-2xl border border-university-200/80 bg-white p-6 shadow-2xs sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-university-50 text-university-600">
            <BookOpenIcon className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
              Team Formed · Ready for Next Phase
            </p>
            <h2 className="text-lg font-bold text-charcoal">
              Initialize Capstone / Thesis Project
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Define your team’s project scope for{' '}
              <strong>{activeTermName || 'the active term'}</strong> before
              requesting faculty supervision.
            </p>
          </div>
        </div>
        {activeTermName && (
          <span className="rounded-full bg-university-50 px-3 py-1 text-xs font-semibold text-university-700">
            {activeTermName}
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-5">
        <div>
          <label
            htmlFor="project-title-input"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Project / Thesis Title *
          </label>
          <input
            id="project-title-input"
            type="text"
            required
            maxLength={255}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Privacy-Preserving Federated Learning for Campus Energy Telemetry"
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:ring-2 focus:ring-university-600/15 focus:outline-none"
          />
        </div>

        <div>
          <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Project Track *
          </span>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                projectType === 'CAPSTONE'
                  ? 'border-university-600 bg-university-50/70'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <input
                type="radio"
                name="project_type"
                value="CAPSTONE"
                checked={projectType === 'CAPSTONE'}
                onChange={() => setProjectType('CAPSTONE')}
                className="mt-0.5 accent-university-600"
              />
              <div>
                <p className="text-sm font-bold text-charcoal">
                  Capstone Project
                </p>
                <p className="text-xs text-slate-500">
                  Open to formed teams across all semesters.
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 rounded-xl border p-3.5 transition ${
                !thesisAllowed
                  ? 'cursor-not-allowed border-rose-200 bg-rose-50/60 opacity-85'
                  : projectType === 'THESIS'
                    ? 'cursor-pointer border-university-600 bg-university-50/70'
                    : 'cursor-pointer border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <input
                type="radio"
                name="project_type"
                value="THESIS"
                disabled={!thesisAllowed}
                checked={projectType === 'THESIS'}
                onChange={() => setProjectType('THESIS')}
                className="mt-0.5 accent-university-600"
              />
              <div>
                <p className="text-sm font-bold text-charcoal">
                  Academic Thesis
                </p>
                <p className="text-xs text-slate-500">
                  Requires every team member to be in semester 9th or above.
                </p>
              </div>
            </label>
          </div>

          {!thesisAllowed && (
            <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
              <strong>Thesis locked:</strong> All team members must be in the{' '}
              {MIN_THESIS_SEMESTER}th semester or above. Currently ineligible:{' '}
              {ineligibleMembers
                .map(
                  (m) =>
                    `${m.student.full_name} (${m.student.batch_or_semester || 'Unset'})`,
                )
                .join(', ')}
              . Choose <strong>Capstone Project</strong> or wait until all
              members meet the 9th-semester requirement.
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="project-summary-input"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Problem Summary &amp; Research Objective *
          </label>
          <textarea
            id="project-summary-input"
            rows={4}
            required
            value={problemSummary}
            onChange={(e) => setProblemSummary(e.target.value)}
            placeholder="Describe the research gap, methodology, dataset or architecture scope, and deliverables..."
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:ring-2 focus:ring-university-600/15 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="project-keyword-input"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Keywords / Technologies (optional)
          </label>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <input
              id="project-keyword-input"
              type="text"
              value={keywordInput}
              onChange={(e) => setKeywordInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addKeyword()
                }
              }}
              placeholder="e.g., Federated Learning, PyTorch"
              className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-2 text-sm text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none"
            />
            <button
              type="button"
              onClick={addKeyword}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-300 bg-cool-grey px-3.5 py-2 text-xs font-semibold text-charcoal transition hover:bg-university-50 hover:text-university-700"
            >
              <PlusIcon className="h-3.5 w-3.5" />
              Add Tag
            </button>
          </div>
          {keywords.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {keywords.map((kw) => (
                <span
                  key={kw}
                  className="inline-flex items-center gap-1 rounded-md bg-university-50 px-2.5 py-1 text-xs font-semibold text-university-700"
                >
                  {kw}
                  <button
                    type="button"
                    aria-label={`Remove ${kw}`}
                    onClick={() => removeKeyword(kw)}
                    className="cursor-pointer rounded text-university-600 hover:text-rose-600"
                  >
                    <XIcon className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={submitting}
            className="cursor-pointer rounded-xl bg-university-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Initializing Project...' : 'Initialize Project'}
          </button>
        </div>
      </form>
    </section>
  )
}
