import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { fetchRoleDashboard } from '../api/auth'
import { useAuth } from '../context/useAuth'
import {
  ROLE_LABELS,
  type RoleDashboardResponse,
  type UserRole,
} from '../types/auth'

interface RoleDashboardShellProps {
  expectedRole: UserRole
  accentClass: string
  description: string
  extraSection?: ReactNode
}

export function RoleDashboardShell({
  expectedRole,
  accentClass,
  description,
  extraSection,
}: RoleDashboardShellProps) {
  const { user } = useAuth()
  const [dashboardData, setDashboardData] =
    useState<RoleDashboardResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    fetchRoleDashboard(expectedRole)
      .then((data) => {
        if (active) setDashboardData(data)
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to verify dashboard permissions with backend.',
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [expectedRole])

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-6 py-10">
      <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <span
              className={`inline-flex rounded-md px-2.5 py-1 text-xs font-semibold ${accentClass}`}
            >
              {ROLE_LABELS[expectedRole]} Portal
            </span>
            <h1 className="text-2xl font-bold text-charcoal sm:text-3xl">
              Welcome, {user?.first_name} {user?.last_name}
            </h1>
            <p className="max-w-2xl text-sm text-slate-600">{description}</p>
          </div>

          <Link
            to="/profile"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-charcoal transition hover:bg-university-50 hover:text-university-600"
          >
            Manage Profile
          </Link>
        </div>

        <div className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-500">
          {loading && <span>Verifying backend role permissions...</span>}
          {error && <span className="text-rose-600">{error}</span>}
          {!loading && !error && dashboardData && (
            <span className="font-medium text-university-600">
              Backend RBAC verified for role: <strong>{dashboardData.role}</strong>
            </span>
          )}
        </div>
      </section>

      {extraSection}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">
          Upcoming Modules for Your Role
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(dashboardData?.upcoming_modules ?? []).map((item) => (
            <div
              key={item}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                Planned
              </span>
              <p className="mt-2 text-sm font-medium text-slate-900">{item}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  )
}
