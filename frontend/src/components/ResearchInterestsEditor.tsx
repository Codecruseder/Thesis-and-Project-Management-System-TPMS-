import { useState } from 'react'
import { BookOpenIcon, PlusIcon, TrashIcon } from './icons'

interface ResearchInterestsEditorProps {
  title?: string
  subtitle?: string
  interests: string[]
  onChangeInterests: (items: string[]) => void
}

export function ResearchInterestsEditor({
  title = 'Research Interests',
  subtitle = 'Displayed in top-down standard boxed list order on your profile',
  interests,
  onChangeInterests,
}: ResearchInterestsEditorProps) {
  const [newInterest, setNewInterest] = useState('')

  const handleAddInterest = () => {
    const trimmed = newInterest.trim()
    if (!trimmed) return
    const exists = interests.some(
      (item) => item.toLowerCase() === trimmed.toLowerCase(),
    )
    if (!exists) {
      onChangeInterests([...interests, trimmed])
    }
    setNewInterest('')
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-cool-grey/50 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
        <div className="flex items-center gap-2">
          <BookOpenIcon className="h-4.5 w-4.5 text-university-600" />
          <div>
            <h4 className="text-sm font-bold text-charcoal">{title}</h4>
            <p className="text-xs text-slate-500">{subtitle}</p>
          </div>
        </div>
        <span className="rounded-full bg-university-50 px-2.5 py-0.5 text-xs font-semibold text-university-700">
          {interests.filter((i) => i.trim()).length} Topics
        </span>
      </div>

      <ul className="mt-4 space-y-2.5">
        {interests.map((interest, idx) => (
          <li
            key={`interest-${idx}`}
            className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-university-600 text-xs font-bold text-white tabular-nums">
              {String(idx + 1).padStart(2, '0')}
            </span>
            <input
              type="text"
              aria-label={`Research interest ${idx + 1}`}
              value={interest}
              onChange={(e) => {
                const next = [...interests]
                next[idx] = e.target.value
                onChangeInterests(next)
              }}
              placeholder="e.g., Distributed Consensus & Cloud Security"
              className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm text-charcoal focus:border-university-600 focus:outline-none"
            />
            <button
              type="button"
              onClick={() =>
                onChangeInterests(interests.filter((_, i) => i !== idx))
              }
              aria-label={`Remove research interest ${idx + 1}`}
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 transition hover:bg-red-100"
            >
              <TrashIcon className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={newInterest}
          onChange={(e) => setNewInterest(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              handleAddInterest()
            }
          }}
          placeholder="Add a research topic (e.g., Retrieval-Augmented Generation)..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-charcoal focus:border-university-600 focus:outline-none"
        />
        <button
          type="button"
          onClick={handleAddInterest}
          className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-university-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-university-700"
        >
          <PlusIcon className="h-4 w-4" />
          Add Topic
        </button>
      </div>
    </div>
  )
}
