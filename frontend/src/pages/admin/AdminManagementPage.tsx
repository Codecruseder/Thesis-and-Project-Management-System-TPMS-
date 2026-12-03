import { useEffect, useState, type FormEvent } from 'react'
import { fetchManagedAdmins, setManagedAdminActive } from '../../api/auth'
import { ApiError } from '../../api/client'
import { DashboardLayout } from '../../components/DashboardLayout'
import {
  AddAdminModal,
  DeactivateAdminModal,
  EditAdminModal,
} from '../../components/admin/AdminModals'
import {
  UserPasswordModal,
  type PasswordTargetUser,
} from '../../components/admin/UserPasswordModal'
import {
  LockIcon,
  SearchIcon,
  ShieldCheckIcon,
  XIcon,
} from '../../components/icons'
import { getStaffNavItems } from '../../constants/staffNav'
import { useAuth } from '../../context/useAuth'
import type { ManagedAdminMember } from '../../types/auth'

export function AdminManagementPage() {
  const { user } = useAuth()

  const [searchInput, setSearchInput] = useState('')
  const [activeSearch, setActiveSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | ''>('')

  const [adminList, setAdminList] = useState<ManagedAdminMember[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  const [showAddModal, setShowAddModal] = useState(false)
  const [editingMember, setEditingMember] = useState<ManagedAdminMember | null>(null)
  const [deactivatingMember, setDeactivatingMember] =
    useState<ManagedAdminMember | null>(null)
  const [passwordTarget, setPasswordTarget] =
    useState<PasswordTargetUser | null>(null)
  const [reactivatingId, setReactivatingId] = useState<number | null>(null)

  useEffect(() => {
    const next = searchInput.trim()
    if (next === activeSearch) return
    const timer = window.setTimeout(() => {
      setLoading(true)
      setError(null)
      setActiveSearch(next)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput, activeSearch])

  useEffect(() => {
    const controller = new AbortController()
    fetchManagedAdmins(
      {
        search: activeSearch,
        status: statusFilter,
      },
      controller.signal,
    )
      .then((data) => {
        setAdminList(data.admins)
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load administrator accounts.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [activeSearch, statusFilter, reloadNonce])

  const triggerReload = () => {
    setLoading(true)
    setReloadNonce((n) => n + 1)
  }

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault()
    const next = searchInput.trim()
    if (next !== activeSearch) {
      setLoading(true)
      setError(null)
      setActiveSearch(next)
    }
  }

  const handleClearFilters = () => {
    setSearchInput('')
    if (activeSearch || statusFilter) {
      setLoading(true)
      setError(null)
      setActiveSearch('')
      setStatusFilter('')
    }
  }

  const handleReactivate = async (member: ManagedAdminMember) => {
    setReactivatingId(member.id)
    setError(null)
    setSuccessMessage(null)
    try {
      const updated = await setManagedAdminActive(member.id, true)
      setSuccessMessage(`Reactivated ${updated.full_name} (${updated.email}).`)
      triggerReload()
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to reactivate administrator account.',
      )
    } finally {
      setReactivatingId(null)
    }
  }

  const openPasswordModal = (member: ManagedAdminMember) => {
    setSuccessMessage(null)
    setPasswordTarget({
      userId: member.user_id,
      fullName: member.full_name,
      email: member.email,
      roleLabel: 'Administrator',
      isActive: member.is_active,
    })
  }

  const hasFilters = Boolean(activeSearch || statusFilter)

  return (
    <DashboardLayout
      pageTitle="Admin Management"
      breadcrumb="Admin Portal"
      navItems={getStaffNavItems('ADMIN')}
    >
      <div className="space-y-6">
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <span className="inline-flex rounded-md bg-university-50 px-2.5 py-1 text-xs font-semibold text-university-600">
                Platform Administrators
              </span>
              <h2 className="text-xl font-bold text-charcoal sm:text-2xl">
                Manage Admin Accounts
              </h2>
              <p className="max-w-2xl text-sm text-slate-600">
                Provision administrator accounts, update profile details, manage
                activation state, and change or recover passwords directly.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setSuccessMessage(null)
                setShowAddModal(true)
              }}
              className="shrink-0 cursor-pointer rounded-lg bg-university-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-university-700"
            >
              + Add Admin
            </button>
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="mt-5 grid gap-3 sm:grid-cols-12"
          >
            <div className="relative sm:col-span-8">
              <label htmlFor="manage-admin-search" className="sr-only">
                Search administrators by name or email
              </label>
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="manage-admin-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search administrators by name or email..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-9 pl-10 text-sm text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('')
                    if (activeSearch) {
                      setLoading(true)
                      setActiveSearch('')
                    }
                  }}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <XIcon className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="manage-admin-status" className="sr-only">
                Filter by account status
              </label>
              <select
                id="manage-admin-status"
                value={statusFilter}
                onChange={(e) => {
                  setLoading(true)
                  setStatusFilter(e.target.value as 'active' | 'inactive' | '')
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-charcoal focus:border-university-600 focus:outline-none"
              >
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </form>
        </section>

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

        {loading && (
          <div
            aria-label="Loading administrator accounts"
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
          >
            {[1, 2, 3].map((row) => (
              <div
                key={row}
                className="h-12 animate-pulse rounded-lg bg-slate-100"
              />
            ))}
          </div>
        )}

        {!loading && !error && adminList.length === 0 && (
          <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-2xs">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-university-50 text-university-600">
              <ShieldCheckIcon className="h-6 w-6" />
            </span>
            <h3 className="mt-4 text-base font-semibold text-charcoal">
              {hasFilters
                ? 'No matching administrator accounts found'
                : 'No administrator accounts found'}
            </h3>
            {hasFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="mt-4 cursor-pointer rounded-lg bg-university-600 px-4 py-2 text-sm font-medium text-white hover:bg-university-700"
              >
                Clear Filters
              </button>
            )}
          </section>
        )}

        {!loading && !error && adminList.length > 0 && (
          <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-slate-200 bg-cool-grey text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-6 py-3.5">Administrator</th>
                    <th className="px-6 py-3.5">Joined</th>
                    <th className="px-6 py-3.5">Status</th>
                    <th className="px-6 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {adminList.map((member) => {
                    const isSelf = member.id === user?.id
                    return (
                      <tr
                        key={member.id}
                        className="transition hover:bg-cool-grey/40"
                      >
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <p className="font-semibold text-charcoal">
                              {member.full_name}
                            </p>
                            {isSelf && (
                              <span className="rounded bg-university-50 px-2 py-0.5 text-[10px] font-bold uppercase text-university-700">
                                You
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500">{member.email}</p>
                        </td>
                        <td className="px-6 py-4 text-xs text-slate-600 tabular-nums">
                          {new Date(member.date_joined).toLocaleDateString()}
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              member.is_active
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {member.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSuccessMessage(null)
                                setEditingMember(member)
                              }}
                              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-charcoal transition hover:bg-university-50 hover:text-university-600"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => openPasswordModal(member)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-university-200 bg-university-50 px-3 py-1.5 text-xs font-semibold text-university-700 transition hover:bg-university-100"
                            >
                              <LockIcon className="h-3.5 w-3.5" />
                              Password
                            </button>
                            {member.is_active ? (
                              <button
                                type="button"
                                disabled={isSelf}
                                title={
                                  isSelf
                                    ? 'You cannot deactivate your own active account'
                                    : undefined
                                }
                                onClick={() => {
                                  setSuccessMessage(null)
                                  setDeactivatingMember(member)
                                }}
                                className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                Deactivate
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={reactivatingId === member.id}
                                onClick={() => void handleReactivate(member)}
                                className="cursor-pointer rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {reactivatingId === member.id
                                  ? 'Activating...'
                                  : 'Reactivate'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-100 md:hidden">
              {adminList.map((member) => {
                const isSelf = member.id === user?.id
                return (
                  <div key={member.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-charcoal">
                          {member.full_name} {isSelf ? '(You)' : ''}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {member.email}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          member.is_active
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {member.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSuccessMessage(null)
                          setEditingMember(member)
                        }}
                        className="flex-1 cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-charcoal"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openPasswordModal(member)}
                        className="flex-1 cursor-pointer rounded-lg border border-university-200 bg-university-50 px-3 py-1.5 text-xs font-semibold text-university-700"
                      >
                        Password
                      </button>
                      {member.is_active ? (
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => {
                            setSuccessMessage(null)
                            setDeactivatingMember(member)
                          }}
                          className="flex-1 cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          Deactivate
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={reactivatingId === member.id}
                          onClick={() => void handleReactivate(member)}
                          className="flex-1 cursor-pointer rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700"
                        >
                          {reactivatingId === member.id
                            ? 'Activating...'
                            : 'Reactivate'}
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )}
      </div>

      {showAddModal && (
        <AddAdminModal
          onClose={() => setShowAddModal(false)}
          onCreated={(created) => {
            setShowAddModal(false)
            setSuccessMessage(
              `Created administrator account for ${created.full_name} (${created.email}).`,
            )
            triggerReload()
          }}
        />
      )}

      {editingMember && (
        <EditAdminModal
          member={editingMember}
          onClose={() => setEditingMember(null)}
          onUpdated={(updated) => {
            setEditingMember(null)
            setSuccessMessage(`Updated administrator ${updated.full_name}.`)
            triggerReload()
          }}
        />
      )}

      {deactivatingMember && (
        <DeactivateAdminModal
          member={deactivatingMember}
          onClose={() => setDeactivatingMember(null)}
          onConfirmed={(updated) => {
            setDeactivatingMember(null)
            setSuccessMessage(`Deactivated ${updated.full_name}.`)
            triggerReload()
          }}
        />
      )}

      {passwordTarget && (
        <UserPasswordModal
          target={passwordTarget}
          onClose={() => setPasswordTarget(null)}
          onCompleted={(res) => {
            setSuccessMessage(res.detail)
          }}
        />
      )}
    </DashboardLayout>
  )
}
