import { useEffect, useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import {
  downloadDocumentVersion,
  evaluateMilestone,
  fetchRubrics,
  replyToMilestoneFeedback,
  reviewMilestone,
  submitMilestoneDocument,
} from '../../api/projects'
import type {
  EvaluationScoreInput,
  MilestoneFeedback,
  MilestoneFeedbackAction,
  ProjectDetail,
  ProjectGradesSummary,
  ProjectMilestone,
  Rubric,
} from '../../types/project'
import { formatDepartmentLabel } from '../../utils/profile'
import {
  AwardIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  DownloadIcon,
  FileTextIcon,
  LockIcon,
  MessageSquareIcon,
  UploadIcon,
} from '../icons'
import {
  FeedbackActionBadge,
  MilestoneStageBadge,
  MilestoneStatusBadge,
  ProjectLifecycleBadge,
} from './ProjectStatusBadge'
import { RubricGradingForm } from './RubricGradingForm'

const ALLOWED_EXTENSIONS = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.zip']
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function validateFileClient(file: File): string | null {
  const name = file.name.toLowerCase()
  const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext))
  if (!hasAllowedExt) {
    return `Unsupported file type. Allowed formats: ${ALLOWED_EXTENSIONS.join(', ')}.`
  }
  if (file.size <= 0) {
    return 'Selected file cannot be empty.'
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'File size exceeds the 20 MB limit.'
  }
  return null
}

function roleBadgeLabel(role: string): string {
  if (role === 'FACULTY') return 'Supervisor'
  if (role === 'COORDINATOR') return 'Coordinator'
  if (role === 'ADMIN') return 'Admin'
  if (role === 'DEFENSE_PANEL') return 'Panelist'
  return 'Student'
}

function countAllFeedback(entries: MilestoneFeedback[]): number {
  return entries.reduce(
    (sum, item) => sum + 1 + countAllFeedback(item.replies ?? []),
    0,
  )
}

interface ProjectMilestonesWorkspaceProps {
  project: ProjectDetail
  milestones: ProjectMilestone[]
  mode: 'student' | 'review'
  onProjectUpdated?: (project: ProjectDetail) => void
  onMilestoneUpdated?: (milestone: ProjectMilestone) => void
  onGradesUpdated?: (grades: ProjectGradesSummary) => void
}

export function ProjectMilestonesWorkspace({
  project,
  milestones,
  mode,
  onProjectUpdated,
  onMilestoneUpdated,
  onGradesUpdated,
}: ProjectMilestonesWorkspaceProps) {
  const [uploadMilestoneId, setUploadMilestoneId] = useState<number | null>(
    null,
  )
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [changeNotes, setChangeNotes] = useState('')
  const [uploadingId, setUploadingId] = useState<number | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const [reviewOpenId, setReviewOpenId] = useState<number | null>(null)
  const [reviewComment, setReviewComment] = useState('')
  const [reviewVersionId, setReviewVersionId] = useState<string>('')
  const [reviewingKey, setReviewingKey] = useState<string | null>(null)
  const [reviewError, setReviewError] = useState<string | null>(null)

  // Inline feedback reply state
  const [replyTarget, setReplyTarget] = useState<{
    milestoneId: number
    parentId: number | null
    authorName: string
  } | null>(null)
  const [replyText, setReplyText] = useState('')
  const [sendingReply, setSendingReply] = useState(false)
  const [quickReplyByMilestone, setQuickReplyByMilestone] = useState<
    Record<number, string>
  >({})
  const [quickReplySendingId, setQuickReplySendingId] = useState<number | null>(
    null,
  )

  // Milestone rubric grading state (review mode)
  const [milestoneRubrics, setMilestoneRubrics] = useState<Rubric[]>([])
  const [gradeOpenId, setGradeOpenId] = useState<number | null>(null)
  const [selectedRubricId, setSelectedRubricId] = useState<string>('')
  const [savingGradeId, setSavingGradeId] = useState<number | null>(null)
  const [gradeError, setGradeError] = useState<string | null>(null)

  const [downloadingId, setDownloadingId] = useState<number | null>(null)
  const [banner, setBanner] = useState<{
    type: 'success' | 'error'
    text: string
  } | null>(null)

  useEffect(() => {
    if (mode !== 'review') return
    const controller = new AbortController()
    fetchRubrics(
      {
        rubric_type: 'MILESTONE',
        project_id: project.id,
        include_inactive: false,
      },
      controller.signal,
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          setMilestoneRubrics(res.rubrics)
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [mode, project.id])

  const uploadsLocked =
    project.status === 'COMPLETED' ||
    project.status === 'WITHDRAWN' ||
    project.status === 'ON_HOLD' ||
    !project.active_assignment

  const approvedCount = milestones.filter((m) => m.status === 'APPROVED').length
  const totalVersionsCount = milestones.reduce(
    (sum, m) => sum + m.versions.length,
    0,
  )

  const openUploadForm = (milestoneId: number) => {
    setUploadError(null)
    setSelectedFile(null)
    setChangeNotes('')
    setUploadMilestoneId((prev) => (prev === milestoneId ? null : milestoneId))
  }

  const handleUploadSubmit = async (
    e: FormEvent,
    milestone: ProjectMilestone,
  ) => {
    e.preventDefault()
    setUploadError(null)
    setBanner(null)

    if (!selectedFile) {
      setUploadError('Please choose a document file to upload.')
      return
    }
    const clientErr = validateFileClient(selectedFile)
    if (clientErr) {
      setUploadError(clientErr)
      return
    }

    setUploadingId(milestone.id)
    try {
      const res = await submitMilestoneDocument(
        project.id,
        milestone.id,
        selectedFile,
        changeNotes,
      )
      onMilestoneUpdated?.(res.milestone)
      onProjectUpdated?.(res.project)
      setBanner({
        type: 'success',
        text: `Uploaded ${res.version.version_label} (${res.version.original_filename}) to "${milestone.title}".`,
      })
      setUploadMilestoneId(null)
      setSelectedFile(null)
      setChangeNotes('')
    } catch (err) {
      setUploadError(
        err instanceof ApiError
          ? err.message
          : 'Unable to upload milestone deliverable.',
      )
    } finally {
      setUploadingId(null)
    }
  }

  const openReviewForm = (milestone: ProjectMilestone) => {
    setReviewError(null)
    setReviewComment('')
    const latest = milestone.versions[0]
    setReviewVersionId(latest ? String(latest.id) : '')
    setReviewOpenId((prev) => (prev === milestone.id ? null : milestone.id))
  }

  const handleReviewAction = async (
    milestone: ProjectMilestone,
    action: MilestoneFeedbackAction,
  ) => {
    setReviewError(null)
    setBanner(null)

    const trimmed = reviewComment.trim()
    if ((action === 'COMMENT' || action === 'REQUEST_REVISION') && !trimmed) {
      setReviewError(
        'Please enter feedback comments before posting or requesting revisions.',
      )
      return
    }

    const opKey = `${milestone.id}:${action}`
    setReviewingKey(opKey)
    try {
      const versionId = reviewVersionId ? Number(reviewVersionId) : null
      const res = await reviewMilestone(project.id, milestone.id, {
        action,
        comment: trimmed,
        document_version_id: versionId,
      })
      onMilestoneUpdated?.(res.milestone)
      onProjectUpdated?.(res.project)
      const actionSuccessLabel =
        action === 'APPROVE'
          ? `Approved "${milestone.title}".`
          : action === 'REQUEST_REVISION'
            ? `Requested revisions on "${milestone.title}".`
            : `Posted review comment on "${milestone.title}".`
      setBanner({ type: 'success', text: actionSuccessLabel })
      setReviewComment('')
      if (action === 'APPROVE' || action === 'REQUEST_REVISION') {
        setReviewOpenId(null)
      }
    } catch (err) {
      setReviewError(
        err instanceof ApiError
          ? err.message
          : 'Unable to save milestone review.',
      )
    } finally {
      setReviewingKey(null)
    }
  }

  const handleDownload = async (versionId: number, filename: string) => {
    setBanner(null)
    setDownloadingId(versionId)
    try {
      await downloadDocumentVersion(versionId, filename)
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof ApiError
            ? err.message
            : 'Unable to download document file.',
      })
    } finally {
      setDownloadingId(null)
    }
  }

  const handleSendTargetedReply = async (e: FormEvent) => {
    e.preventDefault()
    if (!replyTarget) return
    const trimmed = replyText.trim()
    if (!trimmed) return

    setSendingReply(true)
    setBanner(null)
    try {
      const res = await replyToMilestoneFeedback(
        project.id,
        replyTarget.milestoneId,
        trimmed,
        replyTarget.parentId,
      )
      onMilestoneUpdated?.(res.milestone)
      setReplyText('')
      setReplyTarget(null)
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to send reply.',
      })
    } finally {
      setSendingReply(false)
    }
  }

  const handleQuickReplySubmit = async (e: FormEvent, milestoneId: number) => {
    e.preventDefault()
    const trimmed = (quickReplyByMilestone[milestoneId] ?? '').trim()
    if (!trimmed) return

    setQuickReplySendingId(milestoneId)
    setBanner(null)
    try {
      const res = await replyToMilestoneFeedback(project.id, milestoneId, trimmed)
      onMilestoneUpdated?.(res.milestone)
      setQuickReplyByMilestone((prev) => ({ ...prev, [milestoneId]: '' }))
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to send reply.',
      })
    } finally {
      setQuickReplySendingId(null)
    }
  }

  const openRubricGrader = (milestone: ProjectMilestone) => {
    setGradeError(null)
    if (gradeOpenId === milestone.id) {
      setGradeOpenId(null)
      return
    }
    const preferred =
      milestoneRubrics.find(
        (r) => r.milestone_template_id && r.milestone_template_id === milestone.template_id,
      ) ?? milestoneRubrics[0]
    setSelectedRubricId(preferred ? String(preferred.id) : '')
    setGradeOpenId(milestone.id)
  }

  const handleSaveMilestoneGrade = async (
    milestone: ProjectMilestone,
    rubricId: number,
    payload: { overall_comments: string; scores: EvaluationScoreInput[] },
  ) => {
    setGradeError(null)
    setBanner(null)
    setSavingGradeId(milestone.id)
    try {
      const res = await evaluateMilestone(project.id, milestone.id, {
        rubric_id: rubricId,
        overall_comments: payload.overall_comments,
        scores: payload.scores,
      })
      onMilestoneUpdated?.(res.milestone)
      onGradesUpdated?.(res.grades)
      setGradeOpenId(null)
      setBanner({
        type: 'success',
        text: `Saved rubric grades for "${milestone.title}".`,
      })
    } catch (err) {
      setGradeError(
        err instanceof ApiError
          ? err.message
          : 'Unable to save milestone rubric grades.',
      )
    } finally {
      setSavingGradeId(null)
    }
  }

  const renderFeedbackNode = (
    milestoneId: number,
    entry: MilestoneFeedback,
    depth = 0,
  ) => {
    const isReplyingHere =
      replyTarget?.milestoneId === milestoneId &&
      replyTarget?.parentId === entry.id
    const nested = entry.replies ?? []

    return (
      <div
        key={entry.id}
        className={
          depth > 0
            ? 'mt-2 border-l-2 border-university-200 pl-3'
            : ''
        }
      >
        <div
          data-card-tier={depth === 0 ? 'leaf' : undefined}
          className={`rounded-xl border px-3.5 py-2.5 ${
            depth > 0
              ? 'border-slate-200/75 bg-cool-grey/50'
              : 'border-slate-200/85 bg-white'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-charcoal">
                {entry.author_name}
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                {roleBadgeLabel(entry.author_role)}
              </span>
              {entry.action !== 'REPLY' && (
                <FeedbackActionBadge
                  action={entry.action}
                  label={entry.action_display}
                />
              )}
              {entry.document_version_number && (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                  v{entry.document_version_number}
                </span>
              )}
            </div>
            <span className="text-[10px] text-slate-400">
              {formatDateTime(entry.created_at)}
            </span>
          </div>

          <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
            {entry.comment ||
              (entry.action === 'APPROVE'
                ? 'Milestone deliverable approved.'
                : '')}
          </p>

          <div className="mt-2 flex items-center justify-end">
            <button
              type="button"
              onClick={() => {
                if (isReplyingHere) {
                  setReplyTarget(null)
                  setReplyText('')
                } else {
                  setReplyTarget({
                    milestoneId,
                    parentId: entry.id,
                    authorName: entry.author_name,
                  })
                  setReplyText('')
                }
              }}
              className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-university-600 hover:text-university-800 hover:underline"
            >
              <MessageSquareIcon className="h-3 w-3" />
              {isReplyingHere ? 'Cancel' : 'Reply'}
            </button>
          </div>

          {isReplyingHere && (
            <form
              onSubmit={(e) => void handleSendTargetedReply(e)}
              className="mt-2 space-y-2 border-t border-slate-100 pt-2"
            >
              <textarea
                rows={2}
                required
                autoFocus
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={`Reply to ${entry.author_name}...`}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none"
              />
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setReplyTarget(null)
                    setReplyText('')
                  }}
                  className="cursor-pointer rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingReply || !replyText.trim()}
                  className="cursor-pointer rounded-md bg-university-600 px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-university-700 disabled:opacity-50"
                >
                  {sendingReply ? 'Sending...' : 'Send'}
                </button>
              </div>
            </form>
          )}
        </div>

        {nested.length > 0 && (
          <div className="space-y-1.5">
            {nested.map((child) => renderFeedbackNode(milestoneId, child, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Project Lifecycle Header */}
      <section className="hero-banner-cobalt overflow-hidden rounded-2xl p-6 text-white sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-white ring-1 ring-white/20">
                {project.project_type_display}
              </span>
              <span className="rounded-md bg-white/10 px-2.5 py-0.5 text-xs font-medium text-university-50">
                {formatDepartmentLabel(project.department)} &middot;{' '}
                {project.academic_term.name}
              </span>
              <ProjectLifecycleBadge
                status={project.status}
                label={project.status_display}
              />
            </div>

            <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              {project.title}
            </h2>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/85">
              <span>
                Team: <strong className="text-white">{project.team.name}</strong>
              </span>
              <span>
                Supervisor:{' '}
                <strong className="text-white">
                  {project.supervisor
                    ? project.supervisor.full_name
                    : 'Not Assigned'}
                </strong>
              </span>
              <span className="tabular-nums">
                {approvedCount} / {milestones.length} Milestones Approved
              </span>
              <span className="tabular-nums">
                {totalVersionsCount}{' '}
                {totalVersionsCount === 1
                  ? 'Immutable Version'
                  : 'Immutable Versions'}
              </span>
            </div>
          </div>

          <div className="shrink-0 rounded-xl bg-white/10 px-4 py-3 ring-1 ring-white/15 lg:min-w-52">
            <div className="flex items-center justify-between text-xs font-semibold text-university-50">
              <span>Completion</span>
              <span className="tabular-nums">
                {milestones.length > 0
                  ? Math.round((approvedCount / milestones.length) * 100)
                  : 0}
                %
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                style={{
                  width: `${
                    milestones.length > 0
                      ? Math.round((approvedCount / milestones.length) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        </div>
      </section>

      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            banner.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Milestones List */}
      {milestones.length === 0 ? (
        <section
          data-card-tier="leaf"
          className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"
        >
          <FileTextIcon className="mx-auto h-9 w-9 text-slate-400" />
          <h3 className="mt-3 text-base font-bold text-charcoal">
            No Active Milestones Configured
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            No active milestone templates exist yet for{' '}
            {formatDepartmentLabel(project.department)} ({project.academic_term.name}).
            Contact your coordinator or administrator to publish department templates.
          </p>
        </section>
      ) : (
        <div className="space-y-5">
          {milestones.map((milestone) => {
            const nextVersionNum =
              milestone.versions.length > 0
                ? milestone.versions[0].version_number + 1
                : 1
            const isUploadOpen = uploadMilestoneId === milestone.id
            const isReviewOpen =
              reviewOpenId === milestone.id ||
              (mode === 'review' &&
                milestone.status === 'SUBMITTED' &&
                reviewOpenId === null &&
                milestones.findIndex((m) => m.status === 'SUBMITTED') ===
                  milestones.indexOf(milestone))
            const isApproved = milestone.status === 'APPROVED'

            return (
              <section
                key={milestone.id}
                data-card-tier="parent"
                className="rounded-2xl border border-slate-200/85 bg-white p-6"
              >
                {/* Milestone Header */}
                <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-3.5">
                    <span
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        isApproved
                          ? 'bg-emerald-600 text-white'
                          : milestone.status === 'SUBMITTED'
                            ? 'bg-indigo-600 text-white'
                            : milestone.status === 'REVISION_REQUIRED'
                              ? 'bg-orange-500 text-white'
                              : 'border border-slate-300 bg-cool-grey text-slate-600'
                      }`}
                    >
                      {isApproved ? (
                        <CheckCircleIcon className="h-4.5 w-4.5" />
                      ) : (
                        milestone.order
                      )}
                    </span>

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-charcoal sm:text-lg">
                          {milestone.title}
                        </h3>
                        <MilestoneStageBadge
                          stageKind={milestone.stage_kind}
                          label={milestone.stage_kind_display}
                        />
                        <MilestoneStatusBadge
                          status={milestone.status}
                          label={milestone.status_display}
                        />
                      </div>

                      {milestone.description && (
                        <p className="max-w-3xl text-sm leading-relaxed text-slate-600">
                          {milestone.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <CalendarIcon className="h-3.5 w-3.5 text-slate-400" />
                          Due:{' '}
                          {milestone.due_date
                            ? formatDateTime(milestone.due_date)
                            : 'No deadline set'}
                        </span>
                        {milestone.submitted_at && (
                          <span className="inline-flex items-center gap-1">
                            <ClockIcon className="h-3.5 w-3.5 text-slate-400" />
                            Last submitted: {formatDateTime(milestone.submitted_at)}
                          </span>
                        )}
                        {milestone.approved_at && (
                          <span className="font-medium text-emerald-700">
                            Approved: {formatDateTime(milestone.approved_at)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Role Action Trigger */}
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {mode === 'student' ? (
                      uploadsLocked ? (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-500">
                          <LockIcon className="h-3.5 w-3.5" />
                          Uploads Locked
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openUploadForm(milestone.id)}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                            isUploadOpen
                              ? 'border border-slate-300 bg-white text-charcoal hover:bg-cool-grey'
                              : 'bg-university-600 text-white shadow-2xs hover:bg-university-700'
                          }`}
                        >
                          <UploadIcon className="h-3.5 w-3.5" />
                          {isUploadOpen
                            ? 'Cancel Upload'
                            : milestone.versions.length === 0
                              ? 'Upload v1 Deliverable'
                              : `Upload v${nextVersionNum}`}
                        </button>
                      )
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openReviewForm(milestone)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-university-200 bg-university-50 px-3.5 py-2 text-xs font-semibold text-university-700 transition hover:bg-university-100"
                        >
                          <MessageSquareIcon className="h-3.5 w-3.5" />
                          {isReviewOpen ? 'Hide Review Box' : 'Review & Feedback'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openRubricGrader(milestone)}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                            gradeOpenId === milestone.id
                              ? 'border border-slate-300 bg-white text-charcoal hover:bg-cool-grey'
                              : 'bg-emerald-600 text-white shadow-2xs hover:bg-emerald-700'
                          }`}
                        >
                          <AwardIcon className="h-3.5 w-3.5" />
                          {gradeOpenId === milestone.id
                            ? 'Hide Rubric Grader'
                            : (milestone.evaluations_count ?? 0) > 0
                              ? 'Update Rubric Grade'
                              : 'Grade with Rubric'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Student Upload New Immutable Version Panel */}
                {mode === 'student' && isUploadOpen && !uploadsLocked && (
                  <form
                    onSubmit={(e) => void handleUploadSubmit(e, milestone)}
                    className="mt-4 rounded-xl border border-university-200 bg-university-50/45 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-charcoal">
                        Submit New Immutable Snapshot (v{nextVersionNum})
                      </p>
                      <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-university-700 ring-1 ring-university-200">
                        Previous versions stay preserved
                      </span>
                    </div>

                    {uploadError && (
                      <p
                        role="alert"
                        className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
                      >
                        {uploadError}
                      </p>
                    )}

                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`file-${milestone.id}`}
                          className="block text-xs font-semibold text-charcoal"
                        >
                          Deliverable File (PDF, DOC/DOCX, PPT/PPTX, ZIP — max 20 MB)
                        </label>
                        <input
                          id={`file-${milestone.id}`}
                          type="file"
                          accept=".pdf,.doc,.docx,.ppt,.pptx,.zip"
                          onChange={(e) => {
                            const f = e.target.files?.[0] ?? null
                            setSelectedFile(f)
                            setUploadError(null)
                          }}
                          className="mt-1.5 block w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-university-50 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-university-700 hover:file:bg-university-100"
                        />
                        {selectedFile && (
                          <p className="mt-1 text-[11px] text-slate-600">
                            Selected: <strong>{selectedFile.name}</strong> (
                            {formatBytes(selectedFile.size)})
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`notes-${milestone.id}`}
                          className="block text-xs font-semibold text-charcoal"
                        >
                          Change Notes (optional)
                        </label>
                        <textarea
                          id={`notes-${milestone.id}`}
                          rows={2}
                          value={changeNotes}
                          onChange={(e) => setChangeNotes(e.target.value)}
                          placeholder={`e.g. v${nextVersionNum}: updated methodology and figures per feedback`}
                          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setUploadMilestoneId(null)}
                        className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={uploadingId === milestone.id}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-university-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-university-700 disabled:opacity-60"
                      >
                        <UploadIcon className="h-3.5 w-3.5" />
                        {uploadingId === milestone.id
                          ? `Uploading v${nextVersionNum}...`
                          : `Submit v${nextVersionNum}`}
                      </button>
                    </div>
                  </form>
                )}

                {/* Reviewer Action Panel (Supervisor / Coordinator / Admin) */}
                {mode === 'review' && isReviewOpen && (
                  <div className="mt-4 rounded-xl border border-slate-200 bg-cool-grey/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-charcoal">
                        Supervisor / Staff Review Controls
                      </p>
                      {milestone.versions.length > 0 && (
                        <select
                          aria-label="Target document version for review"
                          value={reviewVersionId || String(milestone.versions[0].id)}
                          onChange={(e) => setReviewVersionId(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-charcoal focus:border-university-600 focus:outline-none"
                        >
                          {milestone.versions.map((ver) => (
                            <option key={ver.id} value={ver.id}>
                              Linked to {ver.version_label} ({ver.original_filename})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {reviewError && (
                      <p
                        role="alert"
                        className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
                      >
                        {reviewError}
                      </p>
                    )}

                    <textarea
                      rows={2}
                      value={reviewComment}
                      onChange={(e) => {
                        setReviewComment(e.target.value)
                        setReviewError(null)
                      }}
                      placeholder="Write review feedback (required for Comments & Revision Requests, optional when approving)..."
                      className="mt-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none"
                    />

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500">
                        {milestone.versions.length === 0
                          ? 'Students have not uploaded a file yet — only general comments are enabled.'
                          : `Reviewing ${milestone.versions.length} submitted version(s).`}
                      </span>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={reviewingKey !== null}
                          onClick={() => void handleReviewAction(milestone, 'COMMENT')}
                          className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-charcoal transition hover:bg-slate-50 disabled:opacity-50"
                        >
                          {reviewingKey === `${milestone.id}:COMMENT`
                            ? 'Posting...'
                            : 'Post Comment'}
                        </button>

                        <button
                          type="button"
                          disabled={
                            reviewingKey !== null ||
                            milestone.versions.length === 0
                          }
                          onClick={() =>
                            void handleReviewAction(milestone, 'REQUEST_REVISION')
                          }
                          className="cursor-pointer rounded-lg border border-orange-300 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-800 transition hover:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {reviewingKey === `${milestone.id}:REQUEST_REVISION`
                            ? 'Sending...'
                            : 'Request Revision'}
                        </button>

                        <button
                          type="button"
                          disabled={
                            reviewingKey !== null ||
                            milestone.versions.length === 0
                          }
                          onClick={() => void handleReviewAction(milestone, 'APPROVE')}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <CheckCircleIcon className="h-3.5 w-3.5" />
                          {reviewingKey === `${milestone.id}:APPROVE`
                            ? 'Approving...'
                            : 'Approve Milestone'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Milestone Rubric Grading Drawer (Review Mode) */}
                {mode === 'review' && gradeOpenId === milestone.id && (
                  <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/70 pb-3">
                      <div>
                        <p className="text-sm font-bold text-charcoal">
                          Grade Milestone with Rubric
                        </p>
                        <p className="text-xs text-slate-600">
                          Milestone weight: {Number(milestone.weight_percentage ?? 0).toFixed(0)}% of milestone grade distribution
                        </p>
                      </div>

                      {milestoneRubrics.length > 0 && (
                        <select
                          aria-label="Select milestone grading rubric"
                          value={selectedRubricId}
                          onChange={(e) => {
                            setSelectedRubricId(e.target.value)
                            setGradeError(null)
                          }}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-charcoal focus:border-university-600 focus:outline-none"
                        >
                          {milestoneRubrics.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {milestoneRubrics.length === 0 ? (
                      <p className="mt-3 text-xs text-slate-600">
                        No active Milestone Rubrics found for{' '}
                        {formatDepartmentLabel(project.department)}. Ask a coordinator or admin to create one.
                      </p>
                    ) : (
                      (() => {
                        const activeRubric =
                          milestoneRubrics.find(
                            (r) => String(r.id) === selectedRubricId,
                          ) ?? milestoneRubrics[0]
                        return (
                          <div className="mt-4">
                            <RubricGradingForm
                              key={`${milestone.id}-${activeRubric.id}`}
                              rubric={activeRubric}
                              teamMembers={project.team.members}
                              submitting={savingGradeId === milestone.id}
                              submitLabel="Save Milestone Rubric Grades"
                              errorMessage={gradeError}
                              onCancel={() => setGradeOpenId(null)}
                              onSubmit={(payload) =>
                                handleSaveMilestoneGrade(
                                  milestone,
                                  activeRubric.id,
                                  payload,
                                )
                              }
                            />
                          </div>
                        )
                      })()
                    )}
                  </div>
                )}

                {/* Two-Column Detail Body: Immutable Document Versions & Review Feedback Thread */}
                <div className="mt-4 grid gap-4 lg:grid-cols-12">
                  {/* Immutable Version History */}
                  <div className="space-y-2.5 lg:col-span-7">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                        Immutable Document History
                      </h4>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                        {milestone.versions.length}{' '}
                        {milestone.versions.length === 1 ? 'version' : 'versions'}
                      </span>
                    </div>

                    {milestone.versions.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-200 bg-cool-grey/50 px-4 py-4 text-xs text-slate-500">
                        No document versions uploaded for this milestone yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {milestone.versions.map((ver, idx) => (
                          <div
                            key={ver.id}
                            data-card-tier="leaf"
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/85 bg-cool-grey/45 px-3.5 py-2.5"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                                    idx === 0
                                      ? 'bg-university-600 text-white'
                                      : 'bg-white text-slate-700 ring-1 ring-slate-200'
                                  }`}
                                >
                                  {ver.version_label}
                                </span>
                                <span className="truncate text-xs font-bold text-charcoal">
                                  {ver.original_filename}
                                </span>
                                <span className="text-[11px] text-slate-500 tabular-nums">
                                  {formatBytes(ver.file_size)}
                                </span>
                              </div>

                              <p className="text-[11px] text-slate-500">
                                Uploaded by{' '}
                                <strong className="font-semibold text-charcoal">
                                  {ver.uploaded_by_name}
                                </strong>{' '}
                                &middot; {formatDateTime(ver.created_at)}
                              </p>

                              {ver.change_notes && (
                                <p className="text-xs italic text-slate-600">
                                  &ldquo;{ver.change_notes}&rdquo;
                                </p>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={downloadingId === ver.id}
                              onClick={() =>
                                void handleDownload(ver.id, ver.original_filename)
                              }
                              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-university-700 transition hover:border-university-300 hover:bg-university-50 disabled:opacity-60"
                            >
                              <DownloadIcon className="h-3.5 w-3.5" />
                              {downloadingId === ver.id
                                ? 'Downloading...'
                                : 'Download'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Supervisor Feedback Thread (with inline replies) */}
                  <div className="space-y-2.5 lg:col-span-5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                        Supervisor Feedback Thread
                      </h4>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                        {countAllFeedback(milestone.feedback_entries)}
                      </span>
                    </div>

                    {milestone.feedback_entries.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-200 bg-cool-grey/50 px-4 py-4 text-xs text-slate-500">
                        No supervisor feedback posted yet.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {milestone.feedback_entries.map((entry) =>
                          renderFeedbackNode(milestone.id, entry, 0),
                        )}
                      </div>
                    )}

                    {/* Compact Quick-Reply Form */}
                    <form
                      onSubmit={(e) =>
                        void handleQuickReplySubmit(e, milestone.id)
                      }
                      className="flex items-center gap-2 rounded-xl border border-slate-200 bg-cool-grey/50 p-2"
                    >
                      <input
                        type="text"
                        value={quickReplyByMilestone[milestone.id] ?? ''}
                        onChange={(e) =>
                          setQuickReplyByMilestone((prev) => ({
                            ...prev,
                            [milestone.id]: e.target.value,
                          }))
                        }
                        placeholder="Write a quick reply to this thread..."
                        className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={
                          quickReplySendingId === milestone.id ||
                          !(quickReplyByMilestone[milestone.id] ?? '').trim()
                        }
                        className="shrink-0 cursor-pointer rounded-lg bg-university-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-university-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {quickReplySendingId === milestone.id ? '...' : 'Send'}
                      </button>
                    </form>
                  </div>
                </div>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
