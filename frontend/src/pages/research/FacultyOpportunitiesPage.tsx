import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../../api/client'
import {
  fetchMyOpportunities,
  fetchReceivedApplications,
  setOpportunityStatus,
} from '../../api/research'
import { fetchFacultyMySupervisions } from '../../api/projects'
import { DashboardLayout } from '../../components/DashboardLayout'
import { BookOpenIcon, UsersIcon, XIcon } from '../../components/icons'
import { FacultyQuotaBadge } from '../../components/projects/ProjectStatusBadge'
import { OpportunityFormModal } from '../../components/research/OpportunityModals'
import { ReceivedApplicationsPanel } from '../../components/research/ReceivedApplicationsPanel'
import { FACULTY_NAV_ITEMS } from '../../constants/facultyNav'
import type {
  OpportunityApplication,
  ResearchOpportunity,
} from '../../types/auth'
import type { SupervisionFacultySummary } from '../../types/project'

export function FacultyOpportunitiesPage() {
  const [opportunities, setOpportunities] = useState<ResearchOpportunity[]>([])
  const [receivedApplications, setReceivedApplications] = useState<
    OpportunityApplication[]
  >([])
  const [quota, setQuota] = useState<SupervisionFacultySummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingOpportunity, setEditingOpportunity] =
    useState<ResearchOpportunity | null>(null)
  const [togglingId, setTogglingId] = useState<number | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      fetchMyOpportunities(controller.signal),
      fetchReceivedApplications(undefined, controller.signal),
      fetchFacultyMySupervisions(controller.signal).catch(() => null),
    ])
      .then(([items, apps, supRes]) => {
        setOpportunities(items)
        setReceivedApplications(apps)
        if (supRes) setQuota(supRes.quota)
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load your research opportunities.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [reloadNonce])

  const triggerReload = () => {
    setLoading(true)
    setReloadNonce((n) => n + 1)
  }

  const handleToggleStatus = async (opp: ResearchOpportunity) => {
    const nextStatus = opp.status === 'OPEN' ? 'CLOSED' : 'OPEN'
    setTogglingId(opp.id)
    setError(null)
    setSuccessMessage(null)
    try {
      const updated = await setOpportunityStatus(opp.id, nextStatus)
      setSuccessMessage(
        updated.status === 'CLOSED'
          ? `Closed "${updated.title}". It is now hidden from student discovery.`
          : `Reopened "${updated.title}". Students can now view it.`,
      )
      triggerReload()
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to update opportunity status.',
      )
    } finally {
      setTogglingId(null)
    }
  }

  return (
    <DashboardLayout
      pageTitle="My Opportunities"
      breadcrumb="Faculty Portal"
      navItems={FACULTY_NAV_ITEMS}
    >
      <div className="space-y-6">
        {/* Header Card */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
                Faculty Research Publishing
              </p>
              <h2 className="text-xl font-bold text-charcoal sm:text-2xl">
                My Research Opportunities
              </h2>
              <p className="max-w-2xl text-sm text-slate-600">
                Publish thesis and capstone topics for students to discover,
                update requirements, and close or reopen slots as needed.
              </p>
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
              <button
                type="button"
                onClick={() => {
                  setSuccessMessage(null)
                  setShowCreateModal(true)
                }}
                className="shrink-0 cursor-pointer rounded-lg bg-university-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700"
              >
                + Create Opportunity
              </button>
            </div>
          </div>
        </section>

        {/* Feedback Banners */}
        {successMessage && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-sm text-emerald-900"
          >
            <span>{successMessage}</span>
            <button
              type="button"
              onClick={() => setSuccessMessage(null)}
              aria-label="Dismiss message"
              className="cursor-pointer rounded p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={triggerReload}
              className="cursor-pointer rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div
            aria-label="Loading your opportunities"
            className="space-y-4"
          >
            {[1, 2].map((item) => (
              <div
                key={item}
                className="h-32 animate-pulse rounded-xl border border-slate-200 bg-white p-6"
              />
            ))}
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && opportunities.length === 0 && (
          <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-2xs">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-university-50 text-university-600">
              <BookOpenIcon className="h-6 w-6" />
            </span>
            <h3 className="mt-4 text-base font-semibold text-charcoal">
              No research opportunities published yet
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
              Publish your first research topic so students can explore your
              research area and required skills.
            </p>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="mt-4 cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white hover:bg-university-700"
            >
              + Create Opportunity
            </button>
          </section>
        )}

        {/* Opportunities List */}
        {!loading && !error && opportunities.length > 0 && (
          <section className="space-y-4" aria-label="Published opportunities">
            {opportunities.map((opp) => (
              <article
                key={opp.id}
                className="rounded-xl border border-slate-200/90 bg-white p-6 shadow-2xs transition hover:border-university-600/30"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-university-50 px-2.5 py-0.5 text-xs font-semibold text-university-600">
                        {opp.research_area}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          opp.status === 'OPEN'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {opp.status_display}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                        <UsersIcon className="h-3.5 w-3.5 text-university-600" />
                        Max {opp.max_teams}{' '}
                        {opp.max_teams === 1 ? 'team' : 'teams'}
                      </span>
                    </div>

                    <h3 className="text-lg font-bold text-charcoal">
                      <Link
                        to={`/opportunities/${opp.id}`}
                        className="hover:text-university-600 hover:underline"
                      >
                        {opp.title}
                      </Link>
                    </h3>

                    <p className="line-clamp-2 text-sm text-slate-600">
                      {opp.description}
                    </p>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {opp.required_skills.map((skill) => (
                        <span
                          key={skill}
                          className="rounded-md border border-slate-200 bg-cool-grey px-2.5 py-0.5 text-xs font-medium text-charcoal"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Link
                      to={`/opportunities/${opp.id}`}
                      className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-charcoal transition hover:bg-university-50 hover:text-university-600"
                    >
                      View Details
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setSuccessMessage(null)
                        setEditingOpportunity(opp)
                      }}
                      className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-charcoal transition hover:bg-university-50 hover:text-university-600"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={togglingId === opp.id}
                      onClick={() => void handleToggleStatus(opp)}
                      className={`cursor-pointer rounded-lg border px-3.5 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                        opp.status === 'OPEN'
                          ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      {togglingId === opp.id
                        ? 'Updating...'
                        : opp.status === 'OPEN'
                          ? 'Close'
                          : 'Reopen'}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </section>
        )}

        <ReceivedApplicationsPanel
          applications={receivedApplications}
          loading={loading}
          onResponded={(updated, result) => {
            setReceivedApplications((prev) =>
              prev.map((a) => (a.id === updated.id ? updated : a)),
            )
            if (updated.status === 'ACCEPTED') {
              const confirmedDirect =
                result?.supervision_request?.status === 'COORDINATOR_CONFIRMED'
              setSuccessMessage(
                confirmedDirect
                  ? `Approved & confirmed supervision for ${updated.applicant.full_name} immediately!`
                  : `Accepted ${updated.applicant.full_name}'s application! Supervision slot reserved and sent to your department coordinator and administrators for confirmation.`,
              )
            } else {
              setSuccessMessage(
                `Marked ${updated.applicant.full_name}'s application as ${updated.status_display}.`,
              )
            }
            triggerReload()
          }}
        />
      </div>

      {showCreateModal && (
        <OpportunityFormModal
          mode="create"
          onClose={() => setShowCreateModal(false)}
          onSaved={(created) => {
            setShowCreateModal(false)
            setSuccessMessage(`Published "${created.title}".`)
            triggerReload()
          }}
        />
      )}

      {editingOpportunity && (
        <OpportunityFormModal
          mode="edit"
          initialOpportunity={editingOpportunity}
          onClose={() => setEditingOpportunity(null)}
          onSaved={(updated) => {
            setEditingOpportunity(null)
            setSuccessMessage(`Updated "${updated.title}".`)
            triggerReload()
          }}
        />
      )}
    </DashboardLayout>
  )
}
