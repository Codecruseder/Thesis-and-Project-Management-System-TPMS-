import { Link, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { ROLE_DASHBOARD_PATHS, ROLE_LABELS, type UserRole } from '../types/auth'

interface ProtectedRouteProps {
  allowedRoles?: UserRole[]
  children: React.ReactNode
}

export function ProtectedRoute({
  allowedRoles,
  children,
}: ProtectedRouteProps) {
  const { user, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-16">
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-xs">
          Verifying your session...
        </div>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16">
        <div className="space-y-4 rounded-xl border border-rose-200 bg-white p-8 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-rose-600">
            403 &middot; Role Access Restricted
          </p>
          <h1 className="text-2xl font-bold text-slate-900">
            You do not have access to this page
          </h1>
          <p className="text-sm text-slate-600">
            Your current role is{' '}
            <span className="font-semibold text-slate-900">
              {ROLE_LABELS[user.role]}
            </span>
            . This route is restricted to:{' '}
            {allowedRoles.map((r) => ROLE_LABELS[r]).join(', ')}.
          </p>
          <div className="pt-2">
            <Link
              to={ROLE_DASHBOARD_PATHS[user.role]}
              className="inline-flex rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700"
            >
              Go to your {ROLE_LABELS[user.role]} Dashboard
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
