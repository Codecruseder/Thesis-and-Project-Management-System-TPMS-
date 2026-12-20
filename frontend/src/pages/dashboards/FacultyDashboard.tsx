import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../../api/client'
import { NOTIFICATIONS_REFRESH_EVENT } from '../../api/auth'
import {
  downloadDocumentVersion,
  facultyConfirmSupervisionAssignment,
  fetchDefenses,
  fetchFacultyMySupervisions,
  fetchFacultyPendingReviews,
  fetchSupervisionRequests,
} from '../../api/projects'
import { DashboardLayout } from '../../components/DashboardLayout'
import { ContactAndSocialCard } from '../../components/ContactAndSocialCard'
import { UserAvatar } from '../../components/UserAvatar'
import { FacultyAcademicSections } from '../../components/faculty/FacultyAcademicSections'
import { FacultySupervisionInbox } from '../../components/projects/FacultySupervisionInbox'
import {
  FacultyQuotaBadge,
  MilestoneStageBadge,
  ProjectLifecycleBadge,
} from '../../components/projects/ProjectStatusBadge'
import { QuotaProgressBar } from '../../components/projects/QuotaProgressBar'
import {
  ScheduleDefenseModal,
  type ScheduleDefenseProjectOption,
} from '../../components/projects/ScheduleDefenseModal'
import {
  BookOpenIcon,
  CalendarIcon,
  CheckCircleIcon,
  DownloadIcon,
  FileTextIcon,
  PencilIcon,
  ShieldCheckIcon,
  UserCheckIcon,
} from '../../components/icons'
import { getFacultyNavItems } from '../../constants/facultyNav'
import { useAuth } from '../../context/useAuth'
import type {
  DefenseSession,
  FacultyPendingReviewItem,
  SupervisedProjectItem,
  SupervisionFacultySummary,
  SupervisionRequest,
} from '../../types/project'
import {
  formatDepartmentLabel,
  formatTitleCase,
  getUserProfilePicture,
} from '../../utils/profile'

export function FacultyDashboard() {
  const { user } = useAuth()
  const profile = user?.faculty_profile

  const [supervisionRequests, setSupervisionRequests] = useState<
    SupervisionRequest[]
  >([])
  const [supervisedProjects, setSupervisedProjects] = useState<
    SupervisedProjectItem[]
  >([])
  const [pendingReviews, setPendingReviews] = useState<
    FacultyPendingReviewItem[]
  >([])
  const [panelDefenses, setPanelDefenses] = useState<DefenseSession[]>([])
  const [downloadingVersionId, setDownloadingVersionId] = useState<
    number | null
  >(null)
  const [quota, setQuota] = useState<SupervisionFacultySummary | null>(null)
  const [supLoading, setSupLoading] = useState(true)
  const [confirmingRequestId, setConfirmingRequestId] = useState<number | null>(
    null,
  )
  const [actionBanner, setActionBanner] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [scheduleProject, setScheduleProject] =
    useState<ScheduleDefenseProjectOption | null>(null)
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false)

  const handleConfirmReservedProject = async (
    requestId: number,
    projectTitle: string,
  ) => {
    setError(null)
    setActionBanner(null)
    setConfirmingRequestId(requestId)
    try {
      const res = await facultyConfirmSupervisionAssignment(requestId)
      if (res.quota) {
        setQuota(res.quota)
      }
      setActionBanner(
        `Confirmed official supervision assignment for "${projectTitle}".`,
      )
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to confirm supervision assignment.',
      )
    } finally {
      setConfirmingRequestId(null)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      fetchSupervisionRequests(controller.signal).catch(() => null),
      fetchFacultyMySupervisions(controller.signal).catch(() => null),
      fetchFacultyPendingReviews(controller.signal).catch(() => null),
      fetchDefenses(controller.signal).catch(() => ({ defenses: [] })),
    ])
      .then(([supData, mySupData, reviewsData, defData]) => {
        if (controller.signal.aborted) return
        if (supData) {
          setSupervisionRequests(supData.supervision_requests)
          if (supData.quota) setQuota(supData.quota)
        }
        if (mySupData) {
          setQuota(mySupData.quota)
          setSupervisedProjects(mySupData.supervised_projects)
        }
        if (reviewsData) {
          setPendingReviews(reviewsData.pending_reviews)
        }
        if (defData) {
          setPanelDefenses(defData.defenses.filter((d) => Boolean(d.my_panel_role)))
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to verify faculty dashboard permissions.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setSupLoading(false)
        }
      })

    const handleRefresh = () => setReloadNonce((n) => n + 1)
    window.addEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
    return () => {
      controller.abort()
      window.removeEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
    }
  }, [reloadNonce])

  return (
    <DashboardLayout
      pageTitle="Faculty Dashboard"
      breadcrumb="Faculty Portal"
      navItems={getFacultyNavItems(supervisedProjects.length)}
    >
      <div className="space-y-6">
        <section className="hero-banner-cobalt overflow-hidden rounded-2xl p-6 text-white sm:p-8">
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

        {actionBanner && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          >
            {actionBanner}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          <section
            data-card-tier="parent"
            className="dashboard-gradient-blue flex flex-col justify-between rounded-2xl border border-white/15 p-6 text-white lg:col-span-7"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/15 pb-4">
                <div className="flex items-center gap-3.5">
                  <UserAvatar
                    src={getUserProfilePicture(user)}
                    firstName={user?.first_name}
                    lastName={user?.last_name}
                    email={user?.email}
                    size="lg"
                    shape="rounded"
                    tone="soft"
                    className="shadow-md ring-2 ring-white/30"
                  />
                  <div>
                    <h3 className="text-base font-bold text-white sm:text-lg">
                      Faculty Profile Summary
                    </h3>
                    <p className="text-xs font-medium text-sky-200/90">
                      {formatTitleCase(profile?.designation) || 'Faculty Member'}
                      {profile?.department
                        ? ` · ${formatDepartmentLabel(profile.department)}`
                        : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Link
                    to="/profile"
                    className="text-sm font-medium text-sky-100 transition hover:text-white"
                  >
                    View Profile
                  </Link>
                  <Link
                    to="/profile/edit"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/15 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur-xs transition hover:bg-white/25"
                  >
                    <PencilIcon className="h-3.5 w-3.5" />
                    Edit Profile
                  </Link>
                </div>
              </div>

              <dl className="mt-4 grid gap-4 rounded-xl border border-white/15 bg-white/10 p-4 text-sm backdrop-blur-xs sm:grid-cols-2">
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-sky-200">
                    Department
                  </dt>
                  <dd className="mt-1 font-semibold text-white">
                    {formatDepartmentLabel(profile?.department) || 'Not set yet'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-sky-200">
                    Designation
                  </dt>
                  <dd className="mt-1 font-semibold text-white">
                    {formatTitleCase(profile?.designation) || 'Not set yet'}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 rounded-xl border border-white/10 bg-navy-950/35 px-4 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-200">
                  Biography
                </p>
                <p className="mt-1 text-sm leading-relaxed text-white/95">
                  {profile?.biography || 'No biography added yet.'}
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="info-box-3d rounded-xl border border-white/20 bg-white/10 px-4 py-3.5 backdrop-blur-xs">
                <p className="text-xs font-medium text-sky-100/90">
                  Completed Theses / Projects
                </p>
                <p className="mt-1 text-2xl font-bold text-white tabular-nums">
                  {profile?.completed_theses_count ?? 0}
                </p>
              </div>
              <div className="info-box-3d rounded-xl border border-white/20 bg-white/10 px-4 py-3.5 backdrop-blur-xs">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <p className="text-xs font-medium text-sky-100/90">
                    Live Supervision Quota
                  </p>
                  <FacultyQuotaBadge
                    tone="dark"
                    availableSlots={
                      quota?.available_slots ?? profile?.available_slots
                    }
                    maxQuota={
                      quota?.max_supervision_quota ??
                      profile?.max_supervision_quota
                    }
                    confirmedLoad={
                      quota?.confirmed_load ?? profile?.confirmed_load
                    }
                    reservedLoad={quota?.reserved_load ?? profile?.reserved_load}
                    usedSlots={quota?.used_slots ?? profile?.used_slots}
                  />
                </div>
                <QuotaProgressBar
                  tone="dark"
                  confirmed={
                    quota?.confirmed_load ?? profile?.confirmed_load ?? 0
                  }
                  reserved={quota?.reserved_load ?? profile?.reserved_load ?? 0}
                  max={
                    quota?.max_supervision_quota ??
                    profile?.max_supervision_quota ??
                    5
                  }
                  compact
                  showLegend
                  className="mt-2.5"
                />
              </div>
            </div>
          </section>

          <div className="space-y-6 lg:col-span-5">
            <section
              data-card-tier="leaf"
              className="dashboard-card-surface rounded-2xl border border-university-200/75 border-t-[3px] border-t-university-600 p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-navy-950">
                    Research Opportunities
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Create, edit, close, or reopen your published thesis and
                    capstone topics.
                  </p>
                </div>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-university-600 to-navy-950 text-white shadow-xs">
                  <BookOpenIcon className="h-5 w-5" />
                </span>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <Link
                  to="/faculty/opportunities"
                  className="inline-flex rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white shadow-2xs transition hover:bg-university-700"
                >
                  Open My Opportunities
                </Link>
                <Link
                  to="/faculty"
                  className="inline-flex rounded-lg border border-university-200 bg-white/90 px-4 py-2 text-sm font-medium text-navy-950 transition hover:bg-university-50 hover:text-university-700"
                >
                  Browse Faculty
                </Link>
              </div>
            </section>

            <section
              data-card-tier="leaf"
              className="dashboard-card-surface rounded-2xl border border-university-200/75 border-t-[3px] border-t-indigo-600 p-6"
            >
              <div className="flex items-start justify-between gap-3 border-b border-university-100/80 pb-3.5">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-university-600">
                    Supervision Overview
                  </p>
                  <h3 className="mt-0.5 text-base font-bold text-navy-950">
                    Quick Capacity &amp; Queue
                  </h3>
                </div>
                <span className="rounded-full bg-university-600/10 px-2.5 py-1 text-xs font-bold text-university-700 tabular-nums ring-1 ring-university-600/15">
                  {supervisionRequests.filter(
                    (r) => r.status === 'PENDING_FACULTY',
                  ).length}{' '}
                  Pending
                </span>
              </div>

              {supLoading ? (
                <div className="mt-4 space-y-2.5 animate-pulse">
                  <div className="h-3 w-40 rounded bg-slate-200" />
                  <div className="h-2.5 w-full rounded-full bg-slate-100" />
                  <div className="h-8 w-36 rounded-lg bg-slate-100" />
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  <div className="rounded-xl border border-university-100/90 bg-white/85 p-3.5">
                    <QuotaProgressBar
                      confirmed={
                        quota?.confirmed_load ?? profile?.confirmed_load ?? 0
                      }
                      reserved={
                        quota?.reserved_load ?? profile?.reserved_load ?? 0
                      }
                      max={
                        quota?.max_supervision_quota ??
                        profile?.max_supervision_quota ??
                        5
                      }
                      showLegend
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <a
                      href="#faculty-supervision-inbox"
                      className="inline-flex items-center rounded-lg bg-university-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-university-700"
                    >
                      Review Pending Requests
                    </a>
                    <span className="rounded-md bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200/80">
                      {supervisedProjects.length} active or reserved team(s)
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-university-100/80 pt-2.5 text-xs">
                    <Link
                      to="/faculty/projects"
                      className="font-semibold text-university-700 hover:text-navy-950 hover:underline"
                    >
                      Open Running Projects Hub &rarr;
                    </Link>
                    <Link
                      to="/faculty/defenses"
                      className="font-semibold text-slate-600 hover:text-charcoal hover:underline"
                    >
                      Defense Schedule
                    </Link>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>

        {/* Active & Pending-Coordinator Supervised Projects */}
        <section
          data-card-tier="parent"
          className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 p-6 sm:p-7"
        >
          <div className="-mx-6 -mt-6 mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-university-100/90 bg-gradient-to-r from-[#e7effd] via-[#f3f7ff] to-white px-6 py-4 sm:-mx-7 sm:-mt-7 sm:px-7">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-xs">
                <UserCheckIcon className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-base font-bold text-navy-950">
                  My Supervised Projects &amp; Reserved Teams
                </h3>
                <p className="text-xs text-slate-600">
                  Confirmed thesis/capstone appointments plus accepted teams awaiting coordinator confirmation
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {quota && (
                <FacultyQuotaBadge
                  availableSlots={quota.available_slots}
                  maxQuota={quota.max_supervision_quota}
                  confirmedLoad={quota.confirmed_load}
                  reservedLoad={quota.reserved_load}
                  usedSlots={quota.used_slots}
                  showBreakdown
                />
              )}
              <Link
                to="/faculty/projects"
                className="text-xs font-semibold text-university-600 transition hover:text-university-700 hover:underline"
              >
                View All Running Projects &rarr;
              </Link>
            </div>
          </div>

          {supLoading ? (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {[1, 2].map((slot) => (
                <div
                  key={slot}
                  className="animate-pulse rounded-xl border border-slate-200 bg-slate-50/75 p-5"
                >
                  <div className="flex gap-2">
                    <div className="h-5 w-28 rounded-full bg-slate-200" />
                    <div className="h-5 w-20 rounded bg-university-50" />
                  </div>
                  <div className="mt-3 h-4 w-3/4 rounded bg-slate-200" />
                  <div className="mt-2 h-3 w-1/2 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : supervisedProjects.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-university-200/80 bg-white/75 p-6 text-center text-sm text-slate-500">
              No active or reserved supervised student teams yet.
            </p>
          ) : (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {supervisedProjects.map((item) => (
                <article
                  key={item.id}
                  className="info-box-3d flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white/95 p-4 transition hover:border-university-300 sm:p-5"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          item.supervision_state === 'CONFIRMED'
                            ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                            : 'bg-sky-50 text-sky-800 ring-1 ring-sky-200'
                        }`}
                      >
                        {item.supervision_state === 'CONFIRMED'
                          ? 'Confirmed Supervisor'
                          : 'Awaiting Coordinator Approval'}
                      </span>
                      <span className="rounded-md bg-university-50 px-2 py-0.5 text-[11px] font-semibold text-university-700">
                        {item.project.project_type_display}
                      </span>
                      <ProjectLifecycleBadge
                        status={item.project.status}
                        label={item.project.status_display}
                      />
                    </div>

                    <h4 className="mt-2.5 text-sm font-bold text-charcoal sm:text-base">
                      {item.project.title}
                    </h4>
                    <p className="mt-1 text-xs text-slate-600">
                      Team:{' '}
                      <strong className="text-charcoal">{item.team.name}</strong>{' '}
                      &middot; {formatDepartmentLabel(item.project.department)}{' '}
                      &middot; {item.project.academic_term_name}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {item.team.members.map((m) => (
                        <Link
                          key={m.id}
                          to={`/students/${m.student.id}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-charcoal transition hover:border-university-300 hover:text-university-700"
                        >
                          <span>{m.student.full_name}</span>
                          <span className="font-mono text-[10px] text-slate-500">
                            ({m.student.student_id})
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>

                  {(item.confirmed_by_name ||
                    item.faculty_note ||
                    item.supervision_state === 'CONFIRMED' ||
                    (item.supervision_state === 'PENDING_COORDINATOR' &&
                      item.supervision_request_id)) && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 text-[11px] text-slate-500">
                      <span>
                        {item.confirmed_by_name
                          ? `Confirmed by ${item.confirmed_by_name}`
                          : item.faculty_note
                            ? `Your note: ${item.faculty_note}`
                            : 'Awaiting coordinator/admin or direct confirmation'}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {item.supervision_state === 'CONFIRMED' && (
                          <Link
                            to={`/projects/${item.project.id}/submissions`}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-university-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-university-700"
                          >
                            <FileTextIcon className="h-3.5 w-3.5" />
                            Open Workspace
                          </Link>
                        )}
                        {item.can_schedule_defense && (
                          <button
                            type="button"
                            onClick={() => {
                              setScheduleProject({
                                id: item.project.id,
                                title: item.project.title,
                                department: item.project.department,
                                project_type_display:
                                  item.project.project_type_display,
                                team: {
                                  id: item.team.id,
                                  name: item.team.name,
                                },
                              })
                              setScheduleModalOpen(true)
                            }}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
                          >
                            <CalendarIcon className="h-3.5 w-3.5" />
                            Schedule Defense
                          </button>
                        )}
                        {item.defense_session && (
                          <Link
                            to={`/defenses/${item.defense_session.id}/evaluate`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-university-200 bg-white px-3 py-1.5 text-xs font-semibold text-university-700 transition hover:bg-university-50"
                          >
                            View Defense
                          </Link>
                        )}
                        {item.supervision_state === 'PENDING_COORDINATOR' &&
                          item.supervision_request_id && (
                            <button
                              type="button"
                              disabled={
                                confirmingRequestId ===
                                item.supervision_request_id
                              }
                              onClick={() =>
                                void handleConfirmReservedProject(
                                  item.supervision_request_id!,
                                  item.project.title,
                                )
                              }
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                            >
                              <CheckCircleIcon className="h-3.5 w-3.5" />
                              {confirmingRequestId === item.supervision_request_id
                                ? 'Confirming...'
                                : 'Confirm Assignment'}
                            </button>
                          )}
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Pending Milestone Reviews Queue */}
        <section
          id="faculty-milestone-reviews"
          data-card-tier="parent"
          className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 p-6 sm:p-7"
        >
          <div className="-mx-6 -mt-6 mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-university-100/90 bg-gradient-to-r from-[#eaeeff] via-[#f4f6ff] to-white px-6 py-4 sm:-mx-7 sm:-mt-7 sm:px-7">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-university-700 text-white shadow-xs">
                <FileTextIcon className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-base font-bold text-navy-950">
                  Pending Milestone Reviews
                </h3>
                <p className="text-xs text-slate-600">
                  Submitted proposals, interim progress drafts, and final reports awaiting your review
                </p>
              </div>
            </div>
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700 tabular-nums ring-1 ring-indigo-200">
              {pendingReviews.length} Awaiting Review
            </span>
          </div>

          {supLoading ? (
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {[1, 2].map((slot) => (
                <div
                  key={slot}
                  className="h-28 animate-pulse rounded-xl border border-slate-200 bg-slate-50"
                />
              ))}
            </div>
          ) : pendingReviews.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-university-200/80 bg-white/75 p-6 text-center text-sm text-slate-500">
              All supervised team deliverables are up to date — no pending milestone reviews right now.
            </p>
          ) : (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {pendingReviews.map((rev) => (
                <article
                  key={rev.id}
                  data-card-tier="leaf"
                  className="info-box-3d flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white/95 p-4 transition hover:border-indigo-300 sm:p-5"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <MilestoneStageBadge
                        stageKind={rev.stage_kind}
                        label={rev.stage_kind_display}
                      />
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800 ring-1 ring-indigo-200">
                        Submitted
                      </span>
                      {rev.latest_version && (
                        <span className="rounded bg-white px-2 py-0.5 text-[11px] font-bold text-university-700 ring-1 ring-slate-200">
                          {rev.latest_version.version_label}
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-charcoal sm:text-base">
                      {rev.order}. {rev.title}
                    </h4>
                    <p className="text-xs text-slate-600">
                      <strong className="text-charcoal">{rev.project.title}</strong>{' '}
                      &middot; Team {rev.team_name}
                    </p>
                    {rev.latest_version && (
                      <p className="text-[11px] text-slate-500">
                        Latest upload:{' '}
                        <span className="font-medium text-charcoal">
                          {rev.latest_version.original_filename}
                        </span>{' '}
                        by {rev.latest_version.uploaded_by_name}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3">
                    {rev.latest_version ? (
                      <button
                        type="button"
                        disabled={downloadingVersionId === rev.latest_version.id}
                        onClick={() => {
                          const lv = rev.latest_version
                          if (!lv) return
                          setDownloadingVersionId(lv.id)
                          void downloadDocumentVersion(
                            lv.id,
                            lv.original_filename,
                          )
                            .catch((err: unknown) =>
                              setError(
                                err instanceof ApiError
                                  ? err.message
                                  : 'Unable to download submission file.',
                              ),
                            )
                            .finally(() => setDownloadingVersionId(null))
                        }}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-university-700 transition hover:bg-university-50 disabled:opacity-60"
                      >
                        <DownloadIcon className="h-3.5 w-3.5" />
                        {downloadingVersionId === rev.latest_version.id
                          ? 'Downloading...'
                          : 'Download File'}
                      </button>
                    ) : (
                      <span />
                    )}

                    <Link
                      to={`/projects/${rev.project.id}/submissions`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-university-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-university-700"
                    >
                      Review Submission
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* My Assigned Defense Panels */}
        {panelDefenses.length > 0 && (
          <section
            id="faculty-defense-panels"
            data-card-tier="parent"
            className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 p-6 sm:p-7"
          >
            <div className="-mx-6 -mt-6 mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-violet-100/90 bg-gradient-to-r from-[#f3ecff] via-[#f8f4ff] to-white px-6 py-4 sm:-mx-7 sm:-mt-7 sm:px-7">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-indigo-700 text-white shadow-xs">
                  <ShieldCheckIcon className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-navy-950">
                    My Assigned Defense Panels
                  </h3>
                  <p className="text-xs text-slate-600">
                    Defense sessions where you serve as a panel evaluator or chair
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-700 tabular-nums ring-1 ring-violet-200">
                {panelDefenses.length} Assigned
              </span>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {panelDefenses.map((d) => (
                <article
                  key={d.id}
                  data-card-tier="leaf"
                  className="info-box-3d flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white/95 p-4 transition hover:border-violet-300 sm:p-5"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ProjectLifecycleBadge
                        status={d.project.status}
                        label={d.status_display}
                      />
                      {d.my_panel_role && (
                        <span className="rounded bg-white px-2 py-0.5 text-[11px] font-bold text-university-700 ring-1 ring-slate-200">
                          {d.my_panel_role}
                        </span>
                      )}
                      <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                        {d.evaluations_submitted_count} / {d.panel_members_count} submitted
                      </span>
                    </div>
                    <h4 className="mt-2 text-sm font-bold text-charcoal sm:text-base">
                      {d.project.title}
                    </h4>
                    <p className="mt-1 text-xs text-slate-600">
                      Team:{' '}
                      <strong className="text-charcoal">
                        {d.project.team.name}
                      </strong>{' '}
                      &middot; {formatDepartmentLabel(d.project.department)}
                    </p>
                    <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                      <CalendarIcon className="h-3.5 w-3.5 text-slate-400" />
                      <span>
                        {new Date(d.scheduled_at).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </span>
                      <span>&middot;</span>
                      <span>{d.location_or_link}</span>
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-3">
                    <span
                      className={`text-xs font-semibold ${
                        d.my_evaluation ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {d.my_evaluation
                        ? 'Your evaluation submitted'
                        : 'Pending your evaluation'}
                    </span>
                    <Link
                      to={`/defenses/${d.id}/evaluate`}
                      className="inline-flex items-center rounded-lg bg-university-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-university-700"
                    >
                      Open Evaluation Chamber
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        <div id="faculty-supervision-inbox">
          <FacultySupervisionInbox
            requests={supervisionRequests}
            quota={quota}
            loading={supLoading}
            onResponded={(updatedReq, updatedQuota) => {
              setSupervisionRequests((prev) =>
                prev.map((item) => (item.id === updatedReq.id ? updatedReq : item)),
              )
              if (updatedQuota) {
                setQuota(updatedQuota)
              }
              setReloadNonce((n) => n + 1)
            }}
          />
        </div>

        <ContactAndSocialCard
          email={user?.email}
          whatsappNumber={profile?.whatsapp_number}
          socialLinks={profile?.social_links}
          editHref="/profile/edit"
        />

        <FacultyAcademicSections
          researchInterests={profile?.research_interests ?? []}
          achievements={profile?.achievements ?? []}
          education={profile?.education ?? []}
          verifiedCertificates={profile?.verified_certificates ?? []}
          editHref="/profile/edit"
        />
      </div>

      <ScheduleDefenseModal
        open={scheduleModalOpen}
        initialProject={scheduleProject}
        onClose={() => setScheduleModalOpen(false)}
        onSuccess={(saved) => {
          setScheduleModalOpen(false)
          setActionBanner(
            `Final defense scheduled for "${saved.project.title}". Notifications delivered.`,
          )
          setReloadNonce((n) => n + 1)
        }}
      />
    </DashboardLayout>
  )
}
