import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { NOTIFICATIONS_REFRESH_EVENT } from '../../api/auth'
import { ApiError } from '../../api/client'
import {
  fetchProjectGrades,
  fetchProjectMilestones,
} from '../../api/projects'
import { DashboardLayout } from '../../components/DashboardLayout'
import { ArrowLeftIcon, CalendarIcon } from '../../components/icons'
import { ProjectGradesBreakdownCard } from '../../components/projects/ProjectGradesBreakdownCard'
import { ProjectMilestonesWorkspace } from '../../components/projects/ProjectMilestonesWorkspace'
import { ScheduleDefenseModal } from '../../components/projects/ScheduleDefenseModal'
import { getNavItemsForRole } from '../../constants/navForRole'
import { useAuth } from '../../context/useAuth'
import { ROLE_DASHBOARD_PATHS } from '../../types/auth'
import type {
  ProjectDetail,
  ProjectGradesSummary,
  ProjectMilestone,
} from '../../types/project'

export function ProjectReviewPage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const projectId = Number(id)
  const invalidId = !Number.isInteger(projectId) || projectId <= 0

  const [project, setProject] = useState<ProjectDetail | null>(null)
  const [milestones, setMilestones] = useState<ProjectMilestone[]>([])
  const [grades, setGrades] = useState<ProjectGradesSummary | null>(null)
  const [activeTab, setActiveTab] = useState<'milestones' | 'grades'>(
    'milestones',
  )
  const [loading, setLoading] = useState(!invalidId)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [reloadNonce, setReloadNonce] = useState(0)

  useEffect(() => {
    if (invalidId) return
    const controller = new AbortController()
    Promise.all([
      fetchProjectMilestones(projectId, controller.signal),
      fetchProjectGrades(projectId, controller.signal).catch(() => null),
    ])
      .then(([res, gradesRes]) => {
        if (controller.signal.aborted) return
        setProject(res.project)
        setMilestones(res.milestones)
        setGrades(gradesRes)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load project milestones and submissions.',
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
  }, [invalidId, projectId, reloadNonce])

  const backPath =
    user?.role === 'STUDENT'
      ? '/submissions'
      : user?.role === 'FACULTY'
        ? '/faculty/projects'
        : user
          ? ROLE_DASHBOARD_PATHS[user.role]
          : '/'
  const backLabel =
    user?.role === 'STUDENT'
      ? 'Back to Submissions'
      : user?.role === 'FACULTY'
        ? 'Back to Running Projects'
        : user?.role === 'COORDINATOR'
          ? 'Back to Coordinator Dashboard'
          : 'Back to Dashboard'

  return (
    <DashboardLayout
      pageTitle="Milestones & Deliverable Review"
      breadcrumb="Project Submissions"
      navItems={getNavItemsForRole(user?.role)}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={backPath}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-charcoal shadow-2xs transition hover:bg-university-50 hover:text-university-600"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            {backLabel}
          </Link>

          {!loading && !error && project && (
            <div className="flex flex-wrap items-center gap-2">
              {project.status === 'FINAL_SUBMITTED' &&
                (user?.role === 'FACULTY' ||
                  user?.role === 'COORDINATOR' ||
                  user?.role === 'ADMIN') && (
                  <button
                    type="button"
                    onClick={() => {
                      setBanner(null)
                      setScheduleOpen(true)
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
                  >
                    <CalendarIcon className="h-3.5 w-3.5" />
                    Schedule Final Defense
                  </button>
                )}

              <div
                className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold shadow-2xs"
                role="tablist"
                aria-label="Project review sections"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'milestones'}
                  onClick={() => setActiveTab('milestones')}
                  className={`cursor-pointer rounded-lg px-3.5 py-1.5 transition ${
                    activeTab === 'milestones'
                      ? 'bg-university-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-cool-grey hover:text-charcoal'
                  }`}
                >
                  Milestones &amp; Feedback
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'grades'}
                  onClick={() => setActiveTab('grades')}
                  className={`cursor-pointer rounded-lg px-3.5 py-1.5 transition ${
                    activeTab === 'grades'
                      ? 'bg-university-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-cool-grey hover:text-charcoal'
                  }`}
                >
                  Grades &amp; Rubric Summary
                </button>
              </div>
            </div>
          )}
        </div>

        {banner && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800"
          >
            {banner}
          </div>
        )}

        {(invalidId || error) && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {invalidId ? 'Invalid project ID in URL.' : error}
          </div>
        )}

        {!invalidId && loading && (
          <div className="space-y-4">
            <div className="h-36 animate-pulse rounded-2xl bg-slate-200/75" />
            <div className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          </div>
        )}

        {!loading && !error && project && (
          activeTab === 'milestones' ? (
            <ProjectMilestonesWorkspace
              project={project}
              milestones={milestones}
              mode={user?.role === 'STUDENT' ? 'student' : 'review'}
              onProjectUpdated={(updated) => setProject(updated)}
              onMilestoneUpdated={(updated) =>
                setMilestones((prev) =>
                  prev.map((m) => (m.id === updated.id ? updated : m)),
                )
              }
              onGradesUpdated={(updatedGrades) => setGrades(updatedGrades)}
            />
          ) : grades ? (
            <ProjectGradesBreakdownCard grades={grades} />
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              Grade breakdown unavailable.
            </div>
          )
        )}
      </div>

      {project && (
        <ScheduleDefenseModal
          open={scheduleOpen}
          initialProject={{
            id: project.id,
            title: project.title,
            department: project.department,
            project_type_display: project.project_type_display,
            team: {
              id: project.team.id,
              name: project.team.name,
            },
          }}
          onClose={() => setScheduleOpen(false)}
          onSuccess={(saved) => {
            setScheduleOpen(false)
            setBanner(
              `Final defense scheduled for "${saved.project.title}". Project transitioned to Defense Scheduled.`,
            )
            setReloadNonce((n) => n + 1)
          }}
        />
      )}
    </DashboardLayout>
  )
}
