import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchDefenses, fetchMilestoneTemplates } from '../../api/projects'
import type {
  AcademicTerm,
  DefenseSession,
  MilestoneTemplate,
} from '../../types/project'
import { formatDepartmentLabel } from '../../utils/profile'
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from '../icons'

interface CalendarEventItem {
  id: string
  dateKey: string
  kind: 'DEFENSE' | 'MILESTONE'
  title: string
  subtitle: string
  timeLabel: string
  to: string
  sortMs: number
}

interface AcademicCalendarCardProps {
  activeTerm?: AcademicTerm | null
  onOpenTemplatesTab?: () => void
  schedulePath?: string
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function AcademicCalendarCard({
  activeTerm = null,
  onOpenTemplatesTab,
  schedulePath = '/admin/defenses',
}: AcademicCalendarCardProps) {
  const [today] = useState(() => new Date())
  const todayKey = toLocalDateKey(today)

  const [viewYear, setViewYear] = useState(() => today.getFullYear())
  const [viewMonth, setViewMonth] = useState(() => today.getMonth())
  const [selectedDateKey, setSelectedDateKey] = useState(() => todayKey)

  const [defenses, setDefenses] = useState<DefenseSession[]>([])
  const [templates, setTemplates] = useState<MilestoneTemplate[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      fetchDefenses(controller.signal).catch(() => ({ defenses: [] })),
      fetchMilestoneTemplates({ include_inactive: false }, controller.signal).catch(
        () => null,
      ),
    ])
      .then(([defRes, tplRes]) => {
        if (controller.signal.aborted) return
        setDefenses(defRes.defenses ?? [])
        setTemplates(tplRes?.templates ?? [])
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [])

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>()

    for (const def of defenses) {
      if (def.status === 'CANCELLED' || !def.scheduled_at) continue
      const dt = new Date(def.scheduled_at)
      if (Number.isNaN(dt.getTime())) continue
      const key = toLocalDateKey(dt)
      const list = map.get(key) ?? []
      list.push({
        id: `def-${def.id}`,
        dateKey: key,
        kind: 'DEFENSE',
        title: def.project.title,
        subtitle: `${def.project.team.name} · ${def.location_or_link}`,
        timeLabel: dt.toLocaleTimeString(undefined, {
          hour: 'numeric',
          minute: '2-digit',
        }),
        to: `/defenses/${def.id}/evaluate`,
        sortMs: dt.getTime(),
      })
      map.set(key, list)
    }

    for (const tpl of templates) {
      if (!tpl.due_date || !tpl.is_active) continue
      const dt = new Date(tpl.due_date)
      if (Number.isNaN(dt.getTime())) continue
      const key = toLocalDateKey(dt)
      const list = map.get(key) ?? []
      list.push({
        id: `tpl-${tpl.id}`,
        dateKey: key,
        kind: 'MILESTONE',
        title: `${tpl.title} Due`,
        subtitle: `${formatDepartmentLabel(tpl.department)} · ${tpl.stage_kind_display}`,
        timeLabel: dt.toLocaleTimeString(undefined, {
          hour: 'numeric',
          minute: '2-digit',
        }),
        to: '/dashboard/admin?tab=templates',
        sortMs: dt.getTime(),
      })
      map.set(key, list)
    }

    for (const [k, list] of map.entries()) {
      list.sort((a, b) => a.sortMs - b.sortMs)
      map.set(k, list)
    }
    return map
  }, [defenses, templates])

  const nextUpcomingEvent = useMemo(() => {
    const startOfToday = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
    ).getTime()
    const all: CalendarEventItem[] = []
    for (const items of eventsByDate.values()) {
      all.push(...items)
    }
    all.sort((a, b) => a.sortMs - b.sortMs)
    return all.find((item) => item.sortMs >= startOfToday) ?? all[0] ?? null
  }, [eventsByDate, today])

  const monthLabel = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    })
  }, [viewYear, viewMonth])

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1)
    const startWeekday = firstOfMonth.getDay()
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate()

    const totalSlots = startWeekday + daysInMonth <= 35 ? 35 : 42
    const cells: {
      dateKey: string
      dayNumber: number
      inCurrentMonth: boolean
    }[] = []

    for (let i = 0; i < totalSlots; i += 1) {
      let dt: Date
      let inCurrentMonth = true
      if (i < startWeekday) {
        const day = daysInPrevMonth - startWeekday + i + 1
        dt = new Date(viewYear, viewMonth - 1, day)
        inCurrentMonth = false
      } else if (i >= startWeekday + daysInMonth) {
        const day = i - (startWeekday + daysInMonth) + 1
        dt = new Date(viewYear, viewMonth + 1, day)
        inCurrentMonth = false
      } else {
        const day = i - startWeekday + 1
        dt = new Date(viewYear, viewMonth, day)
      }
      cells.push({
        dateKey: toLocalDateKey(dt),
        dayNumber: dt.getDate(),
        inCurrentMonth,
      })
    }
    return cells
  }, [viewYear, viewMonth])

  const selectedEvents = eventsByDate.get(selectedDateKey) ?? []
  const selectedDateDisplay = useMemo(() => {
    const parts = selectedDateKey.split('-').map(Number)
    if (parts.length !== 3) return selectedDateKey
    const dt = new Date(parts[0], parts[1] - 1, parts[2])
    return dt.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    })
  }, [selectedDateKey])

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1)
      setViewMonth(11)
    } else {
      setViewMonth((m) => m - 1)
    }
  }

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1)
      setViewMonth(0)
    } else {
      setViewMonth((m) => m + 1)
    }
  }

  const goToday = () => {
    setViewYear(today.getFullYear())
    setViewMonth(today.getMonth())
    setSelectedDateKey(todayKey)
  }

  const jumpToEvent = (ev: CalendarEventItem) => {
    const dt = new Date(ev.sortMs)
    setViewYear(dt.getFullYear())
    setViewMonth(dt.getMonth())
    setSelectedDateKey(ev.dateKey)
  }

  return (
    <section
      data-card-tier="leaf"
      aria-label="Academic and Defense Calendar"
      className="dashboard-card-surface flex flex-col justify-between rounded-2xl border border-university-200/75 p-5"
    >
      <div>
        {/* Card Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-base font-semibold text-charcoal">
                Academic Calendar
              </h3>
              {activeTerm && (
                <span className="truncate rounded-md bg-university-50 px-1.5 py-0.5 text-[10px] font-semibold text-university-700">
                  {activeTerm.name}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              {monthLabel}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="cursor-pointer rounded-lg border border-slate-200 bg-white p-1 text-slate-600 transition hover:bg-cool-grey hover:text-charcoal"
            >
              <ChevronLeftIcon className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-university-700 transition hover:bg-university-50"
            >
              Today
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="cursor-pointer rounded-lg border border-slate-200 bg-white p-1 text-slate-600 transition hover:bg-cool-grey hover:text-charcoal"
            >
              <ChevronRightIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Weekday Header Row */}
        <div className="mt-3 grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map((day) => (
            <span
              key={day}
              className="text-[10px] font-bold uppercase tracking-wider text-slate-400"
            >
              {day}
            </span>
          ))}
        </div>

        {/* Month Grid */}
        <div className="mt-1 grid grid-cols-7 gap-1">
          {calendarCells.map((cell) => {
            const cellEvents = eventsByDate.get(cell.dateKey) ?? []
            const hasDefense = cellEvents.some((e) => e.kind === 'DEFENSE')
            const hasMilestone = cellEvents.some((e) => e.kind === 'MILESTONE')
            const isToday = cell.dateKey === todayKey
            const isSelected = cell.dateKey === selectedDateKey

            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() => {
                  setSelectedDateKey(cell.dateKey)
                  if (!cell.inCurrentMonth) {
                    const [y, m] = cell.dateKey.split('-').map(Number)
                    if (y && m) {
                      setViewYear(y)
                      setViewMonth(m - 1)
                    }
                  }
                }}
                title={
                  cellEvents.length > 0
                    ? cellEvents.map((e) => `${e.timeLabel} · ${e.title}`).join('\n')
                    : undefined
                }
                className={`relative flex h-7 w-full cursor-pointer flex-col items-center justify-center rounded-lg text-[11px] font-medium tabular-nums transition ${
                  isSelected
                    ? 'bg-university-600 font-bold text-white shadow-2xs'
                    : isToday
                      ? 'bg-university-50 font-bold text-university-700 ring-1 ring-university-300 hover:bg-university-100'
                      : cell.inCurrentMonth
                        ? 'text-charcoal hover:bg-cool-grey'
                        : 'text-slate-300 hover:bg-slate-50'
                }`}
              >
                <span className="leading-none">{cell.dayNumber}</span>
                {(hasDefense || hasMilestone) && (
                  <span className="mt-0.5 flex items-center gap-0.5">
                    {hasDefense && (
                      <span
                        className={`h-1 w-1 rounded-full ${
                          isSelected ? 'bg-sky-200' : 'bg-cyan-500'
                        }`}
                      />
                    )}
                    {hasMilestone && (
                      <span
                        className={`h-1 w-1 rounded-full ${
                          isSelected ? 'bg-amber-200' : 'bg-amber-500'
                        }`}
                      />
                    )}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Selected Day Schedule Details */}
      <div className="mt-3 border-t border-slate-100 pt-2.5">
        {loading ? (
          <div className="h-8 animate-pulse rounded-lg bg-slate-100" />
        ) : selectedEvents.length > 0 ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-charcoal">
                {selectedDateDisplay} Events
              </span>
              <span className="rounded-full bg-university-50 px-2 py-0.5 text-[10px] font-bold text-university-700 tabular-nums">
                {selectedEvents.length}
              </span>
            </div>
            <div className="max-h-20 space-y-1 overflow-y-auto pr-0.5">
              {selectedEvents.map((ev) =>
                ev.kind === 'MILESTONE' && onOpenTemplatesTab ? (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={onOpenTemplatesTab}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-amber-200/70 bg-amber-50/70 px-2 py-1 text-left text-[11px] transition hover:bg-amber-100/70"
                  >
                    <span className="truncate font-semibold text-amber-950">
                      {ev.title}
                    </span>
                    <span className="shrink-0 text-[10px] font-medium text-amber-700 tabular-nums">
                      {ev.timeLabel}
                    </span>
                  </button>
                ) : (
                  <Link
                    key={ev.id}
                    to={ev.to}
                    className="flex items-center justify-between gap-2 rounded-lg border border-cyan-200/70 bg-cyan-50/70 px-2 py-1 text-[11px] transition hover:bg-cyan-100/70"
                  >
                    <span className="truncate font-semibold text-cyan-950">
                      {ev.title}
                    </span>
                    <span className="shrink-0 text-[10px] font-medium text-cyan-700 tabular-nums">
                      {ev.timeLabel}
                    </span>
                  </Link>
                ),
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
              <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              {nextUpcomingEvent ? (
                <span className="truncate">
                  Next: <strong className="text-charcoal">{nextUpcomingEvent.title}</strong> ({nextUpcomingEvent.dateKey})
                </span>
              ) : (
                <span>No defenses or deadlines on {selectedDateDisplay}</span>
              )}
            </span>
            {nextUpcomingEvent && (
              <button
                type="button"
                onClick={() => jumpToEvent(nextUpcomingEvent)}
                className="shrink-0 cursor-pointer font-semibold text-university-600 hover:underline"
              >
                Jump
              </button>
            )}
          </div>
        )}

        <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-500" />
              Defenses
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              Milestones
            </span>
          </div>
          <Link
            to={schedulePath}
            className="font-semibold text-university-600 hover:underline"
          >
            Schedule &rarr;
          </Link>
        </div>
      </div>
    </section>
  )
}
