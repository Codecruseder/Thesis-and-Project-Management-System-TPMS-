import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../../api/client'
import { applyToJoinTeam, searchTeams } from '../../api/teams'
import type { TeamSearchResponse, TeamSearchResult } from '../../types/team'
import { SearchIcon, UsersIcon } from '../icons'
import { TeamStatusBadge } from './TeamStatusBadge'

interface SearchJoinTeamsPanelProps {
  hasActiveTeam: boolean
  activeTeamName?: string | null
  onRequestSubmitted: (teamName: string) => void
}

export function SearchJoinTeamsPanel({
  hasActiveTeam,
  activeTeamName,
  onRequestSubmitted,
}: SearchJoinTeamsPanelProps) {
  const [searchInput, setSearchInput] = useState('')
  const [activeQuery, setActiveQuery] = useState('')
  const [results, setResults] = useState<TeamSearchResult[]>([])
  const [serverHasActiveTeam, setServerHasActiveTeam] = useState(hasActiveTeam)
  const [messages, setMessages] = useState<Record<number, string>>({})
  const [loading, setLoading] = useState(true)
  const [submittingId, setSubmittingId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const next = searchInput.trim()
    if (next === activeQuery) return
    const timer = window.setTimeout(() => {
      setLoading(true)
      setActiveQuery(next)
    }, 220)
    return () => window.clearTimeout(timer)
  }, [activeQuery, searchInput])

  useEffect(() => {
    const controller = new AbortController()
    searchTeams(activeQuery, controller.signal)
      .then((res: TeamSearchResponse) => {
        if (controller.signal.aborted) return
        setResults(res.teams)
        setServerHasActiveTeam(res.has_active_team)
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to search existing teams.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [activeQuery])

  const inActiveTeam = hasActiveTeam || serverHasActiveTeam

  const handleSubmitSearch = (e: FormEvent) => {
    e.preventDefault()
    const next = searchInput.trim()
    if (next !== activeQuery) {
      setLoading(true)
      setActiveQuery(next)
    }
  }

  const handleApply = async (team: TeamSearchResult) => {
    setError(null)
    setSubmittingId(team.id)
    try {
      const created = await applyToJoinTeam(
        team.id,
        (messages[team.id] ?? '').trim(),
      )
      setResults((prev) =>
        prev.map((item) =>
          item.id === team.id
            ? { ...item, my_pending_join_request_id: created.id }
            : item,
        ),
      )
      setMessages((prev) => ({ ...prev, [team.id]: '' }))
      onRequestSubmitted(team.name)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to submit join request.',
      )
    } finally {
      setSubmittingId(null)
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-university-50 text-university-600">
            <UsersIcon className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-university-600">
              Team Discovery
            </p>
            <h2 className="text-base font-bold text-charcoal sm:text-lg">
              Search &amp; Join Teams
            </h2>
            <p className="text-xs text-slate-500">
              Find active student capstone or thesis teams by name and apply to
              join a group with open slots.
            </p>
          </div>
        </div>

        <span className="rounded-full bg-university-50 px-3 py-1 text-xs font-semibold text-university-700 tabular-nums">
          {results.length} {results.length === 1 ? 'Team' : 'Teams'}
        </span>
      </div>

      {inActiveTeam && (
        <div
          role="status"
          className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900"
        >
          You are currently in{' '}
          <strong>{activeTeamName || 'an active team'}</strong>. Leave your
          current team first before applying to join another team.
        </div>
      )}

      <form onSubmit={handleSubmitSearch} className="mt-4 flex gap-2.5">
        <div className="relative flex-1">
          <label htmlFor="team-name-search" className="sr-only">
            Search teams by name
          </label>
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            id="team-name-search"
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search active teams by team name or department..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3 pl-10 text-sm text-charcoal placeholder:text-slate-400 focus:border-university-600 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="cursor-pointer rounded-xl bg-university-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-university-700"
        >
          Search
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="h-36 animate-pulse rounded-xl bg-slate-100"
            />
          ))}
        </div>
      ) : results.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-cool-grey/60 p-8 text-center">
          <p className="text-sm font-semibold text-charcoal">
            No matching teams found
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Try searching another team name or create a new team of your own.
          </p>
        </div>
      ) : (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {results.map((team) => {
            const isFull = team.member_count >= team.max_members
            const alreadyRequested = team.my_pending_join_request_id !== null
            const disabled =
              inActiveTeam ||
              team.is_roster_locked ||
              isFull ||
              alreadyRequested ||
              submittingId === team.id

            let disabledHint = ''
            if (inActiveTeam) {
              disabledHint =
                'Leave your current team before applying to join another team.'
            } else if (team.is_roster_locked) {
              disabledHint = 'Roster locked while an active project is in progress.'
            } else if (isFull) {
              disabledHint = 'This team has reached its maximum member limit.'
            } else if (alreadyRequested) {
              disabledHint = 'Join request already sent and awaiting leader review.'
            }

            return (
              <article
                key={team.id}
                className="info-box-3d flex flex-col justify-between rounded-xl border border-slate-200/80 bg-cool-grey/50 p-4 sm:p-5"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-charcoal sm:text-base">
                      {team.name}
                    </h3>
                    <TeamStatusBadge status={team.status} />
                  </div>

                  <p className="mt-1 text-xs text-slate-600">
                    {team.department} &middot; Leader:{' '}
                    {team.leader_id ? (
                      <Link
                        to={`/students/${team.leader_id}`}
                        className="font-semibold text-university-600 hover:underline"
                      >
                        {team.leader_name}
                      </Link>
                    ) : (
                      <strong className="text-charcoal">{team.leader_name}</strong>
                    )}
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-md bg-white px-2.5 py-1 font-semibold text-charcoal ring-1 ring-slate-200 tabular-nums">
                      Members: {team.member_count} / {team.max_members}
                    </span>
                    {team.is_roster_locked && (
                      <span className="rounded-md bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 ring-1 ring-amber-200">
                        Roster Locked
                      </span>
                    )}
                    {isFull && (
                      <span className="rounded-md bg-slate-100 px-2.5 py-1 font-semibold text-slate-600">
                        Full
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 space-y-2 border-t border-slate-200/70 pt-3">
                  {!inActiveTeam && !alreadyRequested && !team.is_roster_locked && !isFull && (
                    <input
                      type="text"
                      value={messages[team.id] ?? ''}
                      onChange={(e) =>
                        setMessages((prev) => ({
                          ...prev,
                          [team.id]: e.target.value,
                        }))
                      }
                      placeholder="Short note to team leader (optional)..."
                      maxLength={500}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-charcoal focus:border-university-600 focus:outline-none"
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {disabledHint ? (
                      <p className="text-[11px] font-medium text-slate-500">
                        {disabledHint}
                      </p>
                    ) : (
                      <span className="text-[11px] text-slate-500">
                        Min {team.min_members} members to form
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={disabled}
                      title={disabledHint || undefined}
                      onClick={() => void handleApply(team)}
                      className={
                        disabled
                          ? 'cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-500'
                          : 'cursor-pointer rounded-lg bg-university-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-university-700'
                      }
                    >
                      {submittingId === team.id
                        ? 'Applying...'
                        : alreadyRequested
                          ? 'Request Pending'
                          : 'Apply to Join'}
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
