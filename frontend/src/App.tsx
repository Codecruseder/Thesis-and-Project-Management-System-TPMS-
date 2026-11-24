import { useEffect, useState } from 'react'
import {
  API_BASE_URL,
  fetchHealthStatus,
  type HealthCheckResult,
} from './api/health'

type ConnectionState =
  | { kind: 'loading' }
  | { kind: 'ready'; result: HealthCheckResult }
  | { kind: 'error'; message: string }

const PLANNED_MODULES = [
  {
    title: 'Student Teams',
    description: 'Create capstone groups, invite peers, and manage project roles.',
  },
  {
    title: 'Faculty Discovery',
    description: 'Browse advisors by research interests and submit supervision requests.',
  },
  {
    title: 'Milestones & Rubrics',
    description: 'Submit proposals, track deliverables, and receive structured evaluations.',
  },
  {
    title: 'Defense Scheduling',
    description: 'Coordinate panels, defense slots, and final assessment workflows.',
  },
]

function App() {
  const [state, setState] = useState<ConnectionState>({ kind: 'loading' })
  const [refreshCount, setRefreshCount] = useState(0)

  const handleRecheck = () => {
    setState({ kind: 'loading' })
    setRefreshCount((count) => count + 1)
  }

  useEffect(() => {
    const controller = new AbortController()
    fetchHealthStatus(controller.signal)
      .then((result) => {
        setState({ kind: 'ready', result })
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to reach the Django API server.'
        setState({ kind: 'error', message })
      })
    return () => controller.abort()
  }, [refreshCount])

  const isHealthy =
    state.kind === 'ready' &&
    state.result.httpStatus === 200 &&
    state.result.data.status === 'ok'

  const isDegraded =
    state.kind === 'ready' && state.result.data.status !== 'ok'

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
              CC
            </span>
            <div>
              <p className="text-base font-semibold text-slate-900">
                CapstoneConnect
              </p>
              <p className="text-xs text-slate-500">
                University Thesis &amp; Capstone Management
              </p>
            </div>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
            Foundation Setup
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-6 py-10">
        <section className="space-y-3">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Academic Project Lifecycle Platform
          </h1>
          <p className="max-w-2xl text-base text-slate-600">
            Initial full-stack foundation connecting a React + TypeScript +
            Tailwind CSS frontend with a Django REST Framework and PostgreSQL
            backend.
          </p>
        </section>

        <section
          aria-live="polite"
          className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Backend API Connection Status
              </h2>
              <p className="text-sm text-slate-500">
                Endpoint:{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-800">
                  {API_BASE_URL}/api/health/
                </code>
              </p>
            </div>

            <button
              type="button"
              onClick={handleRecheck}
              disabled={state.kind === 'loading'}
              className="cursor-pointer rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {state.kind === 'loading' ? 'Checking...' : 'Re-check API'}
            </button>
          </div>

          <div className="mt-4">
            {state.kind === 'loading' && (
              <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-500" />
                Checking connection to Django backend...
              </div>
            )}

            {isHealthy && state.kind === 'ready' && (
              <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex items-center gap-2.5 text-sm font-semibold text-emerald-900">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                  Connected to Django API &amp; PostgreSQL
                </div>
                <dl className="grid gap-2 text-xs text-emerald-800 sm:grid-cols-3">
                  <div>
                    <dt className="font-medium text-emerald-700">Service</dt>
                    <dd>{state.result.data.service}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-emerald-700">Database</dt>
                    <dd className="capitalize">{state.result.data.database}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-emerald-700">Checked At</dt>
                    <dd>
                      {new Date(state.result.data.timestamp).toLocaleTimeString()}
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {isDegraded && state.kind === 'ready' && (
              <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <div className="flex items-center gap-2.5 font-semibold">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                  Django API reachable, but PostgreSQL is disconnected (HTTP{' '}
                  {state.result.httpStatus})
                </div>
                {state.result.data.detail && (
                  <p className="font-mono text-xs text-amber-800">
                    {state.result.data.detail}
                  </p>
                )}
              </div>
            )}

            {state.kind === 'error' && (
              <div className="space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
                <div className="flex items-center gap-2.5 font-semibold">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
                  Disconnected from Django API
                </div>
                <p className="text-xs text-rose-800">{state.message}</p>
                <p className="text-xs text-rose-700">
                  Ensure the Django server is running on{' '}
                  <code className="rounded bg-rose-100 px-1 py-0.5">
                    {API_BASE_URL}
                  </code>{' '}
                  and CORS allows this origin.
                </p>
              </div>
            )}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Planned Platform Modules
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {PLANNED_MODULES.map((mod) => (
              <div
                key={mod.title}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <h3 className="font-semibold text-slate-900">{mod.title}</h3>
                <p className="mt-1 text-sm text-slate-600">{mod.description}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}

export default App
