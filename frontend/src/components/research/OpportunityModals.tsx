import { useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import { createOpportunity, updateOpportunity } from '../../api/research'
import { XIcon } from '../icons'
import type { ResearchOpportunity } from '../../types/auth'

interface OpportunityFormModalProps {
  mode: 'create' | 'edit'
  initialOpportunity?: ResearchOpportunity
  onClose: () => void
  onSaved: (opportunity: ResearchOpportunity) => void
}

export function OpportunityFormModal({
  mode,
  initialOpportunity,
  onClose,
  onSaved,
}: OpportunityFormModalProps) {
  const [title, setTitle] = useState(initialOpportunity?.title ?? '')
  const [researchArea, setResearchArea] = useState(
    initialOpportunity?.research_area ?? '',
  )
  const [maxTeams, setMaxTeams] = useState(
    String(initialOpportunity?.max_teams ?? 1),
  )
  const [skillsText, setSkillsText] = useState(
    (initialOpportunity?.required_skills ?? []).join(', '),
  )
  const [description, setDescription] = useState(
    initialOpportunity?.description ?? '',
  )

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors({})

    const parsedTeams = Number(maxTeams)
    if (!Number.isInteger(parsedTeams) || parsedTeams < 1) {
      setFieldErrors({
        max_teams: ['Maximum teams must be a positive whole number (at least 1).'],
      })
      setError('Please fix the highlighted fields.')
      return
    }

    const required_skills = skillsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)

    if (required_skills.length === 0) {
      setFieldErrors({
        required_skills: ['Enter at least one required skill (comma-separated).'],
      })
      setError('Please fix the highlighted fields.')
      return
    }

    const payload = {
      title: title.trim(),
      research_area: researchArea.trim(),
      description: description.trim(),
      required_skills,
      max_teams: parsedTeams,
    }

    setSubmitting(true)
    try {
      const saved =
        mode === 'create'
          ? await createOpportunity(payload)
          : await updateOpportunity(initialOpportunity!.id, payload)
      onSaved(saved)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
        setFieldErrors(err.fieldErrors)
      } else {
        setError('Unable to save research opportunity.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const renderFieldError = (key: string) =>
    fieldErrors[key]?.map((msg) => (
      <p key={msg} className="mt-1 text-xs text-rose-600">
        {msg}
      </p>
    ))

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="opportunity-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2
              id="opportunity-modal-title"
              className="text-lg font-bold text-charcoal"
            >
              {mode === 'create'
                ? 'Create Research Opportunity'
                : 'Edit Research Opportunity'}
            </h2>
            <p className="text-xs text-slate-500">
              Students can discover OPEN topics across the university.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="opp-title"
              className="block text-xs font-semibold text-slate-700"
            >
              Opportunity Title
            </label>
            <input
              id="opp-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Fault-Tolerant Distributed Consensus for Edge Clusters"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
            />
            {renderFieldError('title')}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="opp-area"
                className="block text-xs font-semibold text-slate-700"
              >
                Research Area
              </label>
              <input
                id="opp-area"
                type="text"
                required
                value={researchArea}
                onChange={(e) => setResearchArea(e.target.value)}
                placeholder="e.g. Distributed Systems"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
              {renderFieldError('research_area')}
            </div>

            <div>
              <label
                htmlFor="opp-max-teams"
                className="block text-xs font-semibold text-slate-700"
              >
                Max Teams
              </label>
              <input
                id="opp-max-teams"
                type="number"
                min={1}
                step={1}
                required
                value={maxTeams}
                onChange={(e) => setMaxTeams(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              />
              {renderFieldError('max_teams')}
            </div>
          </div>

          <div>
            <label
              htmlFor="opp-skills"
              className="block text-xs font-semibold text-slate-700"
            >
              Required Skills (comma-separated)
            </label>
            <input
              id="opp-skills"
              type="text"
              required
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              placeholder="Python, PyTorch, Docker"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
            />
            {renderFieldError('required_skills')}
          </div>

          <div>
            <label
              htmlFor="opp-description"
              className="block text-xs font-semibold text-slate-700"
            >
              Description
            </label>
            <textarea
              id="opp-description"
              rows={4}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the project goals, expected deliverables, and background..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
            />
            {renderFieldError('description')}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? mode === 'create'
                  ? 'Publishing...'
                  : 'Saving...'
                : mode === 'create'
                  ? 'Publish Opportunity'
                  : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
