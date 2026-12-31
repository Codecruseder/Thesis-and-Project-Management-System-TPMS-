import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { fetchFacultyDetail } from '../../api/auth'
import { ApiError } from '../../api/client'
import { fetchMyProject } from '../../api/projects'
import { DashboardLayout } from '../../components/DashboardLayout'
import { ContactAndSocialCard } from '../../components/ContactAndSocialCard'
import { UserAvatar } from '../../components/UserAvatar'
import { FacultyAcademicSections } from '../../components/faculty/FacultyAcademicSections'
import { FacultyQuotaBadge } from '../../components/projects/ProjectStatusBadge'
import { QuotaProgressBar } from '../../components/projects/QuotaProgressBar'
import { RequestSupervisionModal } from '../../components/projects/RequestSupervisionModal'
import {
  ArrowLeftIcon,
  BookOpenIcon,
  BuildingIcon,
  MailIcon,
  UsersIcon,
} from '../../components/icons'
import { getNavItemsForRole } from '../../constants/navForRole'
import { useAuth } from '../../context/useAuth'
import type { FacultyDirectoryMember } from '../../types/auth'
import type { ProjectDetail } from '../../types/project'
import { formatDepartmentLabel, formatTitleCase } from '../../utils/profile'

export function FacultyDetailPage() {
  const { user } = useAuth()
  const { id } = useParams<{ id: string }>()
  const numericId = Number(id)
  const navItems = getNavItemsForRole(user?.role)
  const isStudent = user?.role === 'STUDENT'

  const [faculty, setFaculty] = useState<FacultyDirectoryMember | null>(null)
  const [myProject, setMyProject] = useState<ProjectDetail | null>(null)
  const [projectLoadError, setProjectLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showRequestModal, setShowRequestModal] = useState(false)
  const [requestNotice, setRequestNotice] = useState<string | null>(null)
  const [requestSuccess, setRequestSuccess] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  useEffect(() => {
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return
    }
    const controller = new AbortController()
    const projectPromise = isStudent
      ? fetchMyProject(controller.signal)
          .then((res) => ({ data: res, error: null as string | null }))
          .catch((err: unknown) => {
            if (err instanceof DOMException && err.name === 'AbortError') {
              return { data: null, error: null as string | null }
            }
            return {
              data: null,
              error:
                err instanceof ApiError
                  ? err.message
                  : 'Unable to check your team/project eligibility right now.',
            }
          })
      : Promise.resolve({ data: null, error: null as string | null })

    Promise.all([
      fetchFacultyDetail(numericId, controller.signal),
      projectPromise,
    ])
      .then(([member, projResult]) => {
        if (controller.signal.aborted) return
        setFaculty(member)
        setMyProject(projResult.data?.project ?? null)
        setProjectLoadError(projResult.error)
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
  }, [isStudent, numericId, reloadNonce])

  const invalidId = !Number.isInteger(numericId) || numericId <= 0
  const facultyOpenSlots =
    faculty?.available_slots ?? faculty?.max_supervision_quota ?? 5
  const isTeamLeader = Boolean(
    myProject?.team.members.some(
      (m) => m.role === 'LEADER' && m.student.user_id === user?.id,
    ),
  )
  const existingOpenRequest =
    myProject?.supervision_requests.find(
      (r) =>
        r.faculty.id === faculty?.id &&
        (r.status === 'PENDING_FACULTY' || r.status === 'FACULTY_ACCEPTED'),
    ) ?? null

  const projectAllowsRequest = Boolean(
    myProject &&
      (myProject.status === 'TOPIC_PROPOSED' ||
        myProject.status === 'SUPERVISION_PENDING'),
  )

  let supervisionPrompt = ''
  let canRequestSupervision = false
  if (!isStudent) {
    supervisionPrompt = 'Sign in as a Student Team Leader to submit a supervision request.'
  } else if (projectLoadError) {
    supervisionPrompt = projectLoadError
  } else if (!myProject) {
    supervisionPrompt =
      'Form a team and initialize a Capstone or Thesis Project under My Team before requesting supervision.'
  } else if (myProject.active_assignment) {
    supervisionPrompt = `Your project "${myProject.title}" already has assigned supervisor ${myProject.active_assignment.faculty.full_name}.`
  } else if (!projectAllowsRequest) {
    supervisionPrompt = `Supervision requests cannot be sent while your project is in "${myProject.status_display}" status.`
  } else if (!isTeamLeader) {
    supervisionPrompt =
      'Only your Team Leader can send formal supervision requests for your initialized project.'
  } else if (existingOpenRequest) {
    supervisionPrompt = `Supervision request already submitted (${existingOpenRequest.status_display}).`
  } else if (facultyOpenSlots <= 0) {
    supervisionPrompt = `${faculty?.full_name ?? 'This faculty member'} currently has 0 open supervision slots.`
  } else {
    supervisionPrompt = `Submit a supervision request for "${myProject.title}" (${myProject.project_type_display}).`
    canRequestSupervision = true
  }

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

        {requestSuccess && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-sm font-medium text-emerald-900"
          >
            {requestSuccess}
          </div>
        )}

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
            <section
              data-card-tier="parent"
              className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white"
            >
              <div className="hero-banner-cobalt px-6 py-8 text-white sm:px-8 sm:py-9">
                <div className="flex flex-col-reverse gap-6 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-2">
                    <span className="inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide text-university-50 uppercase ring-1 ring-white/20">
                      {formatTitleCase(faculty.designation) || 'Faculty Member'}
                    </span>
                    <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                      {faculty.full_name}
                    </h2>
                    <p className="flex items-center gap-2 text-sm text-white/90">
                      <BuildingIcon className="h-4 w-4 shrink-0 text-university-100" />
                      <span>
                        {formatDepartmentLabel(faculty.department) ||
                          'Department not specified'}
                      </span>
                    </p>
                  </div>

                  <div className="flex justify-start sm:justify-end">
                    <UserAvatar
                      src={faculty.profile_picture}
                      firstName={faculty.first_name}
                      lastName={faculty.last_name}
                      fullName={faculty.full_name}
                      email={faculty.email}
                      size="2xl"
                      shape="rounded"
                      tone="soft"
                      className="border-4 border-white/90 shadow-lg"
                    />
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

              <div className="space-y-4 p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-base font-semibold text-charcoal">
                    Academic Biography
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <FacultyQuotaBadge
                      availableSlots={faculty.available_slots}
                      maxQuota={faculty.max_supervision_quota}
                      confirmedLoad={faculty.confirmed_load}
                      reservedLoad={faculty.reserved_load}
                      usedSlots={faculty.used_slots}
                      showBreakdown
                    />
                    <span className="rounded-lg bg-university-50 px-3 py-1 text-university-700 tabular-nums">
                      {faculty.completed_theses_count ?? 0} Completed Theses
                    </span>
                    <span className="rounded-lg bg-emerald-50 px-3 py-1 text-emerald-700 tabular-nums">
                      {faculty.supervised_students_count ?? 0} Students Supervised
                    </span>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/75 bg-slate-50/75 px-4 py-3 ring-1 ring-slate-900/5">
                  <QuotaProgressBar
                    confirmed={faculty.confirmed_load ?? 0}
                    reserved={faculty.reserved_load ?? 0}
                    max={faculty.max_supervision_quota ?? 5}
                    showLegend
                  />
                </div>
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
            </section>

            {/* Direct Contact (WhatsApp & Social Links) */}
            <ContactAndSocialCard
              email={faculty.email}
              whatsappNumber={faculty.whatsapp_number}
              socialLinks={faculty.social_links}
              editHref={user?.id === faculty.user_id ? '/profile/edit' : undefined}
            />

            {/* Research Interests (top-down boxed list), Education, Achievements & Verified Certificates */}
            <FacultyAcademicSections
              researchInterests={faculty.research_interests ?? []}
              achievements={faculty.achievements ?? []}
              education={faculty.education ?? []}
              verifiedCertificates={faculty.verified_certificates ?? []}
              editHref={user?.id === faculty.user_id ? '/profile/edit' : undefined}
            />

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

            {/* Supervision Request Action Card (Student Team Leaders only) */}
            {isStudent && (
              <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-charcoal">
                      Request Academic Supervision
                    </h3>
                    <FacultyQuotaBadge
                      availableSlots={faculty.available_slots}
                      maxQuota={faculty.max_supervision_quota}
                      confirmedLoad={faculty.confirmed_load}
                      reservedLoad={faculty.reserved_load}
                      usedSlots={faculty.used_slots}
                      showBreakdown
                    />
                  </div>
                  <p className="text-xs text-slate-600">{supervisionPrompt}</p>
                  {requestNotice && (
                    <div
                      role="alert"
                      className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900"
                    >
                      {requestNotice}
                    </div>
                  )}
                  {requestSuccess && (
                    <p
                      role="status"
                      className="pt-1 text-xs font-semibold text-emerald-700"
                    >
                      {requestSuccess}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    {!myProject && !projectLoadError && (
                      <Link
                        to="/team"
                        className="inline-block text-xs font-semibold text-university-600 hover:underline"
                      >
                        Go to My Team &rarr;
                      </Link>
                    )}
                    {projectLoadError && (
                      <button
                        type="button"
                        onClick={() => {
                          setLoading(true)
                          setReloadNonce((n) => n + 1)
                        }}
                        className="cursor-pointer text-xs font-semibold text-university-600 hover:underline"
                      >
                        Retry loading project status
                      </button>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  aria-disabled={!canRequestSupervision}
                  title={!canRequestSupervision ? supervisionPrompt : undefined}
                  onClick={() => {
                    setRequestSuccess(null)
                    if (!canRequestSupervision) {
                      setRequestNotice(supervisionPrompt)
                      return
                    }
                    setRequestNotice(null)
                    setShowRequestModal(true)
                  }}
                  className={
                    canRequestSupervision
                      ? 'cursor-pointer rounded-xl bg-university-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700'
                      : 'cursor-pointer rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 transition hover:bg-amber-100'
                  }
                >
                  {existingOpenRequest
                    ? existingOpenRequest.status_display
                    : 'Request Supervision'}
                </button>
              </section>
            )}
          </div>
        )}
      </div>

      {showRequestModal && faculty && myProject && (
        <RequestSupervisionModal
          project={myProject}
          faculty={faculty}
          onClose={() => setShowRequestModal(false)}
          onSubmitted={({ project }) => {
            setMyProject(project)
            setShowRequestModal(false)
            setRequestNotice(null)
            setRequestSuccess(
              `Supervision request sent to ${faculty.full_name} for "${project.title}".`,
            )
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
        />
      )}
    </DashboardLayout>
  )
}
