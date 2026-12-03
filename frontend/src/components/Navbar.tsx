import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { ROLE_DASHBOARD_PATHS, ROLE_LABELS } from '../types/auth'
import { getUserDisplayName, getUserProfilePicture } from '../utils/profile'
import { UserAvatar } from './UserAvatar'
import { GraduationCapIcon, MenuIcon, XIcon } from './icons'

export function Navbar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [loggingOut, setLoggingOut] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await logout()
      setMobileOpen(false)
      navigate('/login')
    } finally {
      setLoggingOut(false)
    }
  }

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition ${
      isActive
        ? 'bg-university-50 text-university-600'
        : 'text-slate-600 hover:bg-cool-grey hover:text-charcoal'
    }`

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-3"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-950 text-white shadow-2xs">
            <GraduationCapIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-charcoal sm:text-base">
              TPMS
            </p>
            <p className="hidden truncate text-xs text-slate-500 sm:block">
              Thesis and Project Management System
            </p>
          </div>
        </Link>

        {/* Desktop Navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1.5 md:flex"
        >
          <NavLink to="/" end className={navLinkClass}>
            Home
          </NavLink>

          {user ? (
            <>
              <NavLink
                to={ROLE_DASHBOARD_PATHS[user.role]}
                className={navLinkClass}
              >
                Dashboard
              </NavLink>
              {user.role === 'STUDENT' && (
                <>
                  <NavLink to="/team" className={navLinkClass}>
                    My Team
                  </NavLink>
                  <NavLink to="/submissions" className={navLinkClass}>
                    Submissions
                  </NavLink>
                  <NavLink to="/defense-schedule" className={navLinkClass}>
                    Defense
                  </NavLink>
                </>
              )}
              {(user.role === 'STUDENT' || user.role === 'FACULTY') && (
                <NavLink to="/faculty" className={navLinkClass}>
                  Faculty
                </NavLink>
              )}
              <NavLink to="/students" className={navLinkClass}>
                Students
              </NavLink>
              <NavLink to="/opportunities" className={navLinkClass}>
                Research
              </NavLink>
              {user.role === 'FACULTY' && (
                <>
                  <NavLink to="/faculty/projects" className={navLinkClass}>
                    Running Projects
                  </NavLink>
                  <NavLink to="/faculty/defenses" className={navLinkClass}>
                    Defenses
                  </NavLink>
                  <NavLink to="/faculty/opportunities" className={navLinkClass}>
                    My Opportunities
                  </NavLink>
                </>
              )}
              {(user.role === 'ADMIN' || user.role === 'COORDINATOR') && (
                <>
                  <NavLink to="/faculty-management" className={navLinkClass}>
                    Faculty Management
                  </NavLink>
                  <NavLink
                    to={
                      user.role === 'ADMIN'
                        ? '/admin/defenses'
                        : '/coordinator/defenses'
                    }
                    className={navLinkClass}
                  >
                    Defenses
                  </NavLink>
                </>
              )}
              {user.role === 'ADMIN' && (
                <>
                  <NavLink to="/student-management" className={navLinkClass}>
                    Manage Students
                  </NavLink>
                  <NavLink to="/admin-management" className={navLinkClass}>
                    Admins
                  </NavLink>
                </>
              )}
              <NavLink
                to="/profile"
                className={({ isActive }) =>
                  `ml-1 flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium transition ${
                    isActive
                      ? 'bg-university-50 text-university-600'
                      : 'text-slate-700 hover:bg-cool-grey hover:text-charcoal'
                  }`
                }
              >
                <UserAvatar
                  src={getUserProfilePicture(user)}
                  firstName={user.first_name}
                  lastName={user.last_name}
                  email={user.email}
                  size="xs"
                  shape="circle"
                  tone="soft"
                />
                <span>{getUserDisplayName(user)}</span>
              </NavLink>
              <span className="ml-1 rounded-md bg-university-50 px-2.5 py-1 text-xs font-semibold text-university-600">
                {ROLE_LABELS[user.role]}
              </span>
              <button
                type="button"
                onClick={() => void handleLogout()}
                disabled={loggingOut}
                className="ml-1 cursor-pointer rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-1.5 text-sm font-semibold text-red-600 transition hover:border-red-300 hover:bg-red-100 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loggingOut ? 'Signing out...' : 'Sign out'}
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className={navLinkClass}>
                Sign in
              </NavLink>
              <Link
                to="/register"
                className="ml-1 rounded-lg bg-university-600 px-4 py-2 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700"
              >
                Student Register
              </Link>
            </>
          )}
        </nav>

        {/* Mobile Menu Button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileOpen}
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition hover:bg-cool-grey md:hidden"
        >
          {mobileOpen ? (
            <XIcon className="h-5 w-5" />
          ) : (
            <MenuIcon className="h-5 w-5" />
          )}
        </button>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="space-y-1 border-t border-slate-200 bg-white px-4 py-3 md:hidden"
        >
          <NavLink
            to="/"
            end
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `block rounded-lg px-3 py-2 text-sm font-medium ${
                isActive
                  ? 'bg-university-50 text-university-600'
                  : 'text-slate-700 hover:bg-cool-grey'
              }`
            }
          >
            Home
          </NavLink>

          {user ? (
            <>
              <NavLink
                to={ROLE_DASHBOARD_PATHS[user.role]}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `block rounded-lg px-3 py-2 text-sm font-medium ${
                    isActive
                      ? 'bg-university-50 text-university-600'
                      : 'text-slate-700 hover:bg-cool-grey'
                  }`
                }
              >
                Dashboard ({ROLE_LABELS[user.role]})
              </NavLink>
              {user.role === 'STUDENT' && (
                <>
                  <NavLink
                    to="/team"
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `block rounded-lg px-3 py-2 text-sm font-medium ${
                        isActive
                          ? 'bg-university-50 text-university-600'
                          : 'text-slate-700 hover:bg-cool-grey'
                      }`
                    }
                  >
                    My Team
                  </NavLink>
                  <NavLink
                    to="/submissions"
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `block rounded-lg px-3 py-2 text-sm font-medium ${
                        isActive
                          ? 'bg-university-50 text-university-600'
                          : 'text-slate-700 hover:bg-cool-grey'
                      }`
                    }
                  >
                    Submissions
                  </NavLink>
                  <NavLink
                    to="/defense-schedule"
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `block rounded-lg px-3 py-2 text-sm font-medium ${
                        isActive
                          ? 'bg-university-50 text-university-600'
                          : 'text-slate-700 hover:bg-cool-grey'
                      }`
                    }
                  >
                    Defense Schedule
                  </NavLink>
                </>
              )}
              {(user.role === 'STUDENT' || user.role === 'FACULTY') && (
                <NavLink
                  to="/faculty"
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `block rounded-lg px-3 py-2 text-sm font-medium ${
                      isActive
                        ? 'bg-university-50 text-university-600'
                        : 'text-slate-700 hover:bg-cool-grey'
                    }`
                  }
                >
                  Browse Faculty
                </NavLink>
              )}
              <NavLink
                to="/students"
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `block rounded-lg px-3 py-2 text-sm font-medium ${
                    isActive
                      ? 'bg-university-50 text-university-600'
                      : 'text-slate-700 hover:bg-cool-grey'
                  }`
                }
              >
                Browse Students
              </NavLink>
              <NavLink
                to="/opportunities"
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `block rounded-lg px-3 py-2 text-sm font-medium ${
                    isActive
                      ? 'bg-university-50 text-university-600'
                      : 'text-slate-700 hover:bg-cool-grey'
                  }`
                }
              >
                Research Opportunities
              </NavLink>
              {(user.role === 'ADMIN' || user.role === 'COORDINATOR') && (
                <>
                  <NavLink
                    to="/faculty-management"
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `block rounded-lg px-3 py-2 text-sm font-medium ${
                        isActive
                          ? 'bg-university-50 text-university-600'
                          : 'text-slate-700 hover:bg-cool-grey'
                      }`
                    }
                  >
                    Faculty Management
                  </NavLink>
                  <NavLink
                    to={
                      user.role === 'ADMIN'
                        ? '/admin/defenses'
                        : '/coordinator/defenses'
                    }
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `block rounded-lg px-3 py-2 text-sm font-medium ${
                        isActive
                          ? 'bg-university-50 text-university-600'
                          : 'text-slate-700 hover:bg-cool-grey'
                      }`
                    }
                  >
                    Defense Schedule
                  </NavLink>
                </>
              )}
              {user.role === 'ADMIN' && (
                <>
                  <NavLink
                    to="/student-management"
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `block rounded-lg px-3 py-2 text-sm font-medium ${
                        isActive
                          ? 'bg-university-50 text-university-600'
                          : 'text-slate-700 hover:bg-cool-grey'
                      }`
                    }
                  >
                    Student Management
                  </NavLink>
                  <NavLink
                    to="/admin-management"
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `block rounded-lg px-3 py-2 text-sm font-medium ${
                        isActive
                          ? 'bg-university-50 text-university-600'
                          : 'text-slate-700 hover:bg-cool-grey'
                      }`
                    }
                  >
                    Admin Management
                  </NavLink>
                </>
              )}
              <NavLink
                to="/profile"
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium ${
                    isActive
                      ? 'bg-university-50 text-university-600'
                      : 'text-slate-700 hover:bg-cool-grey'
                  }`
                }
              >
                <UserAvatar
                  src={getUserProfilePicture(user)}
                  firstName={user.first_name}
                  lastName={user.last_name}
                  email={user.email}
                  size="xs"
                  shape="circle"
                  tone="soft"
                />
                <span>My Profile ({getUserDisplayName(user)})</span>
              </NavLink>
              <button
                type="button"
                onClick={() => void handleLogout()}
                disabled={loggingOut}
                className="mt-2 w-full cursor-pointer rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-left text-sm font-semibold text-red-600 transition hover:bg-red-100 hover:text-red-700"
              >
                {loggingOut ? 'Signing out...' : 'Sign out'}
              </button>
            </>
          ) : (
            <div className="flex flex-col gap-2 pt-2">
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-center text-sm font-medium text-charcoal"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg bg-university-600 px-3 py-2 text-center text-sm font-semibold text-white"
              >
                Student Register
              </Link>
            </div>
          )}
        </nav>
      )}
    </header>
  )
}
