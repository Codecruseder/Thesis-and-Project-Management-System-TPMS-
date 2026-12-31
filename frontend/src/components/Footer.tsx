import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { ROLE_DASHBOARD_PATHS, ROLE_LABELS } from '../types/auth'
import { GraduationCapIcon } from './icons'

const CURRENT_YEAR = new Date().getFullYear()

export function Footer() {
  const { user } = useAuth()

  return (
    <footer className="border-t border-navy-900 bg-navy-950 text-white">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="grid gap-8 md:grid-cols-12">
          <div className="space-y-3 md:col-span-5">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-university-600 text-white">
                <GraduationCapIcon className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold tracking-tight text-white">
                  Thesis and Project Management System (TPMS)
                </p>
                <p className="text-xs text-white/65">
                  University Academic Lifecycle Platform
                </p>
              </div>
            </div>
            <p className="max-w-sm text-xs leading-relaxed text-white/75">
              A unified academic workspace connecting students, faculty
              advisors, coordinators, defense panels, and administrators across
              the university thesis and capstone lifecycle.
            </p>
          </div>

          <div className="space-y-2.5 md:col-span-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-white/60">
              Platform
            </p>
            <ul className="space-y-2 text-sm text-white/80">
              <li>
                <Link to="/" className="transition hover:text-white">
                  Home
                </Link>
              </li>
              <li>
                <Link to="/#workflow" className="transition hover:text-white">
                  Academic Workflow
                </Link>
              </li>
              <li>
                <Link
                  to="/#capabilities"
                  className="transition hover:text-white"
                >
                  Capabilities
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5 md:col-span-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-white/60">
              Access &amp; Account
            </p>
            <ul className="space-y-2 text-sm text-white/80">
              {user ? (
                <>
                  <li>
                    <Link
                      to={ROLE_DASHBOARD_PATHS[user.role]}
                      className="transition hover:text-white"
                    >
                      {ROLE_LABELS[user.role]} Dashboard
                    </Link>
                  </li>
                  <li>
                    <Link to="/profile" className="transition hover:text-white">
                      Account &amp; Profile
                    </Link>
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <Link to="/register" className="transition hover:text-white">
                      Student Registration
                    </Link>
                  </li>
                  <li>
                    <Link to="/login" className="transition hover:text-white">
                      Sign In
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-white/60">
          <p>
            &copy; {CURRENT_YEAR} Thesis and Project Management System (TPMS)
          </p>
          <p>Role-Based Academic Management Portal</p>
        </div>
      </div>
    </footer>
  )
}
