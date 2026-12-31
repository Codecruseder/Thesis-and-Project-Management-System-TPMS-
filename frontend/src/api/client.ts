const rawBaseUrl = import.meta.env.VITE_API_BASE_URL ?? ''
export const API_BASE_URL = rawBaseUrl.trim().replace(/\/+$/, '')

export function resolveMediaUrl(url: string | null | undefined): string | null {
  const trimmed = url?.trim() ?? ''
  if (!trimmed) return null
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:')
  ) {
    return trimmed
  }
  if (trimmed.startsWith('/') && API_BASE_URL) {
    return `${API_BASE_URL}${trimmed}`
  }
  return trimmed
}

export type FieldErrors = Record<string, string[]>

export class ApiError extends Error {
  status: number
  fieldErrors: FieldErrors
  code?: string
  email?: string

  constructor(
    message: string,
    status: number,
    fieldErrors: FieldErrors = {},
    code?: string,
    email?: string,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fieldErrors = fieldErrors
    this.code = code
    this.email = email
  }
}

function getCookie(name: string): string | null {
  const cookies = document.cookie ? document.cookie.split('; ') : []
  for (const cookie of cookies) {
    const eqIndex = cookie.indexOf('=')
    if (eqIndex === -1) continue
    const key = cookie.slice(0, eqIndex)
    if (key === name) {
      return decodeURIComponent(cookie.slice(eqIndex + 1))
    }
  }
  return null
}

export async function ensureCsrfToken(): Promise<string | null> {
  const existing = getCookie('csrftoken')
  if (existing) return existing

  await fetch(`${API_BASE_URL}/api/auth/csrf/`, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })
  return getCookie('csrftoken')
}

export function prefetchCsrfToken(): void {
  void ensureCsrfToken().catch(() => {})
}

function parseErrorPayload(payload: unknown, fallback: string): {
  message: string
  fieldErrors: FieldErrors
  code?: string
  email?: string
} {
  if (!payload || typeof payload !== 'object') {
    return { message: fallback, fieldErrors: {} }
  }

  const record = payload as Record<string, unknown>
  const code = typeof record.code === 'string' ? record.code : undefined
  const email = typeof record.email === 'string' ? record.email : undefined
  if (typeof record.detail === 'string') {
    return { message: record.detail, fieldErrors: {}, code, email }
  }

  const fieldErrors: FieldErrors = {}
  const messages: string[] = []

  for (const [key, val] of Object.entries(record)) {
    if (Array.isArray(val)) {
      const strs = val.map((item) => String(item))
      fieldErrors[key] = strs
      messages.push(...strs)
    } else if (typeof val === 'string') {
      fieldErrors[key] = [val]
      messages.push(val)
    }
  }

  return {
    message: messages[0] ?? fallback,
    fieldErrors,
    code,
    email,
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase()
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')

  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json')
  }

  const isSafeMethod = method === 'GET' || method === 'HEAD' || method === 'OPTIONS'
  if (!isSafeMethod) {
    const csrfToken = await ensureCsrfToken()
    if (csrfToken) {
      headers.set('X-CSRFToken', csrfToken)
    }
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    method,
    headers,
    credentials: 'include',
  })

  const contentType = response.headers.get('content-type') ?? ''
  const isJson = contentType.includes('application/json')
  const payload = isJson ? ((await response.json()) as unknown) : null

  if (!response.ok) {
    const fallback = `Request failed (${response.status} ${response.statusText})`
    const { message, fieldErrors, code, email } = parseErrorPayload(payload, fallback)
    throw new ApiError(message, response.status, fieldErrors, code, email)
  }

  return payload as T
}
