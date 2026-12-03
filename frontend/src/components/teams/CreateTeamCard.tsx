import { useState, type FormEvent } from 'react'
import type { DepartmentPolicySummary } from '../../types/team'
import { ShieldCheckIcon, UsersIcon } from '../icons'

interface CreateTeamCardProps {
  policy: DepartmentPolicySummary
  onCreate: (name: string) => Promise<void>
}

export function CreateTeamCard({ policy, onCreate }: CreateTeamCardProps) {
  const [name, setName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Please enter a name for your capstone or thesis team.')
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      await onCreate(trimmed)
      setName('')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to create team. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section
      data-card-tier="parent"
      className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white"
    >
      <div className="hero-banner-cobalt px-6 py-6 text-white sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-university-50 ring-1 ring-white/10">
              <UsersIcon className="h-3.5 w-3.5" />
              Team Formation
            </span>
            <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              Create a New Capstone Team
            </h2>
            <p className="max-w-xl text-sm text-white/85">
              Start a team in the {policy.department} department. You will be
              assigned as the initial Team Leader and can invite eligible peers.
            </p>
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-3 text-left ring-1 ring-white/15">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-university-50">
              {policy.department} Team Size
            </p>
            <p className="mt-0.5 text-lg font-bold text-white">
              {policy.min_team_size}–{policy.max_team_size}{' '}
              {policy.max_team_size === 1 ? 'member' : 'members'}
            </p>
          </div>
        </div>
      </div>

      <div className="p-6 sm:p-8">
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-slate-200 bg-cool-grey/70 p-4 text-xs text-slate-700">
          <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-university-600" />
          <div className="space-y-1">
            <p className="font-semibold text-charcoal">
              How Formation Works ({policy.department})
            </p>
            <p className="leading-relaxed">
              {policy.min_team_size === 1
                ? 'Your department permits solo teams; creating a team satisfies the minimum size immediately.'
                : `Your team begins in DRAFT status until at least ${policy.min_team_size} confirmed members join (maximum ${policy.max_team_size}).`}{' '}
              {policy.require_same_department
                ? `Only active ${policy.department} students without an existing team can be invited.`
                : ''}
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <div className="flex-1">
            <label
              htmlFor="create-team-name"
              className="block text-sm font-medium text-charcoal"
            >
              Team Name
            </label>
            <input
              id="create-team-name"
              type="text"
              maxLength={120}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Neural Triage Capstone Group"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-university-600 px-6 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <UsersIcon className="h-4 w-4" />
            {submitting ? 'Creating Team...' : 'Create Team'}
          </button>
        </form>
      </div>
    </section>
  )
}
