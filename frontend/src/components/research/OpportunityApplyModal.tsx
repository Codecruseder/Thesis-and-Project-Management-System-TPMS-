import { useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import { applyToOpportunity } from '../../api/research'
import { useAuth } from '../../context/useAuth'
import type {
  ApplicationType,
  OpportunityApplication,
  ResearchOpportunity,
} from '../../types/auth'
import { extractSemesterNumber, isEligibleForThesis } from '../../utils/profile'
import { XIcon } from '../icons'

interface OpportunityApplyModalProps {
  opportunity: ResearchOpportunity
  onClose: () => void
  onApplied: (application: OpportunityApplication) => void
}

export function OpportunityApplyModal({
  opportunity,
  onClose,
  onApplied,
}: OpportunityApplyModalProps) {
  const { user } = useAuth()
  const batchOrSemester = user?.student_profile?.batch_or_semester ?? ''
  const parsedSemester = extractSemesterNumber(batchOrSemester)
  const thesisEligible = isEligibleForThesis(batchOrSemester)

  const [applicationType, setApplicationType] = useState<ApplicationType>(
    thesisEligible ? 'THESIS' : 'PROJECT',
  )
  const [coverMessage, setCoverMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const thesisBlocked = applicationType === 'THESIS' && !thesisEligible

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (thesisBlocked) {
      setError(
        'Only students from the 9th semester and above are eligible to apply for a Thesis.',
      )
      return
    }
    if (!coverMessage.trim()) {
      setError('Please write a brief statement of interest before submitting.')
      return
    }

    setSubmitting(true)
    try {
      const created = await applyToOpportunity(opportunity.id, {
        application_type: applicationType,
        cover_message: coverMessage.trim(),
      })
      onApplied(created)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError('Unable to submit your application. Please try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="apply-opportunity-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="min-w-0 pr-3">
            <h2
              id="apply-opportunity-title"
              className="truncate text-lg font-bold text-charcoal"
            >
              Apply for Research Opportunity
            </h2>
            <p className="truncate text-xs text-slate-500">{opportunity.title}</p>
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
            <p className="text-xs font-semibold text-slate-700">
              Application Track
            </p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setApplicationType('THESIS')}
                className={`cursor-pointer rounded-xl border p-3.5 text-left transition ${
                  applicationType === 'THESIS'
                    ? 'border-university-600 bg-university-50/70 ring-1 ring-university-600'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-charcoal">Thesis</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      thesisEligible
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {thesisEligible
                      ? `Eligible (${parsedSemester}th)`
                      : '9th Sem+ Only'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Requires semester 9th or above.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setApplicationType('PROJECT')}
                className={`cursor-pointer rounded-xl border p-3.5 text-left transition ${
                  applicationType === 'PROJECT'
                    ? 'border-university-600 bg-university-50/70 ring-1 ring-university-600'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-charcoal">
                    Project / Capstone
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    Open
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Available across active semesters.
                </p>
              </button>
            </div>
          </div>

          {thesisBlocked && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900">
              Only students from the <strong>9th semester and above</strong> can
              apply for a Thesis (your profile lists:{' '}
              <strong>{batchOrSemester || 'Unset'}</strong>). Switch to{' '}
              <strong>Project / Capstone</strong> or update your semester in Edit
              Profile.
            </div>
          )}

          <div>
            <label
              htmlFor="apply-cover-message"
              className="block text-xs font-semibold text-slate-700"
            >
              Proposal / Statement of Interest *
            </label>
            <textarea
              id="apply-cover-message"
              rows={4}
              required
              value={coverMessage}
              onChange={(e) => setCoverMessage(e.target.value)}
              placeholder="Briefly explain your relevant skills, background, and why you want to work on this topic..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
            />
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
              disabled={submitting || thesisBlocked}
              className="cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Application'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
