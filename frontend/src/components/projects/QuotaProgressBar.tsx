interface QuotaProgressBarProps {
  confirmed?: number
  reserved?: number
  max?: number
  compact?: boolean
  showLegend?: boolean
  className?: string
}

export function QuotaProgressBar({
  confirmed = 0,
  reserved = 0,
  max = 5,
  compact = false,
  showLegend = false,
  className = '',
}: QuotaProgressBarProps) {
  const safeMax = Math.max(1, max)
  const safeConfirmed = Math.max(0, Math.min(confirmed, safeMax))
  const safeReserved = Math.max(0, Math.min(reserved, safeMax - safeConfirmed))
  const available = Math.max(0, safeMax - safeConfirmed - safeReserved)

  const confirmedPct = Math.round((safeConfirmed / safeMax) * 100)
  const reservedPct = Math.round((safeReserved / safeMax) * 100)

  return (
    <div className={className}>
      <div
        role="progressbar"
        aria-valuenow={safeConfirmed + safeReserved}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-label={`Supervision quota usage: ${safeConfirmed} confirmed, ${safeReserved} reserved, ${available} open of ${safeMax} maximum slots`}
        className={`flex w-full overflow-hidden rounded-full bg-slate-200/85 ring-1 ring-slate-900/5 ${
          compact ? 'h-1.5' : 'h-2'
        }`}
      >
        {safeConfirmed > 0 && (
          <div
            className="h-full bg-emerald-600 transition-all duration-300"
            style={{ width: `${confirmedPct}%` }}
            title={`${safeConfirmed} Confirmed`}
          />
        )}
        {safeReserved > 0 && (
          <div
            className="h-full bg-amber-400 transition-all duration-300"
            style={{ width: `${reservedPct}%` }}
            title={`${safeReserved} Reserved`}
          />
        )}
      </div>

      {showLegend && (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-600 tabular-nums">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="h-2 w-2 rounded-full bg-emerald-600" />
              {safeConfirmed} Confirmed
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              {safeReserved} Reserved
            </span>
          </div>
          <span className="font-semibold text-charcoal">
            {available} Open / {safeMax} Max
          </span>
        </div>
      )}
    </div>
  )
}
