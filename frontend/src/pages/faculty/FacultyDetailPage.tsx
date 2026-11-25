import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { fetchFacultyDetail } from '../../api/auth'
import { ApiError } from '../../api/client'
import { DashboardLayout } from '../../components/DashboardLayout'
import {
  ArrowLeftIcon,
  BookOpenIcon,
  BuildingIcon,
  MailIcon,
  UsersIcon,
} from '../../components/icons'
import { FACULTY_NAV_ITEMS } from '../../constants/facultyNav'
import { STUDENT_NAV_ITEMS } from '../../constants/studentNav'
import { useAuth } from '../../context/useAuth'
import type { FacultyDirectoryMember } from '../../types/auth'

function getInitials(member: FacultyDirectoryMember): string {
  const first = member.first_name?.[0] ?? ''
  const last = member.last_name?.[0] ?? ''
  return `${first}${last}`.toUpperCase() || member.email?.[0]?.toUpperCase() || 'F'
}

export function FacultyDetailPage() {
  const { user } = useAuth()
  const { id } = useParams<{ id: string }>()
  const numericId = Number(id)
  const navItems = user?.role === 'FACULTY' ? FACULTY_NAV_ITEMS : STUDENT_NAV_ITEMS

  const [faculty, setFaculty] = useState<FacultyDirectoryMember | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return
    }
    const controller = new AbortController()
    fetchFacultyDetail(numericId, controller.signal)
      .then((member) => {
        setFaculty(member)
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return
        }
        if (err instanceof ApiError && err.status === 404) {
          setError('Faculty member not found or no longer active.')
        } else {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load faculty profile.',
          )
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [numericId])

  const invalidId = !Number.isInteger(numericId) || numericId <= 0

  return (
    <DashboardLayout
      pageTitle={faculty ? faculty.full_name : 'Faculty Profile'}
      breadcrumb="Faculty Directory / Profile"
      navItems={navItems}
    >
      <div className="space-y-6">
        <div>
          <Link
            to="/faculty"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-charcoal shadow-2xs transition hover:bg-university-50 hover:text-university-600"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            Back to Faculty Directory
          </Link>
        </div>

        {!invalidId && loading && (
          <div className="animate-pulse rounded-2xl border border-slate-200 bg-white p-8 shadow-2xs">
            <div className="flex items-center gap-4">
              <div className="h-16 w-16 rounded-full bg-slate-200" />
              <div className="space-y-2">
                <div className="h-5 w-48 rounded bg-slate-200" />
                <div className="h-4 w-32 rounded bg-slate-100" />
              </div>
            </div>
            <div className="mt-6 space-y-3">
              <div className="h-3 w-full rounded bg-slate-100" />
              <div className="h-3 w-5/6 rounded bg-slate-100" />
            </div>
          </div>
        )}

        {(invalidId || (!loading && error)) && (
          <section className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-2xs">
            <h2 className="text-lg font-bold text-charcoal">
              {invalidId ? 'Invalid faculty profile URL' : 'Profile unavailable'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              {invalidId
                ? 'The requested faculty identifier is not valid.'
                : error}
            </p>
            <Link
              to="/faculty"
              className="mt-5 inline-flex rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700"
            >
              Return to Faculty Directory
            </Link>
          </section>
        )}

        {!invalidId && !loading && !error && faculty && (
          <div className="space-y-6">
            {/* Hero Profile Card */}
            <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
              <div className="bg-gradient-to-r from-navy-950 via-navy-900 to-university-600 px-6 py-8 text-white sm:px-8">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-xl font-bold text-white ring-1 ring-white/25">
                    {getInitials(faculty)}
                  </span>
                  <div className="space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-wide text-university-50">
                      {faculty.designation || 'Faculty Member'}
                    </p>
                    <h2 className="text-2xl font-bold text-white sm:text-3xl">
                      {faculty.full_name}
                    </h2>
                    <p className="text-sm text-white/85">
                      {faculty.department || 'Department not specified'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid gap-4 border-b border-slate-100 bg-cool-grey/70 px-6 py-4 text-sm sm:grid-cols-3 sm:px-8">
                <div className="flex items-center gap-2.5 text-slate-700">
                  <MailIcon className="h-4 w-4 shrink-0 text-university-600" />
                  <a
                    href={`mailto:${faculty.email}`}
                    className="truncate font-medium text-university-600 hover:underline"
                  >
                    {faculty.email}
                  </a>
                </div>
                <div className="flex items-center gap-2.5 text-slate-700">
                  <BuildingIcon className="h-4 w-4 shrink-0 text-university-600" />
                  <span className="truncate">
                    {faculty.department || 'Department not specified'}
                  </span>
                </div>
                <div className="text-xs text-slate-500 sm:text-right sm:self-center">
                  Profile updated{' '}
                  {new Date(faculty.updated_at).toLocaleDateString(undefined, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })}
                </div>
              </div>

              <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-12">
                {/* Biography */}
                <div className="space-y-3 lg:col-span-7">
                  <h3 className="text-base font-semibold text-charcoal">
                    Academic Biography
                  </h3>
                  {faculty.biography ? (
                    <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                      {faculty.biography}
                    </p>
                  ) : (
                    <p className="rounded-lg border border-dashed border-slate-200 bg-cool-grey/60 p-4 text-sm text-slate-500">
                      This faculty member has not added a biography yet.
                    </p>
                  )}
                </div>

                {/* Research Interests */}
                <div className="space-y-3 lg:col-span-5">
                  <h3 className="text-base font-semibold text-charcoal">
                    Research Interests
                  </h3>
                  {faculty.research_interests.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {faculty.research_interests.map((interest) => (
                        <span
                          key={interest}
                          className="rounded-lg bg-university-50 px-3 py-1.5 text-xs font-semibold text-university-600"
                        >
                          {interest}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-lg border border-dashed border-slate-200 bg-cool-grey/60 p-4 text-sm text-slate-500">
                      No research interests listed yet.
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* Open Research Opportunities */}
            <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="text-base font-semibold text-charcoal">
                    Open Research Opportunities
                  </h3>
                  <p className="text-xs text-slate-500">
                    Active capstone and thesis topics published by{' '}
                    {faculty.full_name}
                  </p>
                </div>
                <span className="rounded-md bg-university-50 px-2.5 py-1 text-xs font-semibold text-university-600">
                  {faculty.open_opportunities?.length ?? 0} Open
                </span>
              </div>

              {faculty.open_opportunities &&
              faculty.open_opportunities.length > 0 ? (
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {faculty.open_opportunities.map((opp) => (
                    <article
                      key={opp.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-cool-grey/50 p-4 transition hover:border-university-600/40 hover:bg-white"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded bg-university-50 px-2 py-0.5 text-[11px] font-semibold text-university-600">
                            {opp.research_area}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                            <UsersIcon className="h-3.5 w-3.5 text-university-600" />
                            Max {opp.max_teams}{' '}
                            {opp.max_teams === 1 ? 'team' : 'teams'}
                          </span>
                        </div>
                        <h4 className="mt-2 text-sm font-bold text-charcoal">
                          {opp.title}
                        </h4>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {opp.required_skills.slice(0, 4).map((skill) => (
                            <span
                              key={skill}
                              className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="mt-4">
                        <Link
                          to={`/opportunities/${opp.id}`}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-university-600 hover:underline"
                        >
                          <BookOpenIcon className="h-3.5 w-3.5" />
                          View Opportunity Details
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-cool-grey/50 p-6 text-center">
                  <p className="text-sm font-medium text-charcoal">
                    No open research opportunities right now
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    This faculty member does not currently have any OPEN
                    research topics listed.
                  </p>
                </div>
              )}
            </section>

            {/* Supervision Request Upcoming Notice */}
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
              <div>
                <h3 className="text-sm font-semibold text-charcoal">
                  Request Academic Supervision
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Supervision requests will be unlocked in an upcoming phase
                  once student team formation is active.
                </p>
              </div>
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-4 py-2 text-sm font-medium text-slate-500"
              >
                Supervision Requests Upcoming
              </button>
            </section>
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}
