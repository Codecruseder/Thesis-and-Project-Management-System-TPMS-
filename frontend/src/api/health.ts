export interface HealthStatusResponse {
  status: 'ok' | 'degraded'
  service: string
  database: 'connected' | 'disconnected'
  timestamp: string
  detail?: string
}

export interface HealthCheckResult {
  httpStatus: number
  data: HealthStatusResponse
}

const rawBaseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000'
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '')

/**
 * Calls the Django REST health-check endpoint to verify both API reachability
 * and PostgreSQL connectivity.
 */
export async function fetchHealthStatus(
  signal?: AbortSignal,
): Promise<HealthCheckResult> {
  const response = await fetch(`${API_BASE_URL}/api/health/`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
    signal,
  })

  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) {
    throw new Error(`Unexpected response (${response.status} ${response.statusText})`)
  }

  const data = (await response.json()) as HealthStatusResponse
  return {
    httpStatus: response.status,
    data,
  }
}
