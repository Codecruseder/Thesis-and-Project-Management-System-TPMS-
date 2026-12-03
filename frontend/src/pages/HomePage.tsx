import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchFacultyRankings } from '../api/auth'
import { UserAvatar } from '../components/UserAvatar'
import {
  ArrowRightIcon,
  BookOpenIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClipboardCheckIcon,
  FileTextIcon,
  GraduationCapIcon,
  ShieldCheckIcon,
  TrendingUpIcon,
  TrophyIcon,
  UserCheckIcon,
  UsersIcon,
} from '../components/icons'
import { useAuth } from '../context/useAuth'
import {
  ROLE_DASHBOARD_PATHS,
  ROLE_LABELS,
  type FacultyRankingMember,
} from '../types/auth'

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Discover Research',
    description:
      'Browse active faculty profiles, biographies, research interests, and open thesis topics.',
    available: true,
    icon: <BookOpenIcon className="h-5 w-5" />,
  },
  {
    step: '02',
    title: 'Form a Team',
    description:
      'Create student capstone groups, invite teammates, and align around a shared topic.',
    available: false,
    icon: <UsersIcon className="h-5 w-5" />,
  },
  {
    step: '03',
    title: 'Work on Projects',
    description:
      'Collaborate with assigned faculty supervisors and track structured feedback.',
    available: false,
    icon: <UserCheckIcon className="h-5 w-5" />,
  },
  {
    step: '04',
    title: 'Submit Milestones',
    description:
      'Upload proposals, progress deliverables, and review rubric evaluations.',
    available: false,
    icon: <FileTextIcon className="h-5 w-5" />,
  },
  {
    step: '05',
    title: 'Complete Defense',
    description:
      'Present completed projects to assigned defense panels and finalize grading.',
    available: false,
    icon: <GraduationCapIcon className="h-5 w-5" />,
  },
]

const AVAILABLE_CAPABILITIES = [
  {
    title: 'Role-Based Access & Profiles',
    description:
      'Session-authenticated accounts for Students, Faculty, Coordinators, Defense Panels, and Administrators with dedicated portals.',
    icon: <ShieldCheckIcon className="h-5 w-5 text-university-600" />,
  },
  {
    title: 'Faculty Directory & Discovery',
    description:
      'Searchable directory of active faculty members displaying departments, designations, biographies, and research interests.',
    icon: <BookOpenIcon className="h-5 w-5 text-university-600" />,
  },
  {
    title: 'Faculty Research Opportunities',
    description:
      'Faculty publish, edit, close, or reopen thesis topics with required skills and maximum team capacity for students to explore.',
    icon: <TrendingUpIcon className="h-5 w-5 text-university-600" />,
  },
  {
    title: 'Student Team Formation',
    description:
      'Department-policy-validated team creation, peer invitations, leadership transfer, and automatic DRAFT to FORMED status transitions.',
    icon: <UsersIcon className="h-5 w-5 text-university-600" />,
  },
]

const PLANNED_CAPABILITIES = [
  {
    title: 'Supervision Requests & Matching',
    description:
      'Apply to open faculty research opportunities and track advisor approvals.',
    icon: <UserCheckIcon className="h-5 w-5 text-slate-600" />,
  },
  {
    title: 'Milestone Submissions & Rubrics',
    description:
      'Submit proposals and progress deliverables with structured faculty rubric feedback.',
    icon: <ClipboardCheckIcon className="h-5 w-5 text-slate-600" />,
  },
  {
    title: 'Defense Panel Scheduling',
    description:
      'Organize defense committees, presentation slots, and final project evaluations.',
    icon: <CalendarIcon className="h-5 w-5 text-slate-600" />,
  },
]

export function HomePage() {
  const { user } = useAuth()
  const [rankings, setRankings] = useState<FacultyRankingMember[]>([])
  const [rankingsLoading, setRankingsLoading] = useState(true)
  const [rankingsError, setRankingsError] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    fetchFacultyRankings(5, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setRankings(data)
          setRankingsError(false)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRankingsError(true)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setRankingsLoading(false)
        }
      })
    return () => controller.abort()
  }, [])

  return (
    <main>
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-university-600 text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-white/5"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full border border-white/10"
        />

        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20">
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold tracking-wide text-university-50 ring-1 ring-white/15">
              <GraduationCapIcon className="h-4 w-4" />
              <span>Thesis and Project Management System (TPMS)</span>
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl lg:leading-[1.15]">
              Coordinate Every Stage of Academic Theses &amp; Capstone Projects
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-white/85 sm:text-lg">
              A structured university platform where students discover faculty
              research opportunities, academic advisors publish topics, and
              departments oversee the full capstone lifecycle.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {user ? (
                <>
                  <Link
                    to={ROLE_DASHBOARD_PATHS[user.role]}
                    className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-3 text-sm font-semibold text-navy-950 shadow-sm transition hover:bg-university-50"
                  >
                    Open {ROLE_LABELS[user.role]} Dashboard
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                  <Link
                    to="/opportunities"
                    className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
                  >
                    Explore Research Opportunities
                  </Link>
                  {user.role === 'FACULTY' && (
                    <Link
                      to="/faculty/opportunities"
                      className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
                    >
                      Manage My Opportunities
                    </Link>
                  )}
                </>
              ) : (
                <>
                  <Link
                    to="/register"
                    className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-3 text-sm font-semibold text-navy-950 shadow-sm transition hover:bg-university-50"
                  >
                    Student Registration
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
                  >
                    Sign In
                  </Link>
                </>
              )}
            </div>

            <p className="text-xs text-white/70">
              Public registration is available for students. Faculty,
              coordinator, defense panel, and admin accounts are provisioned by
              authorized administrators.
            </p>
          </div>

          {/* Teacher Ranking System Panel */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-white/15 bg-white/10 p-5 shadow-xl backdrop-blur-xs sm:p-6">
              <div className="flex items-center justify-between border-b border-white/15 pb-3.5">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400/20 text-amber-200 ring-1 ring-amber-300/30">
                    <TrophyIcon className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-university-50">
                      Faculty Leaderboard
                    </p>
                    <p className="text-sm font-bold text-white">
                      Teacher Ranking System
                    </p>
                  </div>
                </div>
                <span className="rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white">
                  {rankings.length > 0 ? `Top ${rankings.length}` : 'Ranked'}
                </span>
              </div>

              {rankingsLoading ? (
                <div className="mt-4 space-y-2.5">
                  {[1, 2, 3, 4, 5].map((slot) => (
                    <div
                      key={slot}
                      className="h-14 animate-pulse rounded-xl bg-navy-950/45 ring-1 ring-white/10"
                    />
                  ))}
                </div>
              ) : rankingsError || rankings.length === 0 ? (
                <div className="mt-4 rounded-xl bg-navy-950/45 p-5 text-center ring-1 ring-white/10">
                  <p className="text-xs font-medium text-white/85">
                    Faculty leaderboard updates automatically as advisors publish topics and supervise teams.
                  </p>
                </div>
              ) : (
                <ol className="mt-4 space-y-2.5">
                  {rankings.map((teacher) => {
                    const rankBadgeClass =
                      teacher.rank === 1
                        ? 'bg-amber-400 text-navy-950'
                        : teacher.rank === 2
                          ? 'bg-slate-200 text-navy-950'
                          : teacher.rank === 3
                            ? 'bg-amber-700 text-white'
                            : 'bg-university-600 text-white'
                    return (
                      <li key={teacher.id}>
                        <Link
                          to={user ? `/faculty/${teacher.id}` : '/login'}
                          className="flex items-center justify-between gap-3 rounded-xl bg-navy-950/50 px-3 py-2.5 ring-1 ring-white/10 transition hover:bg-navy-950/75"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] font-extrabold tabular-nums ${rankBadgeClass}`}
                            >
                              #{teacher.rank}
                            </span>
                            <UserAvatar
                              firstName={teacher.first_name}
                              lastName={teacher.last_name}
                              fullName={teacher.full_name}
                              src={teacher.profile_picture}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-white">
                                {teacher.full_name}
                              </p>
                              <p className="truncate text-[11px] text-white/70">
                                {teacher.department}
                                {teacher.designation ? ` · ${teacher.designation}` : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-col items-end gap-1 text-[11px] tabular-nums">
                            <span className="rounded bg-emerald-400/20 px-2 py-0.5 font-semibold text-emerald-100">
                              {teacher.completed_theses_count} Theses
                            </span>
                            <span className="text-[10px] font-medium text-white/80">
                              {teacher.supervised_students_count} Students
                            </span>
                          </div>
                        </Link>
                      </li>
                    )
                  })}
                </ol>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-3 text-[11px] text-white/80">
                <span>Ranked by completed theses &amp; supervised students</span>
                <Link
                  to={
                    user?.role === 'STUDENT'
                      ? '/faculty'
                      : user
                        ? ROLE_DASHBOARD_PATHS[user.role]
                        : '/login'
                  }
                  className="inline-flex items-center gap-1 font-semibold text-white hover:text-university-50"
                >
                  {user?.role === 'STUDENT' ? 'Browse Faculty' : 'Explore Portal'}
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Visual Academic Workflow Sequence */}
      <section id="workflow" className="border-b border-slate-200 bg-white py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-university-600">
              How TPMS Works
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">
              Structured Academic Workflow
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              TPMS guides student cohorts and faculty supervisors through five
              transparent stages—from discovering topics to completing final
              thesis defense.
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {WORKFLOW_STEPS.map((item, idx) => (
              <div key={item.step} className="relative flex flex-col">
                <div
                  className={`flex h-full flex-col justify-between rounded-xl border p-5 transition ${
                    item.available
                      ? 'border-university-600/35 bg-university-50/40 shadow-2xs'
                      : 'border-slate-200 bg-cool-grey/60'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                          item.available
                            ? 'bg-university-600 text-white'
                            : 'bg-white text-navy-950 ring-1 ring-slate-200'
                        }`}
                      >
                        {item.icon}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                          item.available
                            ? 'bg-university-50 text-university-600'
                            : 'bg-slate-200/75 text-slate-600'
                        }`}
                      >
                        {item.available ? 'Available Now' : 'Planned'}
                      </span>
                    </div>

                    <p className="mt-4 text-xs font-semibold text-slate-400">
                      Step {item.step}
                    </p>
                    <h3 className="mt-0.5 text-base font-bold text-charcoal">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      {item.description}
                    </p>
                  </div>
                </div>

                {idx < WORKFLOW_STEPS.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 -right-3 z-10 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white text-university-600 shadow-2xs lg:flex"
                  >
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Showcase Existing Faculty & Research Opportunity Features */}
      <section className="py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-university-600">
                Live Discovery Modules
              </p>
              <h2 className="text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">
                Faculty Profiles &amp; Research Opportunities
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                Explore active faculty expertise and published thesis topics
                today—connected bidirectionally so students can move seamlessly
                between advisor profiles and open projects.
              </p>
            </div>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            {/* Faculty Directory Showcase */}
            <article className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs sm:p-8">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-university-50 text-university-600">
                    <UsersIcon className="h-5 w-5" />
                  </span>
                  <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                    Available Now
                  </span>
                </div>

                <h3 className="mt-5 text-xl font-bold text-charcoal">
                  Faculty Directory &amp; Academic Profiles
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Students can search active faculty across departments by name
                  or research interest, review academic biographies, and view
                  each advisor&apos;s open research opportunities on their
                  profile page.
                </p>

                <ul className="mt-4 space-y-2 text-xs text-slate-600">
                  <li className="flex items-center gap-2">
                    <CheckCircleIcon className="h-4 w-4 shrink-0 text-university-600" />
                    <span>
                      Search by faculty name, department, or research interest
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircleIcon className="h-4 w-4 shrink-0 text-university-600" />
                    <span>
                      Faculty maintain their own biography, designation, and
                      research tags
                    </span>
                  </li>
                </ul>
              </div>

              <div className="mt-6 border-t border-slate-100 pt-5">
                {user?.role === 'STUDENT' ? (
                  <Link
                    to="/faculty"
                    className="inline-flex items-center gap-2 rounded-lg bg-university-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-university-700"
                  >
                    Browse Faculty Directory
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                ) : user?.role === 'ADMIN' || user?.role === 'COORDINATOR' ? (
                  <Link
                    to="/faculty-management"
                    className="inline-flex items-center gap-2 rounded-lg bg-navy-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-900"
                  >
                    Open Faculty Management
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                ) : user?.role === 'FACULTY' ? (
                  <Link
                    to="/profile"
                    className="inline-flex items-center gap-2 rounded-lg bg-navy-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-900"
                  >
                    Update Your Faculty Profile
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                ) : (
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-charcoal transition hover:bg-university-50 hover:text-university-600"
                  >
                    Sign in as a Student to Browse
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </article>

            {/* Research Opportunities Showcase */}
            <article className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs sm:p-8">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-university-50 text-university-600">
                    <BookOpenIcon className="h-5 w-5" />
                  </span>
                  <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                    Available Now
                  </span>
                </div>

                <h3 className="mt-5 text-xl font-bold text-charcoal">
                  Open Faculty Research Opportunities
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Faculty members publish structured research topics with
                  descriptions, required technical skills, and maximum team
                  capacities. Students filter open topics by department, skill,
                  or advisor.
                </p>

                <ul className="mt-4 space-y-2 text-xs text-slate-600">
                  <li className="flex items-center gap-2">
                    <CheckCircleIcon className="h-4 w-4 shrink-0 text-university-600" />
                    <span>
                      Search across titles, research areas, skills, and faculty
                      names
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircleIcon className="h-4 w-4 shrink-0 text-university-600" />
                    <span>
                      Faculty can publish, edit, close, and reopen topics
                      anytime
                    </span>
                  </li>
                </ul>
              </div>

              <div className="mt-6 border-t border-slate-100 pt-5">
                {user?.role === 'STUDENT' ? (
                  <Link
                    to="/opportunities"
                    className="inline-flex items-center gap-2 rounded-lg bg-university-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-university-700"
                  >
                    Explore Research Opportunities
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                ) : user?.role === 'FACULTY' ? (
                  <Link
                    to="/faculty/opportunities"
                    className="inline-flex items-center gap-2 rounded-lg bg-university-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-university-700"
                  >
                    Manage My Opportunities
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                ) : (
                  <Link
                    to="/register"
                    className="inline-flex items-center gap-2 rounded-lg bg-university-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-university-700"
                  >
                    Register as Student to Explore
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Platform Capabilities Matrix (Implemented vs Planned) */}
      <section
        id="capabilities"
        className="border-t border-slate-200 bg-white py-14"
      >
        <div className="mx-auto max-w-6xl space-y-10 px-4 sm:px-6">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-university-600">
              Platform Capabilities
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">
              Built for University Governance &amp; Academic Clarity
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Every module is introduced incrementally with strict role-based
              access control. Below is what is live today alongside upcoming
              development milestones.
            </p>
          </div>

          <div className="space-y-8">
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-charcoal">
                Available Capabilities
              </h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {AVAILABLE_CAPABILITIES.map((cap) => (
                  <div
                    key={cap.title}
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-university-50">
                        {cap.icon}
                      </span>
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                        Live
                      </span>
                    </div>
                    <h4 className="mt-4 text-sm font-bold text-charcoal">
                      {cap.title}
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      {cap.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                Planned Upcoming Modules
              </h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {PLANNED_CAPABILITIES.map((cap) => (
                  <div
                    key={cap.title}
                    className="rounded-xl border border-dashed border-slate-300 bg-cool-grey/60 p-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white ring-1 ring-slate-200">
                        {cap.icon}
                      </span>
                      <span className="rounded bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                        Upcoming
                      </span>
                    </div>
                    <h4 className="mt-4 text-sm font-bold text-charcoal">
                      {cap.title}
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                      {cap.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
