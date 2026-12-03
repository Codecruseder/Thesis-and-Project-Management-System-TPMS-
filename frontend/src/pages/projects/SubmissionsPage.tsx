import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { NOTIFICATIONS_REFRESH_EVENT } from '../../api/auth'
import { ApiError } from '../../api/client'
import {
  fetchMyProject,
  fetchProjectGrades,
  fetchProjectMilestones,
} from '../../api/projects'
import { DashboardLayout } from '../../components/DashboardLayout'
import {
  BookOpenIcon,
  FileTextIcon,
  LockIcon,
  UsersIcon,
} from '../../components/icons'
import { ProjectGradesBreakdownCard } from '../../components/projects/ProjectGradesBreakdownCard'
import { ProjectMilestonesWorkspace } from '../../components/projects/ProjectMilestonesWorkspace'
import { STUDENT_NAV_ITEMS } from '../../constants/studentNav'
import type {
  ProjectDetail,
  ProjectGradesSummary,
  ProjectMilestone,
} from '../../types/project'

export function SubmissionsPage() {
  const [project, setProject] = useState<ProjectDetail | null>(null)
  const [milestones, setMilestones] = useState<ProjectMilestone[]>([])
  const [grades, setGrades] = useState<ProjectGradesSummary | null>(null)
  const [activeTab, setActiveTab] = useState<'milestones' | 'grades'>(
    'milestones',
  )
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetchMyProject(controller.signal)
      .then(async (myRes) => {
        if (controller.signal.aborted) return
        const proj = myRes.project
        setProject(proj)
        if (proj && proj.active_assignment) {
          const [msRes, gradesRes] = await Promise.all([
            fetchProjectMilestones(proj.id, controller.signal),
            fetchProjectGrades(proj.id, controller.signal).catch(() => null),
          ])
          if (controller.signal.aborted) return
          setProject(msRes.project)
          setMilestones(msRes.milestones)
          setGrades(gradesRes)
        } else {
          setMilestones([])
          setGrades(null)
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load project submissions.',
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
  }, [reloadNonce])

  const isSupervised = Boolean(project?.active_assignment)

  return (
    <DashboardLayout
      pageTitle="Submissions & Milestones"
      breadcrumb="Submissions"
      navItems={STUDENT_NAV_ITEMS}
    >
      <div className="space-y-6">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            <div className="h-36 animate-pulse rounded-2xl bg-slate-200/75" />
            <div className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            <div className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          </div>
        ) : !project || !isSupervised ? (
          <section
            data-card-tier="leaf"
            className="rounded-2xl border border-slate-200/90 bg-white p-8 text-center sm:p-12"
          >
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-university-50 text-university-600 ring-1 ring-university-600/15">
              {project ? (
                <LockIcon className="h-6 w-6" />
              ) : (
                <FileTextIcon className="h-6 w-6" />
              )}
            </span>
            <h2 className="mt-4 text-lg font-bold text-charcoal sm:text-xl">
              {!project
                ? 'Initialize Your Project Before Submitting Deliverables'
                : 'Supervisor Assignment Required to Unlock Submissions'}
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
              {!project
                ? 'Form your capstone or thesis team under My Team, initialize your project record, and secure an officially confirmed faculty supervisor to unlock proposal and milestone uploads.'
                : `Your project "${project.title}" is currently ${project.status_display}. Once a faculty supervisor is officially confirmed, your department milestones will be seeded automatically here.`}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/team"
                className="inline-flex items-center gap-2 rounded-xl bg-university-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700"
              >
                <UsersIcon className="h-4 w-4" />
                Go to My Team
              </Link>
              <Link
                to="/faculty"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-charcoal transition hover:bg-university-50 hover:text-university-600"
              >
                <BookOpenIcon className="h-4 w-4" />
                Browse Faculty Supervisors
              </Link>
            </div>
          </section>
        ) : (
          <div className="space-y-6">
            <div
              className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold shadow-2xs"
              role="tablist"
              aria-label="Submissions and grades tabs"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'milestones'}
                onClick={() => setActiveTab('milestones')}
                className={`cursor-pointer rounded-lg px-4 py-2 transition ${
                  activeTab === 'milestones'
                    ? 'bg-university-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-cool-grey hover:text-charcoal'
                }`}
              >
                Milestones &amp; Versions ({milestones.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'grades'}
                onClick={() => setActiveTab('grades')}
                className={`cursor-pointer rounded-lg px-4 py-2 transition ${
                  activeTab === 'grades'
                    ? 'bg-university-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-cool-grey hover:text-charcoal'
                }`}
              >
                Grades &amp; Rubric Breakdown
              </button>
            </div>

            {activeTab === 'milestones' ? (
              <ProjectMilestonesWorkspace
                project={project}
                milestones={milestones}
                mode="student"
                onProjectUpdated={(updated) => setProject(updated)}
                onMilestoneUpdated={(updated) =>
                  setMilestones((prev) =>
                    prev.map((m) => (m.id === updated.id ? updated : m)),
                  )
                }
              />
            ) : grades ? (
              <ProjectGradesBreakdownCard grades={grades} />
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                Unable to load grade distribution right now.
              </div>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}
