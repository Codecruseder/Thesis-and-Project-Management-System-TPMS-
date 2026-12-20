import { useEffect, useId, useState } from 'react'
import { NOTIFICATIONS_REFRESH_EVENT } from '../api/auth'
import { fetchMySubmissionActivity } from '../api/projects'
import type { SubmissionActivityResponse } from '../types/project'
import { ActivityIcon } from './icons'

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`

  let path = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(points.length - 1, i + 2)]

    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = p1.y + (p2.y - p0.y) / 6
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = p2.y - (p3.y - p1.y) / 6

    path += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`
  }
  return path
}

export function StudentSubmissionActivityCard() {
  const gradientId = useId().replace(/:/g, '')
  const [range, setRange] = useState<'12w' | '6m'>('12w')
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
  const [activity, setActivity] = useState<SubmissionActivityResponse | null>(
    null,
  )
  const [loading, setLoading] = useState(true)
  const [reloadNonce, setReloadNonce] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetchMySubmissionActivity(range, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setActivity(res)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setActivity({
            range,
            total_submits: 0,
            current_streak_weeks: 0,
            current_streak: 0,
            peak_week: 0,
            series: [],
          })
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    const handleRefresh = () => setReloadNonce((n) => n + 1)
    window.addEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
    window.addEventListener('focus', handleRefresh)
    return () => {
      controller.abort()
      window.removeEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh)
      window.removeEventListener('focus', handleRefresh)
    }
  }, [range, reloadNonce])

  const series = activity?.series ?? []
  const total = activity?.total_submits ?? 0
  const streak =
    range === '12w'
      ? (activity?.current_streak_weeks ?? 0)
      : (activity?.current_streak ?? activity?.current_streak_weeks ?? 0)
  const peak = activity?.peak_week ?? 0

  const chartWidth = 360
  const chartHeight = 148
  const padLeft = 26
  const padRight = 12
  const padTop = 14
  const padBottom = 24
  const innerWidth = chartWidth - padLeft - padRight
  const innerHeight = chartHeight - padTop - padBottom

  const maxY = Math.max(4, ...series.map((d) => d.submissions))
  const midY = Math.round(maxY / 2)

  const coords = series.map((item, idx) => {
    const ratioX = series.length > 1 ? idx / (series.length - 1) : 0.5
    const x = padLeft + ratioX * innerWidth
    const y = padTop + innerHeight - (item.submissions / maxY) * innerHeight
    return { x, y, ...item }
  })

  const linePath = buildSmoothPath(coords)
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(2)} ${(padTop + innerHeight).toFixed(2)} L ${coords[0].x.toFixed(2)} ${(padTop + innerHeight).toFixed(2)} Z`
      : ''

  const activePoint =
    coords.length > 0
      ? hoveredIndex !== null
        ? coords[hoveredIndex]
        : coords[coords.length - 1]
      : null

  return (
    <section className="dashboard-card-surface overflow-hidden rounded-2xl border border-university-200/75 border-t-[3px] border-t-university-600 p-6 shadow-2xs">
      <div className="-mx-6 -mt-6 mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-university-100/90 bg-gradient-to-r from-[#e7effd] via-[#f3f7ff] to-white px-6 py-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-university-600 to-navy-950 text-white shadow-xs">
            <ActivityIcon className="h-4.5 w-4.5" />
          </span>
          <div>
            <h2 className="text-base font-bold text-navy-950">
              Thesis &amp; Project Activity
            </h2>
            <p className="text-[11px] text-slate-600">
              Live immutable upload cadence
            </p>
          </div>
        </div>

        <div
          className="inline-flex rounded-lg border border-university-200/80 bg-white/90 p-0.5 text-[11px] font-semibold"
          role="tablist"
          aria-label="Submission activity range"
        >
          <button
            type="button"
            role="tab"
            aria-selected={range === '12w'}
            onClick={() => {
              setLoading(true)
              setRange('12w')
              setHoveredIndex(null)
            }}
            className={`cursor-pointer rounded-md px-2.5 py-1 transition ${
              range === '12w'
                ? 'bg-university-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-charcoal'
            }`}
          >
            12W
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={range === '6m'}
            onClick={() => {
              setLoading(true)
              setRange('6m')
              setHoveredIndex(null)
            }}
            className={`cursor-pointer rounded-md px-2.5 py-1 transition ${
              range === '6m'
                ? 'bg-university-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-charcoal'
            }`}
          >
            6M
          </button>
        </div>
      </div>

      {/* Summary KPI pills */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="info-box-3d rounded-xl border border-slate-200/85 bg-white/95 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Submits
          </p>
          <p className="mt-0.5 text-base font-bold text-charcoal tabular-nums">
            {total}
          </p>
        </div>
        <div className="info-box-3d rounded-xl border border-emerald-200/80 bg-emerald-50/75 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
            Streak
          </p>
          <p className="mt-0.5 text-base font-bold text-emerald-800 tabular-nums">
            {streak} {range === '12w' ? 'wks' : 'mos'}
          </p>
        </div>
        <div className="info-box-3d rounded-xl border border-university-200/80 bg-university-50/75 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-university-700">
            Peak
          </p>
          <p className="mt-0.5 text-base font-bold text-university-800 tabular-nums">
            {peak}
          </p>
        </div>
      </div>

      {/* Active Point Live Readout */}
      {activePoint && (
        <div className="mt-3 flex items-center justify-between rounded-lg border border-university-100 bg-university-50/70 px-3 py-1.5 text-xs">
          <span className="font-medium text-slate-600">
            {activePoint.range_label}
          </span>
          <span className="font-bold text-university-700 tabular-nums">
            {activePoint.submissions}{' '}
            {activePoint.submissions === 1 ? 'submission' : 'submissions'}
          </span>
        </div>
      )}

      {/* Responsive Line & Area Graph */}
      <div className="mt-3 rounded-xl border border-slate-200/80 bg-gradient-to-b from-university-50/35 to-white p-2.5">
        {loading && coords.length === 0 ? (
          <div className="h-40 w-full animate-pulse rounded-lg bg-slate-100" />
        ) : (
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            className="h-40 w-full overflow-visible"
            role="img"
            aria-label="Student project and thesis submission activity line chart"
          >
            <defs>
              <linearGradient
                id={`${gradientId}-area`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor="#1756b3" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#1756b3" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient
                id={`${gradientId}-stroke`}
                x1="0"
                y1="0"
                x2="1"
                y2="0"
              >
                <stop offset="0%" stopColor="#2563eb" />
                <stop offset="100%" stopColor="#1756b3" />
              </linearGradient>
            </defs>

            {/* Horizontal dashed reference lines */}
            {[
              { val: maxY, y: padTop },
              { val: midY, y: padTop + innerHeight / 2 },
              { val: 0, y: padTop + innerHeight },
            ].map((tick) => (
              <g key={tick.val}>
                <line
                  x1={padLeft}
                  x2={chartWidth - padRight}
                  y1={tick.y}
                  y2={tick.y}
                  stroke="#e2e8f0"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 6}
                  y={tick.y + 3}
                  textAnchor="end"
                  className="fill-slate-400 text-[9px] font-medium"
                >
                  {tick.val}
                </text>
              </g>
            ))}

            {/* Area under line */}
            {areaPath && (
              <path d={areaPath} fill={`url(#${gradientId}-area)`} />
            )}

            {/* Smooth line curve */}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke={`url(#${gradientId}-stroke)`}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Active vertical guide */}
            {activePoint && (
              <line
                x1={activePoint.x}
                x2={activePoint.x}
                y1={padTop}
                y2={padTop + innerHeight}
                stroke="#93c5fd"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
            )}

            {/* Interactive nodes + X axis labels */}
            {coords.map((pt, idx) => {
              const isActive =
                hoveredIndex !== null
                  ? hoveredIndex === idx
                  : idx === coords.length - 1
              const showXLabel =
                range === '6m' ||
                idx === 0 ||
                idx === coords.length - 1 ||
                idx % 2 === 1

              return (
                <g key={pt.label}>
                  {showXLabel && (
                    <text
                      x={pt.x}
                      y={chartHeight - 6}
                      textAnchor="middle"
                      className={`text-[9px] font-medium ${
                        isActive
                          ? 'fill-university-700 font-bold'
                          : 'fill-slate-400'
                      }`}
                    >
                      {pt.label}
                    </text>
                  )}

                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isActive ? 4.5 : 3}
                    fill={isActive ? '#1756b3' : '#ffffff'}
                    stroke="#1756b3"
                    strokeWidth={isActive ? 2.5 : 2}
                  />

                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={12}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIndex(idx)}
                    onMouseLeave={() => setHoveredIndex(null)}
                    onFocus={() => setHoveredIndex(idx)}
                    onBlur={() => setHoveredIndex(null)}
                    tabIndex={0}
                    aria-label={`${pt.range_label}: ${pt.submissions} submissions`}
                  />
                </g>
              )
            })}
          </svg>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          {total === 0
            ? 'Upload your first proposal or milestone draft to start tracking activity'
            : 'Tracked from immutable milestone versions'}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 font-medium text-emerald-700">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Synced Live
        </span>
      </div>
    </section>
  )
}
