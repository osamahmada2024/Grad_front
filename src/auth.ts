const backendUrl = (import.meta.env.VITE_BACKEND_URL || '').replace(/\/$/, '')

const ACCESS_KEY = 'cyrexon.accessToken'
const REFRESH_KEY = 'cyrexon.refreshToken'
const USER_KEY = 'cyrexon.user'

export type SessionUser = { id: number; email: string; displayName?: string | null; photoUrl?: string | null; role: string; mfaEnabled?: boolean }
export type Session = { accessToken: string; refreshToken: string | null; user: SessionUser }

/** Result of a first-factor sign-in: straight in, an MFA challenge, or an error. */
export type LoginOutcome = { ok: true } | { mfaTicket: string; setup?: boolean } | { error: string }
type CallbackOutcome = { error: string } | { mfaTicket: string; setup?: boolean } | null

type AuthEnvelope = {
  success?: boolean
  message?: string
  data?: {
    accessToken?: string | null
    refreshToken?: string | null
    mfaRequired?: boolean
    mfaSetupRequired?: boolean
    mfaTicket?: string
    user?: SessionUser
    recoveryCodes?: string[]
    secret?: string
    otpauthUri?: string
  }
}

function envelopeError(envelope: AuthEnvelope | null, fallback: string): string {
  return envelope?.message ?? fallback
}

let refreshing: Promise<Session | null> | null = null

export function getSession(): Session | null {
  const accessToken = localStorage.getItem(ACCESS_KEY)
  if (!accessToken) return null
  let user: SessionUser | null = null
  try { user = JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') as SessionUser | null } catch { user = null }
  return {
    accessToken,
    refreshToken: localStorage.getItem(REFRESH_KEY),
    user: user ?? { id: 0, email: '', displayName: null, role: 'analyst' },
  }
}

export function setSession(accessToken: string, refreshToken: string | null, user: SessionUser) {
  localStorage.setItem(ACCESS_KEY, accessToken)
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken)
  else localStorage.removeItem(REFRESH_KEY)
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}

export function clearSession() {
  localStorage.removeItem(ACCESS_KEY)
  localStorage.removeItem(REFRESH_KEY)
  localStorage.removeItem(USER_KEY)
}

/**
 * Handles the backend redirect landing on /auth/callback#access_token=...
 * Stores the tokens and hydrates the profile, or surfaces the MFA challenge
 * ticket when Google sign-in needs a second factor. Cleans the URL either way.
 */
export async function consumeAuthCallback(): Promise<CallbackOutcome> {
  if (location.pathname !== '/auth/callback') return null
  const fragment = new URLSearchParams(location.hash.startsWith('#') ? location.hash.slice(1) : '')
  const error = fragment.get('error')
  const accessToken = fragment.get('access_token')
  const refreshToken = fragment.get('refresh_token')
  const mfaTicket = fragment.get('mfa_ticket')
  history.replaceState(null, '', location.origin + '/')

  if (mfaTicket && fragment.get('mfa_required') === '1') {
    return { mfaTicket }
  }
  if (mfaTicket && fragment.get('mfa_setup') === '1') {
    return { mfaTicket, setup: true }
  }

  if (error || !accessToken) {
    return { error: error || 'Sign-in failed: Google did not return a token.' }
  }

  setSession(accessToken, refreshToken, { id: -1, email: '', displayName: null, role: 'analyst' })
  const response = await apiFetch('/api/auth/me')
  if (response.ok) {
    const envelope = await response.json().catch(() => null) as AuthEnvelope | null
    if (envelope?.data) {
      setSession(accessToken, refreshToken, envelope.data.user ?? { id: -1, email: '', displayName: null, role: 'analyst' })
    }
  }
  return null
}

/**
 * fetch() wrapper that attaches the Bearer token and, on a 401, silently
 * refreshes once and retries. If the refresh also fails the session is
 * cleared and the login screen takes over.
 */
export async function apiFetch(path: string, init: RequestInit = {}, allowRetry = true): Promise<Response> {
  const session = getSession()
  const headers = new Headers(init.headers)
  if (session) headers.set('Authorization', `Bearer ${session.accessToken}`)
  const response = await fetch(`${backendUrl}${path}`, { ...init, headers })
  if (response.status === 401 && allowRetry && session?.refreshToken) {
    const renewed = await refreshSession()
    if (renewed) return apiFetch(path, init, false)
    clearSession()
  }
  return response
}

/** Rotates the token pair. Returns the renewed session or null on failure. */
export async function refreshSession(): Promise<Session | null> {
  if (refreshing) return refreshing
  refreshing = (async () => {
    const session = getSession()
    if (!session?.refreshToken) return null
    const response = await fetch(`${backendUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    })
    if (!response.ok) return null
    const envelope = await response.json().catch(() => null) as AuthEnvelope | null
    const accessToken = envelope?.data?.accessToken
    if (!envelope?.success || !accessToken) return null
    setSession(accessToken, envelope.data?.refreshToken ?? session.refreshToken, envelope.data?.user ?? session.user)
    return getSession()
  })().finally(() => { refreshing = null })
  return refreshing
}

/** Sends the browser to the backend, which forwards to Google's consent screen. */
export function startGoogleSignIn() {
  window.location.href = `${backendUrl}/api/auth/google/authorize`
}

/** Break-glass admin sign-in (email/password). May end with an MFA challenge. */
export async function loginWithPassword(email: string, password: string): Promise<LoginOutcome> {
  const response = await fetch(`${backendUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const envelope = await response.json().catch(() => null) as AuthEnvelope | null
  if (envelope?.success && envelope.data?.mfaRequired && envelope.data.mfaTicket) {
    return { mfaTicket: envelope.data.mfaTicket }
  }
  if (envelope?.success && envelope.data?.mfaSetupRequired && envelope.data.mfaTicket) {
    return { mfaTicket: envelope.data.mfaTicket, setup: true }
  }
  const accessToken = envelope?.data?.accessToken
  if (!response.ok || !envelope?.success || !accessToken) {
    return { error: envelopeError(envelope, 'Invalid username or password.') }
  }
  setSession(accessToken, envelope.data?.refreshToken ?? null, envelope.data!.user!)
  return { ok: true }
}

/** Second factor: exchanges the MFA ticket + authenticator/recovery code for a session. */
export async function verifyMfa(ticket: string, code: string): Promise<LoginOutcome> {
  const response = await fetch(`${backendUrl}/api/auth/mfa/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticket, code }),
  })
  const envelope = await response.json().catch(() => null) as AuthEnvelope | null
  const accessToken = envelope?.data?.accessToken
  if (!response.ok || !envelope?.success || !accessToken) {
    return { error: envelopeError(envelope, 'That code is not valid.') }
  }
  setSession(accessToken, envelope.data?.refreshToken ?? null, envelope.data!.user!)
  return { ok: true }
}

/** Forced enrollment: fresh secret + otpauth URI for a setup ticket. */
export async function mfaSetupInfo(ticket: string): Promise<{ secret: string; otpauthUri: string } | { error: string }> {
  const response = await fetch(`${backendUrl}/api/auth/mfa/setup-info`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticket }),
  })
  const envelope = await response.json().catch(() => null) as AuthEnvelope | null
  if (!response.ok || !envelope?.success || !envelope.data?.secret || !envelope.data?.otpauthUri) {
    return { error: envelopeError(envelope, 'The sign-in attempt expired. Please sign in again.') }
  }
  return { secret: envelope.data.secret, otpauthUri: envelope.data.otpauthUri }
}

/** Forced enrollment: confirms the scanned secret and signs the user in. */
export async function mfaComplete(ticket: string, code: string): Promise<LoginOutcome & { recoveryCodes?: string[] }> {
  const response = await fetch(`${backendUrl}/api/auth/mfa/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticket, code }),
  })
  const envelope = await response.json().catch(() => null) as AuthEnvelope | null
  const accessToken = envelope?.data?.accessToken
  if (!response.ok || !envelope?.success || !accessToken) {
    return { error: envelopeError(envelope, 'That code is not valid. Try again.') }
  }
  setSession(accessToken, envelope.data?.refreshToken ?? null, envelope.data!.user!)
  return { ok: true, recoveryCodes: envelope.data?.recoveryCodes ?? [] }
}

/** Starts MFA enrollment: returns the secret and otpauth:// URI for the QR. */
export async function mfaSetup(): Promise<{ secret: string; otpauthUri: string } | { error: string }> {
  const response = await apiFetch('/api/auth/mfa/setup', { method: 'POST' })
  const envelope = await response.json().catch(() => null) as AuthEnvelope | null
  if (!response.ok || !envelope?.success || !envelope.data?.secret || !envelope.data?.otpauthUri) {
    return { error: envelopeError(envelope, 'Could not start MFA setup. Try again.') }
  }
  return { secret: envelope.data.secret, otpauthUri: envelope.data.otpauthUri }
}

/** Confirms MFA enrollment with the first code. Returns the recovery codes (shown once). */
export async function mfaEnable(code: string): Promise<{ recoveryCodes: string[] } | { error: string }> {
  const response = await apiFetch('/api/auth/mfa/enable', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  })
  const envelope = await response.json().catch(() => null) as AuthEnvelope | null
  if (!response.ok || !envelope?.success || !envelope.data?.recoveryCodes) {
    return { error: envelopeError(envelope, 'That code is not valid. Try again.') }
  }
  return { recoveryCodes: envelope.data.recoveryCodes }
}

/** Turns MFA off. Returns an error message on failure. */
export async function mfaDisable(code: string): Promise<string | null> {
  const response = await apiFetch('/api/auth/mfa/disable', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  })
  const envelope = await response.json().catch(() => null) as AuthEnvelope | null
  if (!response.ok || !envelope?.success) {
    return envelopeError(envelope, 'That code is not valid.')
  }
  return null
}

/** Changes the signed-in account's password. Returns an error message on failure. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<string | null> {
  const response = await apiFetch('/api/auth/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword }),
  })
  const envelope = await response.json().catch(() => null) as AuthEnvelope | null
  if (!response.ok || !envelope?.success) {
    return envelope?.message ?? 'Could not change the password. Try again.'
  }
  return null
}

/** Starts the forgot-password flow. Returns the local dev token when the
 * backend has no email provider configured (Development only). */
export async function forgotPassword(email: string): Promise<string | null> {
  const response = await fetch(`${backendUrl}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  })
  const envelope = await response.json().catch(() => null) as (AuthEnvelope & { data?: { devResetToken?: string } }) | null
  if (!response.ok || !envelope?.success) return null
  return envelope.data?.devResetToken ?? null
}

/** Completes the forgot-password flow with the emailed token. Returns an error message on failure. */
export async function resetPassword(token: string, newPassword: string): Promise<string | null> {
  const response = await fetch(`${backendUrl}/api/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, newPassword }),
  })
  const envelope = await response.json().catch(() => null) as AuthEnvelope | null
  if (!response.ok || !envelope?.success) {
    return envelope?.message ?? 'The reset link is invalid or expired.'
  }
  return null
}

/** Short-lived ticket that authorizes a SignalR connection (keeps the
 * long-lived access token out of the WebSocket URL). */
export async function getSignalrTicket(): Promise<{ ticket: string; accessExpiresAt: string } | null> {
  const response = await apiFetch('/api/auth/signalr-ticket')
  if (!response.ok) return null
  const envelope = await response.json().catch(() => null) as { data?: { ticket?: string; accessExpiresAt?: string } } | null
  if (!envelope?.data?.ticket) return null
  return { ticket: envelope.data.ticket, accessExpiresAt: envelope.data.accessExpiresAt ?? '' }
}

/** Revokes the refresh token server-side, then clears the local session. */
export async function signOut(): Promise<void> {
  const session = getSession()
  if (session?.refreshToken) {
    try {
      await fetch(`${backendUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      })
    } catch { /* clear locally regardless */ }
  }
  clearSession()
}
