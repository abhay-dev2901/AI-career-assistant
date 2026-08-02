const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5001'

export class ApiError extends Error {
  status: number
  data: unknown

  constructor(message: string, status: number, data?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
  }
}

type AuthHandlers = {
  onUnauthorized?: () => void
}

let authHandlers: AuthHandlers = {}

/** Register logout / redirect when any API call gets 401. */
export function registerAuthHandlers(handlers: AuthHandlers) {
  authHandlers = handlers
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem('token')
}

/**
 * Authenticated fetch — automatically attaches Bearer JWT from localStorage.
 * Callers do not need to pass tokens manually.
 */
export async function apiFetch<T = unknown>(
  path: string,
  init: RequestInit = {},
  options: { auth?: boolean } = {},
): Promise<T> {
  const { auth = true } = options
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string>),
  }

  if (auth) {
    const token = getStoredToken()
    if (token) headers.Authorization = `Bearer ${token}`
  }

  if (init.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }

  const res = await fetch(`${API_BASE_URL}${path}`, { ...init, headers })
  const data = await res.json().catch(() => ({}))

  if (res.status === 401) {
    authHandlers.onUnauthorized?.()
    throw new ApiError(
      (data as { message?: string })?.message || 'Session expired. Please sign in again.',
      401,
      data,
    )
  }

  if (!res.ok) {
    throw new ApiError(
      (data as { message?: string; error?: string })?.message ||
        (data as { error?: string })?.error ||
        'Request failed',
      res.status,
      data,
    )
  }

  return data as T
}

export { API_BASE_URL }
