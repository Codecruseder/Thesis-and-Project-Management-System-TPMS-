import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { NOTIFICATIONS_REFRESH_EVENT } from '../../api/auth'
import { ApiError } from '../../api/client'
import {
  downloadDocumentVersion,
  evaluateDefenseSession,
  fetchDefenseDetail,
  finalizeDefenseSession,
} from '../../api/projects'
import { DashboardLayout } from '../../components/DashboardLayout'
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileTextIcon,
  ShieldCheckIcon,
} from '../../components/icons'
import { ProjectGradesBreakdownCard } from '../../components/projects/ProjectGradesBreakdownCard'
import { ProjectLifecycleBadge } from '../../components/projects/ProjectStatusBadge'
import { RubricGradingForm } from '../../components/projects/RubricGradingForm'
import { getNavItemsForRole } from '../../constants/navForRole'
import { useAuth } from '../../context/useAuth'
import { ROLE_DASHBOARD_PATHS } from '../../types/auth'
import type {
  DefenseDetailResponse,
  EvaluationScoreInput,
} from '../../types/project'
import { formatDepartmentLabel } from '../../utils/profile'

export function DefenseEvaluationPage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const defenseId = Number(id)
  const invalidId = !Number.isInteger(defenseId) || defenseId <= 0

  const [detail, setDetail] = useState<DefenseDetailResponse | null>(null)
  const [loading, setLoading] = useState(!invalidId)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [submittingEval, setSubmittingEval] = useState(false)
  const [finalizing, setFinalizing] = useState(false)
  const [downloadingId, setDownloadingId] = useState<number | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  useEffect(() => {
    if (invalidId) return
    const controller = new AbortController()
    fetchDefenseDetail(defenseId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setDetail(res)
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load defense evaluation chamber.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    const handleRefresh = () => setReloadNonce((n) => n + 1)
    window.addEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
    return () => {
      controller.abort()
      window.removeEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
    }
  }, [defenseId, invalidId, reloadNonce])

  const backPath =
    user?.role === 'FACULTY'
      ? '/faculty/defenses'
      : user?.role === 'ADMIN'
        ? '/admin/defenses'
        : user?.role === 'COORDINATOR'
          ? '/coordinator/defenses'
          : user
            ? ROLE_DASHBOARD_PATHS[user.role]
            : '/'
  const backLabel =
    user?.role === 'DEFENSE_PANEL'
      ? 'Back to Defense Panel Portal'
      : user?.role === 'FACULTY' || user?.role === 'ADMIN' || user?.role === 'COORDINATOR'
        ? 'Back to Defense Schedule'
        : 'Back to Dashboard'

  const handleEvaluationSubmit = async (payload: {
    overall_comments: string
    scores: EvaluationScoreInput[]
  }) => {
    if (!detail) return
    setError(null)
    setBanner(null)
    setSubmittingEval(true)
    try {
      await evaluateDefenseSession(detail.defense.id, payload)
      setBanner('Your defense rubric evaluation has been recorded.')
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to submit defense evaluation.',
      )
    } finally {
      setSubmittingEval(false)
    }
  }

  const handleFinalize = async () => {
    if (!detail) return
    setError(null)
    setBanner(null)
    setFinalizing(true)
    try {
      await finalizeDefenseSession(detail.defense.id)
      setBanner(
        'Defense finalized, semester grades published, and project marked Completed!',
      )
      setReloadNonce((n) => n + 1)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to finalize defense session.',
      )
    } finally {
      setFinalizing(false)
    }
  }

  const handleDownload = async (versionId: number, filename: string) => {
    setError(null)
    setDownloadingId(versionId)
    try {
      await downloadDocumentVersion(versionId, filename)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to download deliverable.',
      )
    } finally {
      setDownloadingId(null)
    }
  }

  const defense = detail?.defense
  const isMeetingUrl = Boolean(
    defense?.location_or_link.trim().match(/^https?:\/\//i),
  )

  return (
    <DashboardLayout
      pageTitle="Defense Evaluation Chamber"
      breadcrumb="Defense Evaluation"
      navItems={getNavItemsForRole(user?.role)}
    >
      <div className="space-y-6">
        <div>
          <Link
            to={backPath}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-charcoal shadow-2xs transition hover:bg-university-50 hover:text-university-600"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            {backLabel}
          </Link>
        </div>

        {(invalidId || error) && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {invalidId ? 'Invalid defense session ID.' : error}
          </div>
        )}

        {banner && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
          >
            {banner}
          </div>
        )}

        {!invalidId && loading && (
          <div className="space-y-4">
            <div className="h-40 animate-pulse rounded-2xl bg-slate-200/75" />
            <div className="h-60 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          </div>
        )}

        {!loading && detail && defense && (
          <>
            {/* Defense Header Card */}
            <section className="hero-banner-cobalt overflow-hidden rounded-2xl p-6 text-white sm:p-8">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-white/15 px-2.5 py-0.5 text-xs font-bold text-white">
                      {defense.status_display}
                    </span>
                    <ProjectLifecycleBadge
                      status={defense.project.status}
                      label={defense.project.status_display}
                    />
                    {defense.my_panel_role && (
                      <span className="rounded-md bg-emerald-500/25 px-2.5 py-0.5 text-xs font-bold text-emerald-100 ring-1 ring-emerald-300/30">
                        Your Role: {defense.my_panel_role}
                      </span>
                    )}
                  </div>

                  <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                    {defense.project.title}
                  </h2>

                  <p className="text-xs text-white/85">
                    Team:{' '}
                    <strong className="text-white">
                      {defense.project.team.name}
                    </strong>{' '}
                    &middot; {formatDepartmentLabel(defense.project.department)}{' '}
                    &middot; Supervisor:{' '}
                    <strong className="text-white">
                      {defense.project.supervisor?.full_name ?? 'N/A'}
                    </strong>
                  </p>
                </div>

                <div className="shrink-0 space-y-1.5 rounded-xl bg-white/10 px-4 py-3 text-xs ring-1 ring-white/15 lg:min-w-64">
                  <p className="font-semibold text-university-50">
                    Defense Schedule
                  </p>
                  <p className="text-sm font-bold text-white">
                    {new Date(defense.scheduled_at).toLocaleString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </p>
                  <p className="text-university-50">
                    Location:{' '}
                    {isMeetingUrl ? (
                      <a
                        href={defense.location_or_link}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-white underline"
                      >
                        Open Meeting Link <ExternalLinkIcon className="h-3 w-3" />
                      </a>
                    ) : (
                      <strong className="text-white">
                        {defense.location_or_link}
                      </strong>
                    )}
                  </p>
                  <p className="pt-0.5 text-university-100 tabular-nums">
                    Panel Progress: {defense.evaluations_submitted_count} /{' '}
                    {defense.panel_members_count} submitted
                  </p>
                </div>
              </div>
            </section>

            {/* Deliverables & Panel Members Grid */}
            <div className="grid gap-6 lg:grid-cols-12">
              <section
                data-card-tier="parent"
                className="rounded-2xl border border-slate-200/85 bg-white p-6 lg:col-span-7"
              >
                <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-university-50 text-university-600">
                    <FileTextIcon className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-charcoal">
                      Submitted Project Deliverables
                    </h3>
                    <p className="text-xs text-slate-500">
                      Download final reports, theses, and milestone snapshots for panel inspection
                    </p>
                  </div>
                </div>

                {detail.document_versions.length === 0 ? (
                  <p className="mt-4 text-xs text-slate-500">
                    No document uploads recorded on this project yet.
                  </p>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {detail.document_versions.map((dv) => (
                      <div
                        key={dv.id}
                        data-card-tier="leaf"
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/85 bg-cool-grey/45 px-3.5 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-university-600 px-2 py-0.5 text-[11px] font-bold text-white">
                              {dv.version_label}
                            </span>
                            <span className="text-xs font-bold text-charcoal">
                              {dv.original_filename}
                            </span>
                            <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                              {dv.milestone_title}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Uploaded by {dv.uploaded_by_name} &middot;{' '}
                            {new Date(dv.created_at).toLocaleDateString()}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={downloadingId === dv.id}
                          onClick={() =>
                            void handleDownload(dv.id, dv.original_filename)
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-university-700 transition hover:bg-university-50 disabled:opacity-60"
                        >
                          <DownloadIcon className="h-3.5 w-3.5" />
                          {downloadingId === dv.id
                            ? 'Downloading...'
                            : 'Download'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section
                data-card-tier="parent"
                className="rounded-2xl border border-slate-200/85 bg-white p-6 lg:col-span-5"
              >
                <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-university-50 text-university-600">
                    <ShieldCheckIcon className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-charcoal">
                      Defense Panel Roster &amp; Status
                    </h3>
                    <p className="text-xs text-slate-500">
                      Team Roster: {defense.project.team.members.length} students
                    </p>
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  {defense.panel_members.map((pm) => (
                    <div
                      key={pm.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-cool-grey/45 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-bold text-charcoal">
                          {pm.full_name}{' '}
                          <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-university-700 ring-1 ring-slate-200">
                            {pm.panel_role_display}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {pm.evaluator_role_display}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          pm.has_submitted
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                            : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                        }`}
                      >
                        {pm.has_submitted ? 'Submitted' : 'Pending'}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Finalize Defense Action (Panel Chair, Coordinator, or Admin) */}
                {detail.can_finalize && (
                  <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                    <p className="text-xs font-bold text-charcoal">
                      Finalize Defense &amp; Publish Semester Grades
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600">
                      {defense.evaluations_submitted_count === 0
                        ? 'At least one panelist must submit rubric scores before finalizing.'
                        : defense.evaluations_submitted_count <
                            defense.panel_members_count
                          ? `Warning: Only ${defense.evaluations_submitted_count} of ${defense.panel_members_count} panelists have submitted scores.`
                          : 'All assigned panelists have submitted evaluations. Ready to complete this project.'}
                    </p>
                    <button
                      type="button"
                      disabled={
                        finalizing || defense.evaluations_submitted_count === 0
                      }
                      onClick={() => void handleFinalize()}
                      className="mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <CheckCircleIcon className="h-4 w-4" />
                      {finalizing
                        ? 'Finalizing Project...'
                        : 'Finalize Defense & Publish Grades'}
                    </button>
                  </div>
                )}
              </section>
            </div>

            {/* Interactive Panelist Evaluation Sheet */}
            {defense.my_panel_role && defense.status !== 'COMPLETED' && (
              <section
                data-card-tier="parent"
                className="rounded-2xl border border-slate-200/85 bg-white p-6"
              >
                <div className="border-b border-slate-100 pb-4">
                  <h3 className="text-base font-bold text-charcoal sm:text-lg">
                    {defense.my_evaluation
                      ? 'Update Your Defense Rubric Evaluation'
                      : 'Record Your Defense Rubric Evaluation'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Score shared Team criteria once and Individual criteria separately for each presenting team member.
                  </p>
                </div>

                <div className="mt-4">
                  <RubricGradingForm
                    key={`def-${defense.id}-${defense.my_evaluation?.updated_at ?? 'new'}`}
                    rubric={defense.rubric}
                    teamMembers={defense.project.team.members}
                    existingEvaluation={defense.my_evaluation}
                    submitting={submittingEval}
                    submitLabel={
                      defense.my_evaluation
                        ? 'Update Defense Evaluation'
                        : 'Submit Defense Evaluation'
                    }
                    onSubmit={handleEvaluationSubmit}
                  />
                </div>
              </section>
            )}

            {/* Averaged Defense Panel Scores & Semester Grade Distribution */}
            <ProjectGradesBreakdownCard grades={detail.grades} />
          </>
        )}
      </div>
    </DashboardLayout>
  )
}
