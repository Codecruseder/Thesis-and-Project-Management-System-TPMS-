import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangleIcon } from './icons'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
  errorMessage: string
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage:
        error?.message || 'An unexpected interface error occurred.',
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled TPMS view error:', error, info)
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' })
  }

  private handleGoHome = () => {
    this.setState({ hasError: false, errorMessage: '' })
    window.location.assign('/')
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="dashboard-canvas flex min-h-screen items-center justify-center px-4 py-12">
          <div className="dashboard-card-surface max-w-md rounded-2xl border border-slate-200/90 p-8 text-center shadow-sm">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 text-rose-600 ring-1 ring-rose-200">
              <AlertTriangleIcon className="h-6 w-6" />
            </span>
            <h1 className="mt-4 text-lg font-bold text-charcoal">
              Something went wrong loading this view
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              {this.state.errorMessage}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={this.handleReset}
                className="cursor-pointer rounded-xl bg-university-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-university-700"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={this.handleGoHome}
                className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-charcoal transition hover:bg-slate-50"
              >
                Return Home
              </button>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
