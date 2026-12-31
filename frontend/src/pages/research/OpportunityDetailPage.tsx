import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApiError } from '../../api/client'
import { fetchMyProject } from '../../api/projects'
import {
  fetchOpportunityDetail,
  fetchReceivedApplications,
} from '../../api/research'
import { ContactAndSocialCard } from '../../components/ContactAndSocialCard'
import { DashboardLayout } from '../../components/DashboardLayout'
import { UserAvatar } from '../../components/UserAvatar'
import {
  ArrowLeftIcon,
  BuildingIcon,
  GraduationCapIcon,
  MailIcon,
  PencilIcon,
  TrashIcon,
  UsersIcon,
} from '../../components/icons'
import { FacultyQuotaBadge } from '../../components/projects/ProjectStatusBadge'
import { RequestSupervisionModal } from '../../components/projects/RequestSupervisionModal'
import { OpportunityApplyModal } from '../../components/research/OpportunityApplyModal'
import {
  OpportunityDeleteConfirmModal,
  OpportunityFormModal,
} from '../../components/research/OpportunityModals'
import { ReceivedApplicationsPanel } from '../../components/research/ReceivedApplicationsPanel'
import { getNavItemsForRole } from '../../constants/navForRole'
import { useAuth } from '../../context/useAuth'
import type {
  OpportunityApplication,
  ResearchOpportunity,
} from '../../types/auth'
import type { ProjectDetail } from '../../types/project'
import { extractSemesterNumber, isEligibleForThesis } from '../../utils/profile'

export function OpportunityDetailPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const numericId = Number(id)
  const invalidId = !Number.isInteger(numericId) || numericId <= 0
  const isFaculty = user?.role === 'FACULTY'
  const isStudent = user?.role === 'STUDENT'
  const isAdmin = user?.role === 'ADMIN'
  const navItems = getNavItemsForRole(user?.role)

  const [opportunity, setOpportunity] = useState<ResearchOpportunity | null>(
    null,
  )
  const [myProject, setMyProject] = useState<ProjectDetail | null>(null)
  const [receivedApps, setReceivedApps] = useState<OpportunityApplication[]>([])
  const [loading, setLoading] = useState(!invalidId)
  const [error, setError] = useState<string | null>(null)
  const [showApplyModal, setShowApplyModal] = useState(false)
  const [showSupervisionModal, setShowSupervisionModal] = useState(false)
  const [supervisionNotice, setSupervisionNotice] = useState<string | null>(null)
  const [showEditModal, setShowEditModal] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  useEffect(() => {
    if (invalidId) return
    const controller = new AbortController()
    const canOwnApplications = isStudent || isFaculty
    Promise.all([
      fetchOpportunityDetail(numericId, controller.signal),
      isStudent
        ? fetchMyProject(controller.signal).catch(() => null)
        : Promise.resolve(null),
      canOwnApplications
        ? fetchReceivedApplications(numericId, controller.signal).catch(
            () => [],
          )
        : Promise.resolve([]),
    ])
      .then(([item, projRes, apps]) => {
        setOpportunity(item)
        setMyProject(projRes?.project ?? null)
        setReceivedApps(apps)
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        if (err instanceof ApiError && err.status === 404) {
          setError('Research opportunity not found or is currently closed.')
        } else {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load research opportunity.',
          )
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [invalidId, isFaculty, isStudent, numericId, reloadNonce])

  const isStudentPost = opportunity?.poster_role === 'STUDENT'
  const isOwnStudentPost =
    isStudent && isStudentPost && opportunity?.student?.user_id === user?.id
  const isOwnFacultyPost =
    isFaculty &&
    !isStudentPost &&
    opportunity?.poster?.user_id === user?.id
  const isOwner = Boolean(isOwnStudentPost || isOwnFacultyPost)
  const facultyAuthor = opportunity?.faculty ?? null
  const studentAuthor = opportunity?.student ?? null
  const authorName =
    opportunity?.poster?.full_name ??
    facultyAuthor?.full_name ??
    studentAuthor?.full_name ??
    'TPMS Member'
  const authorEmail =
    opportunity?.poster?.email ??
    facultyAuthor?.email ??
    studentAuthor?.email ??
    ''
  const authorWhatsapp =
    opportunity?.poster?.whatsapp_number ??
    facultyAuthor?.whatsapp_number ??
    studentAuthor?.whatsapp_number ??
    ''
  const authorSocials =
    opportunity?.poster?.social_links ??
    facultyAuthor?.social_links ??
    studentAuthor?.social_links ??
    {}
  const authorAvatar =
    opportunity?.poster?.profile_picture ??
    facultyAuthor?.profile_picture ??
    studentAuthor?.profile_picture ??
    null
  const authorDepartment =
    opportunity?.poster?.department ??
    facultyAuthor?.department ??
    studentAuthor?.department ??
    'Department not specified'

  const studentBatch = user?.student_profile?.batch_or_semester ?? ''
  const parsedSemester = extractSemesterNumber(studentBatch)
  const thesisEligible = isEligibleForThesis(studentBatch)

  const facultyOpenSlots =
    facultyAuthor?.available_slots ?? facultyAuthor?.max_supervision_quota ?? 5
  const isTeamLeader = Boolean(
    myProject?.team.members.some(
      (m) => m.role === 'LEADER' && m.student.user_id === user?.id,
    ),
  )
  const existingFacultyRequest =
    !isStudentPost && facultyAuthor
      ? (myProject?.supervision_requests.find(
          (r) =>
            r.faculty.id === facultyAuthor.id &&
            (r.status === 'PENDING_FACULTY' || r.status === 'FACULTY_ACCEPTED'),
        ) ?? null)
      : null

  const projectAllowsRequest = Boolean(
    myProject &&
      (myProject.status === 'TOPIC_PROPOSED' ||
        myProject.status === 'SUPERVISION_PENDING'),
  )

  let supervisionHint = ''
  let canRequestSupervision = false
  if (isStudent && !isStudentPost && facultyAuthor) {
    if (!myProject) {
      supervisionHint =
        'Form a team and initialize a Project under My Team to formally request team supervision.'
    } else if (myProject.active_assignment) {
      supervisionHint = `Project already assigned to ${myProject.active_assignment.faculty.full_name}.`
    } else if (!projectAllowsRequest) {
      supervisionHint = `Supervision requests cannot be sent while your project is in "${myProject.status_display}" status.`
    } else if (!isTeamLeader) {
      supervisionHint = 'Only your Team Leader can submit a supervision request.'
    } else if (existingFacultyRequest) {
      supervisionHint = `Request already sent (${existingFacultyRequest.status_display}).`
    } else if (facultyOpenSlots <= 0) {
      supervisionHint = `${facultyAuthor.full_name} has 0 open supervision slots this term.`
    } else {
      supervisionHint = `Pitch your formed team project "${myProject.title}" to ${facultyAuthor.full_name} for this topic.`
      canRequestSupervision = true
    }
  }

  return (
    <DashboardLayout
      pageTitle={opportunity ? opportunity.title : 'Research Opportunity'}
      breadcrumb="Research Opportunities / Details"
      navItems={navItems}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/opportunities"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-charcoal shadow-2xs transition hover:bg-university-50 hover:text-university-600"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            Back to Research Opportunities
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            {isFaculty && (
              <Link
                to="/faculty/opportunities"
                className="inline-flex items-center gap-2 rounded-lg border border-university-200 bg-university-50 px-3.5 py-2 text-xs font-semibold text-university-700 transition hover:bg-university-100"
              >
                Manage My Opportunities
              </Link>
            )}
            {isAdmin && opportunity && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSuccessMessage(null)
                    setShowEditModal(true)
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-charcoal transition hover:bg-university-50 hover:text-university-700"
                >
                  <PencilIcon className="h-3.5 w-3.5" />
                  Edit Opportunity
                </button>
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  Delete Opportunity
                </button>
              </>
            )}
          </div>
        </div>

        {successMessage && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-sm text-emerald-900"
          >
            {successMessage}
          </div>
        )}

        {!invalidId && loading && (
          <div className="animate-pulse rounded-2xl border border-slate-200 bg-white p-8 shadow-2xs">
            <div className="h-6 w-2/3 rounded bg-slate-200" />
            <div className="mt-4 space-y-2">
              <div className="h-3 w-full rounded bg-slate-100" />
              <div className="h-3 w-5/6 rounded bg-slate-100" />
            </div>
          </div>
        )}

        {(invalidId || (!loading && error)) && (
          <section className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-2xs">
            <h2 className="text-lg font-bold text-charcoal">
              {invalidId
                ? 'Invalid opportunity URL'
                : 'Opportunity unavailable'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              {invalidId
                ? 'The requested research opportunity ID is not valid.'
                : error}
            </p>
            <Link
              to="/opportunities"
              className="mt-5 inline-flex rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-university-700"
            >
              Return to Research Opportunities
            </Link>
          </section>
        )}

        {!invalidId && !loading && !error && opportunity && (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Main Opportunity Content */}
            <div className="space-y-6 lg:col-span-8">
              <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
                <div className="bg-gradient-to-r from-navy-950 via-navy-900 to-university-600 px-6 py-7 text-white sm:px-8">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="rounded-md bg-white/15 px-2.5 py-1 text-xs font-semibold text-university-50">
                      {opportunity.research_area}
                    </span>
                    <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-white">
                      {isStudentPost ? 'Student Post' : 'Faculty Post'}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        opportunity.status === 'OPEN'
                          ? 'bg-emerald-400/20 text-emerald-100'
                          : 'bg-slate-200/20 text-white'
                      }`}
                    >
                      {opportunity.status_display}
                    </span>
                  </div>
                  <h2 className="mt-3 text-2xl font-bold text-white sm:text-3xl">
                    {opportunity.title}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 bg-cool-grey/70 px-6 py-3.5 text-xs text-slate-600 sm:px-8">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-charcoal">
                    <UsersIcon className="h-4 w-4 text-university-600" />
                    Maximum Team Capacity: {opportunity.max_teams}{' '}
                    {opportunity.max_teams === 1 ? 'team' : 'teams'}
                  </span>
                  <span>
                    Published{' '}
                    {new Date(opportunity.created_at).toLocaleDateString(
                      undefined,
                      { year: 'numeric', month: 'short', day: 'numeric' },
                    )}
                  </span>
                </div>

                <div className="space-y-6 p-6 sm:p-8">
                  <div>
                    <h3 className="text-base font-semibold text-charcoal">
                      Project Description
                    </h3>
                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                      {opportunity.description}
                    </p>
                  </div>

                  <div className="border-t border-slate-100 pt-5">
                    <h3 className="text-base font-semibold text-charcoal">
                      Required Skills
                    </h3>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {opportunity.required_skills.map((skill) => (
                        <span
                          key={skill}
                          className="rounded-lg bg-university-50 px-3 py-1.5 text-xs font-semibold text-university-600"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </section>

              {/* Live Research Application Section (for non-owner students) */}
              {isStudent && !isOwnStudentPost && (
                <section className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-charcoal">
                        Submit Application
                      </h3>
                      {opportunity.my_application ? (
                        <p className="text-xs text-slate-600">
                          You submitted a{' '}
                          <strong>
                            {opportunity.my_application.application_type_display}
                          </strong>{' '}
                          application. Status:{' '}
                          <span className="font-bold text-university-700">
                            {opportunity.my_application.status_display}
                          </span>
                          .
                        </p>
                      ) : (
                        <p className="text-xs text-slate-500">
                          {thesisEligible
                            ? `Semester ${parsedSemester}th verified: eligible to apply for Thesis or Project / Capstone.`
                            : `Current semester (${studentBatch || 'unset'}): Project / Capstone applications open; Thesis applications require 9th semester or above.`}
                        </p>
                      )}
                    </div>

                    {!opportunity.my_application &&
                      opportunity.status === 'OPEN' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSuccessMessage(null)
                            setShowApplyModal(true)
                          }}
                          className="cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-university-700"
                        >
                          Apply Now
                        </button>
                      )}

                    {opportunity.my_application && (
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          opportunity.my_application.status === 'ACCEPTED'
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                            : opportunity.my_application.status === 'REJECTED'
                              ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                              : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                        }`}
                      >
                        Applied · {opportunity.my_application.status_display}
                      </span>
                    )}
                  </div>
                </section>
              )}

              {/* Direct Incoming Applications Review for the Opportunity Owner (Student or Faculty) */}
              {isOwner && (
                <ReceivedApplicationsPanel
                  applications={receivedApps}
                  loading={loading}
                  onResponded={(updated, result) => {
                    setReceivedApps((prev) =>
                      prev.map((a) => (a.id === updated.id ? updated : a)),
                    )
                    if (updated.status === 'ACCEPTED') {
                      if (result?.supervision_request?.status === 'COORDINATOR_CONFIRMED') {
                        setSuccessMessage(
                          `Approved & confirmed supervision for ${updated.applicant.full_name} immediately!`,
                        )
                      } else if (result?.team_invite_note) {
                        setSuccessMessage(
                          `Accepted ${updated.applicant.full_name}'s application. ${result.team_invite_note}`,
                        )
                      } else {
                        setSuccessMessage(
                          `Accepted ${updated.applicant.full_name}'s application and notified them.`,
                        )
                      }
                    } else {
                      setSuccessMessage(
                        `Marked ${updated.applicant.full_name}'s application as ${updated.status_display}.`,
                      )
                    }
                    setReloadNonce((n) => n + 1)
                  }}
                />
              )}

              {/* Faculty Topic Team Supervision Request Card */}
              {isStudent && !isStudentPost && facultyAuthor && (
                <section className="rounded-xl border border-university-200/80 bg-white p-6 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-charcoal">
                          Request Team Supervision for This Topic
                        </h3>
                        <FacultyQuotaBadge
                          availableSlots={facultyAuthor.available_slots}
                          maxQuota={facultyAuthor.max_supervision_quota}
                          confirmedLoad={facultyAuthor.confirmed_load}
                          reservedLoad={facultyAuthor.reserved_load}
                          usedSlots={facultyAuthor.used_slots}
                          showBreakdown
                        />
                      </div>
                      <p className="text-xs text-slate-600">{supervisionHint}</p>
                      {supervisionNotice && (
                        <div
                          role="alert"
                          className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900"
                        >
                          {supervisionNotice}
                        </div>
                      )}
                      {!myProject && (
                        <Link
                          to="/team"
                          className="inline-block pt-1 text-xs font-semibold text-university-600 hover:underline"
                        >
                          Go to My Team &rarr;
                        </Link>
                      )}
                    </div>

                    <button
                      type="button"
                      aria-disabled={!canRequestSupervision}
                      title={!canRequestSupervision ? supervisionHint : undefined}
                      onClick={() => {
                        setSuccessMessage(null)
                        if (!canRequestSupervision) {
                          setSupervisionNotice(supervisionHint)
                          return
                        }
                        setSupervisionNotice(null)
                        setShowSupervisionModal(true)
                      }}
                      className={
                        canRequestSupervision
                          ? 'cursor-pointer rounded-lg bg-navy-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-navy-900'
                          : 'cursor-pointer rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100'
                      }
                    >
                      {existingFacultyRequest
                        ? existingFacultyRequest.status_display
                        : 'Request Supervision'}
                    </button>
                  </div>
                </section>
              )}

              {/* Author WhatsApp & Social Contact Card */}
              <ContactAndSocialCard
                email={authorEmail}
                whatsappNumber={authorWhatsapp}
                socialLinks={authorSocials}
                compact
              />
            </div>

            {/* Publishing Author Sidebar Card */}
            <aside className="space-y-6 lg:col-span-4">
              <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
                <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
                  {isStudentPost ? 'Student Proposer' : 'Publishing Supervisor'}
                </p>
                <div className="mt-3 flex items-center gap-3.5">
                  <UserAvatar
                    src={authorAvatar}
                    fullName={authorName}
                    email={authorEmail}
                    size="lg"
                    shape="rounded"
                    tone="navy"
                  />
                  <div className="min-w-0">
                    <h3 className="truncate text-lg font-bold text-charcoal">
                      {!isStudentPost && facultyAuthor ? (
                        <Link
                          to={`/faculty/${facultyAuthor.id}`}
                          className="text-university-600 hover:underline"
                        >
                          {authorName}
                        </Link>
                      ) : studentAuthor ? (
                        <Link
                          to={`/students/${studentAuthor.id}`}
                          className="text-university-600 hover:underline"
                        >
                          {authorName}
                        </Link>
                      ) : (
                        authorName
                      )}
                    </h3>
                    <p className="truncate text-sm font-medium text-slate-700">
                      {isStudentPost
                        ? studentAuthor?.batch_or_semester
                          ? `Batch ${studentAuthor.batch_or_semester}`
                          : 'Student Researcher'
                        : facultyAuthor?.designation || 'Faculty Member'}
                    </p>
                  </div>
                </div>

                <dl className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-sm">
                  <div className="flex items-center gap-2.5 text-slate-600">
                    <BuildingIcon className="h-4 w-4 shrink-0 text-university-600" />
                    <span>{authorDepartment}</span>
                  </div>

                  {!isStudentPost && facultyAuthor && (
                    <div className="mt-2">
                      <FacultyQuotaBadge
                        availableSlots={facultyAuthor.available_slots}
                        maxQuota={facultyAuthor.max_supervision_quota}
                        confirmedLoad={facultyAuthor.confirmed_load}
                        reservedLoad={facultyAuthor.reserved_load}
                        usedSlots={facultyAuthor.used_slots}
                      />
                    </div>
                  )}

                  {isStudentPost && studentAuthor?.student_id && (
                    <div className="flex items-center gap-2.5 text-slate-600">
                      <GraduationCapIcon className="h-4 w-4 shrink-0 text-university-600" />
                      <span className="font-mono text-xs">
                        Student ID: {studentAuthor.student_id}
                      </span>
                    </div>
                  )}

                  {authorEmail && (
                    <div className="flex items-center gap-2.5 text-slate-600">
                      <MailIcon className="h-4 w-4 shrink-0 text-university-600" />
                      <a
                        href={`mailto:${authorEmail}`}
                        className="truncate text-university-600 hover:underline"
                      >
                        {authorEmail}
                      </a>
                    </div>
                  )}
                </dl>

                {!isStudentPost && facultyAuthor && (
                  <div className="mt-5">
                    <Link
                      to={`/faculty/${facultyAuthor.id}`}
                      className="inline-flex w-full items-center justify-center rounded-lg bg-navy-950 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-navy-900"
                    >
                      View Faculty Profile
                    </Link>
                  </div>
                )}

                {isStudentPost && studentAuthor && (
                  <div className="mt-5">
                    <Link
                      to={`/students/${studentAuthor.id}`}
                      className="inline-flex w-full items-center justify-center rounded-lg bg-navy-950 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-navy-900"
                    >
                      View Student Profile
                    </Link>
                  </div>
                )}
              </section>
            </aside>
          </div>
        )}
      </div>

      {showApplyModal && opportunity && (
        <OpportunityApplyModal
          opportunity={opportunity}
          onClose={() => setShowApplyModal(false)}
          onApplied={(created) => {
            setShowApplyModal(false)
            setSuccessMessage(
              `Submitted ${created.application_type_display} application successfully.`,
            )
            setReloadNonce((n) => n + 1)
          }}
        />
      )}
      {showSupervisionModal &&
        opportunity &&
        facultyAuthor &&
        myProject && (
          <RequestSupervisionModal
            project={myProject}
            faculty={facultyAuthor}
            opportunity={{ id: opportunity.id, title: opportunity.title }}
            onClose={() => setShowSupervisionModal(false)}
            onSubmitted={({ project }) => {
              setMyProject(project)
              setShowSupervisionModal(false)
              setSuccessMessage(
                `Supervision request sent to ${facultyAuthor.full_name} for "${opportunity.title}".`,
              )
            }}
          />
        )}
      {showEditModal && opportunity && (
        <OpportunityFormModal
          mode="edit"
          authorRole="ADMIN"
          initialOpportunity={opportunity}
          onClose={() => setShowEditModal(false)}
          onSaved={(updated) => {
            setShowEditModal(false)
            setOpportunity(updated)
            setSuccessMessage(`Updated "${updated.title}".`)
            setReloadNonce((n) => n + 1)
          }}
        />
      )}
      {showDeleteModal && opportunity && (
        <OpportunityDeleteConfirmModal
          opportunity={opportunity}
          onClose={() => setShowDeleteModal(false)}
          onDeleted={() => {
            setShowDeleteModal(false)
            navigate('/opportunities', { replace: true })
          }}
        />
      )}
    </DashboardLayout>
  )
}
