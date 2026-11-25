import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchRoleDashboard } from '../../api/auth'
import { DashboardLayout } from '../../components/DashboardLayout'
import { BookOpenIcon } from '../../components/icons'
import { FACULTY_NAV_ITEMS } from '../../constants/facultyNav'
import { useAuth } from '../../context/useAuth'
import type { RoleDashboardResponse } from '../../types/auth'

export function FacultyDashboard() {
  const { user } = useAuth()
  const profile = user?.faculty_profile

  const [dashboardData, setDashboardData] =
    useState<RoleDashboardResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    fetchRoleDashboard('FACULTY')
      .then((data) => {
        if (active) setDashboardData(data)
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to verify faculty dashboard permissions.',
        )
      })
    return () => {
      active = false
    }
  }, [])

  return (
    <DashboardLayout
      pageTitle="Faculty Dashboard"
      breadcrumb="Faculty Portal"
      navItems={FACULTY_NAV_ITEMS}
    >
      <div className="space-y-6">
        <section className="rounded-2xl bg-gradient-to-r from-navy-950 via-navy-900 to-university-600 p-6 text-white shadow-sm sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2">
              <span className="inline-flex rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-university-50">
                Faculty Workspace
              </span>
              <h2 className="text-2xl font-bold text-white sm:text-3xl">
                Welcome back, {user?.first_name} {user?.last_name}
              </h2>
              <p className="max-w-2xl text-sm text-white/85">
                Maintain your academic profile and publish open research
                opportunities for student capstone and thesis teams.
              </p>
            </div>
            <Link
              to="/faculty/opportunities"
              className="rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-navy-950 shadow-xs transition hover:bg-university-50"
            >
              Manage My Opportunities
            </Link>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <h3 className="text-base font-semibold text-charcoal">
                Faculty Profile Summary
              </h3>
              <Link
                to="/profile"
                className="text-sm font-medium text-university-600 hover:underline"
              >
                Edit academic &amp; research info
              </Link>
            </div>

            <dl className="mt-4 grid gap-4 rounded-lg bg-cool-grey p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  Department
                </dt>
                <dd className="mt-0.5 font-semibold text-charcoal">
                  {profile?.department || 'Not set yet'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  Designation
                </dt>
                <dd className="mt-0.5 font-semibold text-charcoal">
                  {profile?.designation || 'Not set yet'}
                </dd>
              </div>
            </dl>

            <div className="mt-4">
              <p className="text-xs font-medium text-slate-500">Biography</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-700">
                {profile?.biography || 'No biography added yet.'}
              </p>
            </div>

            <div className="mt-4">
              <p className="text-xs font-medium text-slate-500">
                Research Interests
              </p>
              {profile?.research_interests?.length ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {profile.research_interests.map((interest) => (
                    <span
                      key={interest}
                      className="rounded-md bg-university-50 px-2.5 py-1 text-xs font-semibold text-university-600"
                    >
                      {interest}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-sm text-slate-500">
                  No research interests added yet.
                </p>
              )}
            </div>
          </section>

          <div className="space-y-6 lg:col-span-5">
            <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-charcoal">
                    Research Opportunities
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Create, edit, close, or reopen your published thesis and
                    capstone topics.
                  </p>
                </div>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-university-50 text-university-600">
                  <BookOpenIcon className="h-5 w-5" />
                </span>
              </div>
              <div className="mt-4">
                <Link
                  to="/faculty/opportunities"
                  className="inline-flex rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700"
                >
                  Open My Opportunities
                </Link>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-charcoal">
                  Upcoming Supervision Modules
                </h3>
                {dashboardData && (
                  <span className="rounded-md bg-university-50 px-2 py-0.5 text-xs font-medium text-university-600">
                    RBAC Active: {dashboardData.role}
                  </span>
                )}
              </div>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                {(dashboardData?.upcoming_modules ?? []).map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-university-600" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </div>
    </DashboardLayout>
  )
}
