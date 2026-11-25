import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchRoleDashboard } from '../../api/auth'
import { DashboardLayout } from '../../components/DashboardLayout'
import { UsersIcon } from '../../components/icons'
import { getStaffNavItems } from '../../constants/staffNav'
import { useAuth } from '../../context/useAuth'
import type { RoleDashboardResponse } from '../../types/auth'

export function AdminDashboard() {
  const { user } = useAuth()
  const [dashboardData, setDashboardData] =
    useState<RoleDashboardResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    fetchRoleDashboard('ADMIN')
      .then((data) => {
        if (active) setDashboardData(data)
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to verify admin dashboard permissions.',
        )
      })
    return () => {
      active = false
    }
  }, [])

  return (
    <DashboardLayout
      pageTitle="Admin Dashboard"
      breadcrumb="Admin Portal"
      navItems={getStaffNavItems('ADMIN')}
    >
      <div className="space-y-6">
        <section className="rounded-2xl bg-gradient-to-r from-navy-950 via-navy-900 to-university-600 p-6 text-white shadow-sm sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2">
              <span className="inline-flex rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-university-50">
                University-Wide Governance
              </span>
              <h2 className="text-2xl font-bold text-white sm:text-3xl">
                Welcome back, {user?.first_name} {user?.last_name}
              </h2>
              <p className="max-w-2xl text-sm text-white/85">
                Manage faculty accounts across all departments, oversee platform
                governance, and provision other privileged roles in Django Admin.
              </p>
            </div>
            <Link
              to="/faculty-management"
              className="rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-navy-950 shadow-xs transition hover:bg-university-50"
            >
              Open Faculty Management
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

        <div className="grid gap-6 md:grid-cols-2">
          <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-charcoal">
                  Faculty Management
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Create faculty accounts, update profiles, and activate or
                  deactivate faculty across the university.
                </p>
              </div>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-university-50 text-university-600">
                <UsersIcon className="h-5 w-5" />
              </span>
            </div>
            <div className="mt-4">
              <Link
                to="/faculty-management"
                className="inline-flex rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700"
              >
                Manage Faculty
              </Link>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-charcoal">
                Django Admin Provisioning
              </h3>
              {dashboardData && (
                <span className="rounded-md bg-university-50 px-2 py-0.5 text-xs font-medium text-university-600">
                  RBAC Active: {dashboardData.role}
                </span>
              )}
            </div>
            <p className="mt-2 text-sm text-slate-600">
              Use Django Admin (
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-800">
                http://127.0.0.1:8000/admin/
              </code>
              ) to create coordinator, defense panel, and admin accounts and
              assign coordinator departments.
            </p>
          </section>
        </div>
      </div>
    </DashboardLayout>
  )
}
