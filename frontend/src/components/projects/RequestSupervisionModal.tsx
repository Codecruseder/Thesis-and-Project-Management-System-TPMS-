import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { ApiError } from '../../api/client'
import { createSupervisionRequest } from '../../api/projects'
import type { ProjectDetail, SupervisionRequest } from '../../types/project'
import { XIcon } from '../icons'
import { FacultyQuotaBadge } from './ProjectStatusBadge'

interface RequestSupervisionModalProps {
  project: ProjectDetail
  faculty: {
    id: number
    full_name: string
    department: string
    designation: string
    max_supervision_quota?: number
    available_slots?: number
  }
  opportunity?: {
    id: number
    title: string
  } | null
  onClose: () => void
  onSubmitted: (payload: {
    supervision_request: SupervisionRequest
    project: ProjectDetail
  }) => void
}

export function RequestSupervisionModal({
  project,
  faculty,
  opportunity = null,
  onClose,
  onSubmitted,
}: RequestSupervisionModalProps) {
  const [pitchMessage, setPitchMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    textareaRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, submitting])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!pitchMessage.trim()) {
      setError('Please enter a short pitch explaining how your project aligns with this advisor.')
      textareaRef.current?.focus()
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const result = await createSupervisionRequest({
        project_id: project.id,
        faculty_id: faculty.id,
        opportunity_id: opportunity?.id ?? null,
        pitch_message: pitchMessage.trim(),
      })
      onSubmitted(result)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to send supervision request.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="request-supervision-title"
      data-no-3d="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose()
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
              Formal Supervision Request
            </p>
            <h2
              id="request-supervision-title"
              className="text-lg font-bold text-charcoal"
            >
              Request {faculty.full_name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-charcoal"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6">
          <div className="rounded-xl border border-slate-200 bg-cool-grey/70 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-charcoal">{project.title}</span>
              <FacultyQuotaBadge
                availableSlots={faculty.available_slots}
                maxQuota={faculty.max_supervision_quota}
              />
            </div>
            <p className="mt-1 text-slate-600">
              Team: <strong>{project.team.name}</strong> ({project.project_type_display}) ·{' '}
              {project.team.members.length} members
            </p>
            {opportunity && (
              <p className="mt-1 text-university-700">
                Linked Topic: <strong>{opportunity.title}</strong>
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="supervision-pitch-input"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Supervision Pitch Message *
            </label>
            <textarea
              ref={textareaRef}
              id="supervision-pitch-input"
              rows={4}
              value={pitchMessage}
              onChange={(e) => {
                setPitchMessage(e.target.value)
                if (error) setError(null)
              }}
              placeholder={`Introduce your team (${project.team.name}), technical readiness, and why you want ${faculty.full_name} as your advisor...`}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:ring-2 focus:ring-university-600/15 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="cursor-pointer rounded-xl bg-university-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-university-700 disabled:opacity-60"
            >
              {submitting ? 'Sending Request...' : 'Send Request'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}
