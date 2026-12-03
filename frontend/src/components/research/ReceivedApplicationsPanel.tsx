import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../../api/client'
import {
  respondToApplication,
  type RespondToApplicationResult,
} from '../../api/research'
import { useAuth } from '../../context/useAuth'
import type { OpportunityApplication } from '../../types/auth'
import { buildWhatsAppUrl } from '../../utils/profile'
import { UserAvatar } from '../UserAvatar'
import { CheckCircleIcon, MessageSquareIcon } from '../icons'

interface ReceivedApplicationsPanelProps {
  applications: OpportunityApplication[]
  loading?: boolean
  onResponded: (
    updated: OpportunityApplication,
    result?: RespondToApplicationResult,
  ) => void
}

export function ReceivedApplicationsPanel({
  applications,
  loading = false,
  onResponded,
}: ReceivedApplicationsPanelProps) {
  const { user } = useAuth()
  const isFaculty = user?.role === 'FACULTY'
  const [notes, setNotes] = useState<Record<number, string>>({})
  const [respondingId, setRespondingId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleRespond = async (
    appId: number,
    action: 'ACCEPT' | 'REJECT',
    selfConfirm = false,
  ) => {
    setError(null)
    setRespondingId(appId)
    try {
      const result = await respondToApplication(
        appId,
        action,
        (notes[appId] ?? '').trim(),
        selfConfirm,
      )
      onResponded(result.application, result)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to update application status.',
      )
    } finally {
      setRespondingId(null)
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-bold text-charcoal">
            Received Student Applications
          </h3>
          <p className="text-xs text-slate-500">
            Review incoming thesis and project requests on your published topics
          </p>
        </div>
        <span className="rounded-full bg-university-50 px-2.5 py-1 text-xs font-semibold text-university-700 tabular-nums">
          {applications.length} Total
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-4 space-y-3">
          {[1, 2].map((row) => (
            <div
              key={row}
              className="h-24 animate-pulse rounded-xl bg-slate-100"
            />
          ))}
        </div>
      ) : applications.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-cool-grey/50 p-6 text-center text-sm text-slate-500">
          No applications received for your research opportunities yet.
        </p>
      ) : (
        <ul className="mt-4 space-y-4">
          {applications.map((app) => {
            const waHref = buildWhatsAppUrl(app.applicant.whatsapp_number)
            const statusClass =
              app.status === 'ACCEPTED'
                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                : app.status === 'REJECTED'
                  ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                  : app.status === 'WITHDRAWN'
                    ? 'bg-slate-100 text-slate-600'
                    : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'

            return (
              <li
                key={app.id}
                className="info-box-3d rounded-xl border border-slate-200/80 bg-cool-grey/50 p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <UserAvatar
                      src={app.applicant.profile_picture}
                      fullName={app.applicant.full_name}
                      email={app.applicant.email}
                      size="sm"
                      shape="circle"
                      tone="navy"
                    />
                    <div className="min-w-0">
                      <Link
                        to={`/students/${app.applicant.id}`}
                        className="text-sm font-bold text-university-700 hover:underline"
                      >
                        {app.applicant.full_name}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {app.applicant.student_id} · {app.applicant.department} · Batch{' '}
                        {app.applicant.batch_or_semester}
                        {app.team_name ? ` · Team: ${app.team_name}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-university-50 px-2.5 py-0.5 text-xs font-semibold text-university-700">
                      {app.application_type_display}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusClass}`}
                    >
                      {app.status_display}
                    </span>
                  </div>
                </div>

                <div className="mt-3">
                  <p className="text-xs font-semibold text-slate-500">
                    Topic:{' '}
                    <Link
                      to={`/opportunities/${app.opportunity_id}`}
                      className="text-charcoal hover:text-university-600 hover:underline"
                    >
                      {app.opportunity_title}
                    </Link>
                  </p>
                  <p className="mt-2 whitespace-pre-line rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700">
                    {app.cover_message}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <a
                      href={`mailto:${app.applicant.email}`}
                      className="font-medium text-university-600 hover:underline"
                    >
                      {app.applicant.email}
                    </a>
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                      >
                        <MessageSquareIcon className="h-3 w-3" />
                        WhatsApp
                      </a>
                    )}
                  </div>

                  {app.status === 'PENDING' ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={notes[app.id] ?? ''}
                        onChange={(e) =>
                          setNotes((prev) => ({
                            ...prev,
                            [app.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional response note..."
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-charcoal focus:border-university-600 focus:outline-none"
                      />
                      {isFaculty ? (
                        <>
                          <button
                            type="button"
                            disabled={respondingId === app.id}
                            onClick={() => void handleRespond(app.id, 'ACCEPT', true)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                          >
                            <CheckCircleIcon className="h-3.5 w-3.5" />
                            Approve &amp; Confirm Directly
                          </button>
                          <button
                            type="button"
                            disabled={respondingId === app.id}
                            onClick={() => void handleRespond(app.id, 'ACCEPT', false)}
                            className="cursor-pointer rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60"
                          >
                            Approve (Wait for Coordinator/Admin)
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={respondingId === app.id}
                          onClick={() => void handleRespond(app.id, 'ACCEPT', false)}
                          className="cursor-pointer rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                        >
                          Accept
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={respondingId === app.id}
                        onClick={() => void handleRespond(app.id, 'REJECT', false)}
                        className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                      >
                        Decline
                      </button>
                    </div>
                  ) : (
                    app.reviewer_note && (
                      <p className="text-xs italic text-slate-500">
                        Note: &ldquo;{app.reviewer_note}&rdquo;
                      </p>
                    )
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
