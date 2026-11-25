import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../../api/client'
import { fetchOpportunityDetail } from '../../api/research'
import { DashboardLayout } from '../../components/DashboardLayout'
import {
  ArrowLeftIcon,
  BuildingIcon,
  MailIcon,
  UsersIcon,
} from '../../components/icons'
import { FACULTY_NAV_ITEMS } from '../../constants/facultyNav'
import { STUDENT_NAV_ITEMS } from '../../constants/studentNav'
import { useAuth } from '../../context/useAuth'
import type { ResearchOpportunity } from '../../types/auth'

export function OpportunityDetailPage() {
  const { user } = useAuth()
  const { id } = useParams<{ id: string }>()
  const numericId = Number(id)
  const invalidId = !Number.isInteger(numericId) || numericId <= 0
  const isFaculty = user?.role === 'FACULTY'
  const navItems = isFaculty ? FACULTY_NAV_ITEMS : STUDENT_NAV_ITEMS
  const backPath = isFaculty ? '/faculty/opportunities' : '/opportunities'
  const backLabel = isFaculty
    ? 'Back to My Opportunities'
    : 'Back to Research Opportunities'

  const [opportunity, setOpportunity] = useState<ResearchOpportunity | null>(
    null,
  )
  const [loading, setLoading] = useState(!invalidId)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (invalidId) return
    const controller = new AbortController()
    fetchOpportunityDetail(numericId, controller.signal)
      .then((item) => {
        setOpportunity(item)
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        if (err instanceof ApiError && err.status === 404) {
          setError('Research opportunity not found or is currently closed.')
        } else {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load research opportunity.',
          )
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [invalidId, numericId])

  return (
    <DashboardLayout
      pageTitle={opportunity ? opportunity.title : 'Research Opportunity'}
      breadcrumb="Research Opportunities / Details"
      navItems={navItems}
    >
      <div className="space-y-6">
        <div>
          <Link
            to={backPath}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-charcoal shadow-2xs transition hover:bg-university-50 hover:text-university-600"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            {backLabel}
          </Link>
        </div>

        {!invalidId && loading && (
          <div className="animate-pulse rounded-2xl border border-slate-200 bg-white p-8 shadow-2xs">
            <div className="h-6 w-2/3 rounded bg-slate-200" />
            <div className="mt-4 space-y-2">
              <div className="h-3 w-full rounded bg-slate-100" />
              <div className="h-3 w-5/6 rounded bg-slate-100" />
            </div>
          </div>
        )}

        {(invalidId || (!loading && error)) && (
          <section className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-2xs">
            <h2 className="text-lg font-bold text-charcoal">
              {invalidId
                ? 'Invalid opportunity URL'
                : 'Opportunity unavailable'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              {invalidId
                ? 'The requested research opportunity ID is not valid.'
                : error}
            </p>
            <Link
              to="/opportunities"
              className="mt-5 inline-flex rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700"
            >
              Return to Research Opportunities
            </Link>
          </section>
        )}

        {!invalidId && !loading && !error && opportunity && (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Main Opportunity Content */}
            <div className="space-y-6 lg:col-span-8">
              <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
                <div className="bg-gradient-to-r from-navy-950 via-navy-900 to-university-600 px-6 py-7 text-white sm:px-8">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="rounded-md bg-white/15 px-2.5 py-1 text-xs font-semibold text-university-50">
                      {opportunity.research_area}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        opportunity.status === 'OPEN'
                          ? 'bg-emerald-400/20 text-emerald-100'
                          : 'bg-slate-200/20 text-white'
                      }`}
                    >
                      {opportunity.status_display}
                    </span>
                  </div>
                  <h2 className="mt-3 text-2xl font-bold text-white sm:text-3xl">
                    {opportunity.title}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 bg-cool-grey/70 px-6 py-3.5 text-xs text-slate-600 sm:px-8">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-charcoal">
                    <UsersIcon className="h-4 w-4 text-university-600" />
                    Maximum Team Capacity: {opportunity.max_teams}{' '}
                    {opportunity.max_teams === 1 ? 'team' : 'teams'}
                  </span>
                  <span>
                    Published{' '}
                    {new Date(opportunity.created_at).toLocaleDateString(
                      undefined,
                      { year: 'numeric', month: 'short', day: 'numeric' },
                    )}
                  </span>
                </div>

                <div className="space-y-6 p-6 sm:p-8">
                  <div>
                    <h3 className="text-base font-semibold text-charcoal">
                      Project Description
                    </h3>
                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                      {opportunity.description}
                    </p>
                  </div>

                  <div className="border-t border-slate-100 pt-5">
                    <h3 className="text-base font-semibold text-charcoal">
                      Required Skills
                    </h3>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {opportunity.required_skills.map((skill) => (
                        <span
                          key={skill}
                          className="rounded-lg bg-university-50 px-3 py-1.5 text-xs font-semibold text-university-600"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </section>

              <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
                <div>
                  <h3 className="text-sm font-semibold text-charcoal">
                    Topic Applications &amp; Supervision Matching
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Applying to research topics will be enabled in a future
                    phase once team formation is implemented.
                  </p>
                </div>
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-4 py-2 text-sm font-medium text-slate-500"
                >
                  Applications Upcoming
                </button>
              </section>
            </div>

            {/* Publishing Faculty Sidebar Card */}
            <aside className="space-y-6 lg:col-span-4">
              <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
                <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
                  Publishing Supervisor
                </p>
                <h3 className="mt-2 text-lg font-bold text-charcoal">
                  <Link
                    to={`/faculty/${opportunity.faculty.id}`}
                    className="text-university-600 hover:underline"
                  >
                    {opportunity.faculty.full_name}
                  </Link>
                </h3>
                <p className="text-sm font-medium text-slate-700">
                  {opportunity.faculty.designation || 'Faculty Member'}
                </p>

                <dl className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-sm">
                  <div className="flex items-center gap-2.5 text-slate-600">
                    <BuildingIcon className="h-4 w-4 shrink-0 text-university-600" />
                    <span>
                      {opportunity.faculty.department ||
                        'Department not specified'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 text-slate-600">
                    <MailIcon className="h-4 w-4 shrink-0 text-university-600" />
                    <a
                      href={`mailto:${opportunity.faculty.email}`}
                      className="truncate text-university-600 hover:underline"
                    >
                      {opportunity.faculty.email}
                    </a>
                  </div>
                </dl>

                <div className="mt-5">
                  <Link
                    to={`/faculty/${opportunity.faculty.id}`}
                    className="inline-flex w-full items-center justify-center rounded-lg bg-navy-950 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-navy-900"
                  >
                    View Faculty Profile
                  </Link>
                </div>
              </section>
            </aside>
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}
