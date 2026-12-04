import {
  DEMO_ACCESS_TOKEN,
  DEMO_SESSIONS,
  DEMO_USER,
} from "./demo-data";
import type {
  AuthEnvelope,
  CallbackOutcome,
  ForgotPasswordResponse,
  LoginOutcome,
  MfaSetupInfo,
  Session,
  SessionRow,
  SessionUser,
  SignalRTicketResponse,
  TokenPair,
} from "./types";

// ============================================================================
// Cyroxen Auth Client
// Browser-safe implementation of all /api/auth/* endpoints with single-flight
// silent refresh on 401 and cross-tab session synchronization.
// ============================================================================

export const SESSION_EVENT = "cyrexon:session-changed";

const ACCESS_KEY = "cyrexon.accessToken";
const REFRESH_KEY = "cyrexon.refreshToken";
const EXPIRES_KEY = "cyrexon.accessTokenExpiresAt";
const USER_KEY = "cyrexon.user";

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

/**
 * Resolves the configured backend origin (used for browser redirects like
 * Google OAuth and SignalR WebSocket connections).
 * Standard REST calls use same-origin `/api/*` via Next.js rewrites.
 */
export function getBackendUrl(): string {
  return (process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:5086").replace(
    /\/$/,
    ""
  );
}

function notifySessionChange(): void {
  if (!isBrowser()) return;
  window.dispatchEvent(new CustomEvent(SESSION_EVENT));
}

function envelopeError(
  envelope: AuthEnvelope<unknown> | null,
  fallback: string
): string {
  return envelope?.message || fallback;
}

function extractUserFromMeEnvelope(
  envelope: AuthEnvelope<unknown> | null
): SessionUser | null {
  if (!envelope?.data || typeof envelope.data !== "object") return null;
  const candidate = envelope.data as Partial<SessionUser> & {
    user?: SessionUser;
  };
  if (candidate.user && typeof candidate.user.email === "string") {
    return candidate.user;
  }
  if (typeof candidate.email === "string") {
    return candidate as SessionUser;
  }
  return null;
}

let refreshingPromise: Promise<Session | null> | null = null;
let demoSessionsState: SessionRow[] = DEMO_SESSIONS.map((row) => ({ ...row }));

export function isDemoMode(): boolean {
  return getSession()?.accessToken === DEMO_ACCESS_TOKEN;
}

export function startDemoSession(): Session {
  demoSessionsState = DEMO_SESSIONS.map((row) => ({ ...row }));
  const demoUser: SessionUser = {
    ...DEMO_USER,
    lastLoginAt: new Date().toISOString(),
  };
  setSession(DEMO_ACCESS_TOKEN, null, demoUser);
  return (
    getSession() ?? {
      accessToken: DEMO_ACCESS_TOKEN,
      refreshToken: null,
      accessTokenExpiresAt: null,
      user: demoUser,
    }
  );
}

export function getSession(): Session | null {
  if (!isBrowser()) return null;
  try {
    const accessToken = window.localStorage.getItem(ACCESS_KEY);
    if (!accessToken) return null;
    let user: SessionUser | null = null;
    try {
      const rawUser = window.localStorage.getItem(USER_KEY);
      user = rawUser ? (JSON.parse(rawUser) as SessionUser) : null;
    } catch {
      user = null;
    }
    return {
      accessToken,
      refreshToken: window.localStorage.getItem(REFRESH_KEY),
      accessTokenExpiresAt: window.localStorage.getItem(EXPIRES_KEY),
      user: user ?? {
        id: 0,
        email: "",
        displayName: null,
        role: "analyst",
      },
    };
  } catch {
    return null;
  }
}

export function setSession(
  accessToken: string,
  refreshToken: string | null,
  user: SessionUser,
  accessTokenExpiresAt?: string | null
): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) {
    window.localStorage.setItem(REFRESH_KEY, refreshToken);
  } else {
    window.localStorage.removeItem(REFRESH_KEY);
  }
  if (accessTokenExpiresAt) {
    window.localStorage.setItem(EXPIRES_KEY, accessTokenExpiresAt);
  } else {
    window.localStorage.removeItem(EXPIRES_KEY);
  }
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  notifySessionChange();
}

export function clearSession(): void {
  if (!isBrowser()) return;
  window.localStorage.removeItem(ACCESS_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
  window.localStorage.removeItem(EXPIRES_KEY);
  window.localStorage.removeItem(USER_KEY);
  notifySessionChange();
}

/**
 * Handles the backend redirect landing on `/auth/callback#...`.
 * Parses URL fragment params (`access_token`, `refresh_token`, `expires_at`,
 * `mfa_required=1&mfa_ticket=...`, `mfa_setup=1&mfa_ticket=...`, `error=...`),
 * stores tokens & hydrates `/api/auth/me`, and strips sensitive fragment data
 * from the browser address bar.
 */
export async function consumeAuthCallback(
  hashOverride?: string
): Promise<CallbackOutcome> {
  if (!isBrowser()) return null;

  const rawHash = hashOverride ?? window.location.hash;
  const fragment = new URLSearchParams(
    rawHash.startsWith("#") ? rawHash.slice(1) : rawHash
  );

  const error = fragment.get("error");
  const accessToken = fragment.get("access_token");
  const refreshToken = fragment.get("refresh_token");
  const expiresAt = fragment.get("expires_at");
  const mfaTicket = fragment.get("mfa_ticket");
  const mfaRequired = fragment.get("mfa_required") === "1";
  const mfaSetup = fragment.get("mfa_setup") === "1";

  // Clean the sensitive hash from the URL immediately
  if (window.location.hash) {
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search
    );
  }

  if (mfaTicket && mfaRequired) {
    return { mfaTicket };
  }
  if (mfaTicket && mfaSetup) {
    return { mfaTicket, setup: true };
  }

  if (error || !accessToken) {
    return {
      error: error || "Sign-in failed: Google did not return a token.",
    };
  }

  setSession(
    accessToken,
    refreshToken,
    { id: -1, email: "", displayName: null, role: "analyst" },
    expiresAt
  );

  const me = await fetchMe();
  if (me) {
    setSession(accessToken, refreshToken, me, expiresAt);
  }

  return { ok: true };
}

/**
 * Rotates the token pair via `POST /api/auth/refresh`.
 * Single-flight guarded so concurrent 401s share one refresh request
 * (preventing refresh-token reuse revocation).
 */
export async function refreshSession(): Promise<Session | null> {
  if (refreshingPromise) return refreshingPromise;

  refreshingPromise = (async () => {
    const session = getSession();
    if (!session?.refreshToken) return null;

    try {
      const response = await fetch("/api/auth/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });

      if (!response.ok) return null;

      const envelope = (await response
        .json()
        .catch(() => null)) as AuthEnvelope<Partial<TokenPair>> | null;
      const accessToken = envelope?.data?.accessToken;
      if (!envelope?.success || !accessToken) return null;

      setSession(
        accessToken,
        envelope.data?.refreshToken ?? session.refreshToken,
        envelope.data?.user ?? session.user,
        envelope.data?.accessTokenExpiresAt ?? null
      );
      return getSession();
    } catch {
      return null;
    }
  })().finally(() => {
    refreshingPromise = null;
  });

  return refreshingPromise;
}

/**
 * `fetch()` wrapper that attaches the Bearer token from the active session.
 * On HTTP 401, performs a single-flight silent refresh and retries once.
 * If refresh fails, clears the local session so the UI redirects to sign-in.
 */
export async function apiFetch(
  path: string,
  init: RequestInit = {},
  allowRetry = true
): Promise<Response> {
  const session = getSession();
  const headers = new Headers(init.headers);
  if (session?.accessToken) {
    headers.set("Authorization", `Bearer ${session.accessToken}`);
  }

  const url = path.startsWith("http://") || path.startsWith("https://")
    ? path
    : path.startsWith("/")
      ? path
      : `/${path}`;

  const response = await fetch(url, { ...init, headers });

  if (response.status === 401 && allowRetry && session?.refreshToken) {
    const renewed = await refreshSession();
    if (renewed) {
      return apiFetch(path, init, false);
    }
    clearSession();
  }

  return response;
}

/** Redirects the browser to the backend Google OAuth authorization endpoint. */
export function startGoogleSignIn(): void {
  if (!isBrowser()) return;
  window.location.href = `${getBackendUrl()}/api/auth/google/authorize`;
}

/** Admin/analyst password sign-in (`POST /api/auth/login`). */
export async function loginWithPassword(
  email: string,
  password: string
): Promise<LoginOutcome> {
  try {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    const envelope = (await response.json().catch(() => null)) as AuthEnvelope<
      Partial<TokenPair> & {
        mfaRequired?: boolean;
        mfaSetupRequired?: boolean;
        mfaTicket?: string;
      }
    > | null;

    if (
      envelope?.success &&
      envelope.data?.mfaRequired &&
      envelope.data.mfaTicket
    ) {
      return {
        mfaTicket: envelope.data.mfaTicket,
        user: envelope.data.user,
      };
    }

    if (
      envelope?.success &&
      envelope.data?.mfaSetupRequired &&
      envelope.data.mfaTicket
    ) {
      return {
        mfaTicket: envelope.data.mfaTicket,
        setup: true,
        user: envelope.data.user,
      };
    }

    const accessToken = envelope?.data?.accessToken;
    if (!response.ok || !envelope?.success || !accessToken || !envelope.data?.user) {
      return {
        error: envelopeError(envelope, "Invalid email or password."),
        code: envelope?.code,
      };
    }

    setSession(
      accessToken,
      envelope.data.refreshToken ?? null,
      envelope.data.user,
      envelope.data.accessTokenExpiresAt ?? null
    );
    return { ok: true, user: envelope.data.user };
  } catch {
    return { error: "Could not reach the authentication server." };
  }
}

/** Second factor verification (`POST /api/auth/mfa/verify`). */
export async function verifyMfa(
  ticket: string,
  code: string
): Promise<LoginOutcome> {
  try {
    const response = await fetch("/api/auth/mfa/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket, code }),
    });

    const envelope = (await response
      .json()
      .catch(() => null)) as AuthEnvelope<Partial<TokenPair>> | null;
    const accessToken = envelope?.data?.accessToken;
    if (!response.ok || !envelope?.success || !accessToken || !envelope.data?.user) {
      return {
        error: envelopeError(envelope, "That code is not valid."),
        code: envelope?.code,
      };
    }

    setSession(
      accessToken,
      envelope.data.refreshToken ?? null,
      envelope.data.user,
      envelope.data.accessTokenExpiresAt ?? null
    );
    return { ok: true, user: envelope.data.user };
  } catch {
    return { error: "Could not reach the authentication server." };
  }
}

/** Forced MFA enrollment: fetch fresh TOTP secret + QR URI (`POST /api/auth/mfa/setup-info`). */
export async function mfaSetupInfo(
  ticket: string
): Promise<MfaSetupInfo | { error: string; code?: string }> {
  try {
    const response = await fetch("/api/auth/mfa/setup-info", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket }),
    });

    const envelope = (await response
      .json()
      .catch(() => null)) as AuthEnvelope<Partial<MfaSetupInfo>> | null;
    if (
      !response.ok ||
      !envelope?.success ||
      !envelope.data?.secret ||
      !envelope.data?.otpauthUri
    ) {
      return {
        error: envelopeError(
          envelope,
          "The sign-in attempt expired. Please sign in again."
        ),
        code: envelope?.code,
      };
    }

    return {
      secret: envelope.data.secret,
      otpauthUri: envelope.data.otpauthUri,
    };
  } catch {
    return { error: "Could not reach the authentication server." };
  }
}

/** Forced MFA enrollment: confirm scanned secret & sign in (`POST /api/auth/mfa/complete`). */
export async function mfaComplete(
  ticket: string,
  code: string
): Promise<LoginOutcome & { recoveryCodes?: string[] }> {
  try {
    const response = await fetch("/api/auth/mfa/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket, code }),
    });

    const envelope = (await response.json().catch(() => null)) as AuthEnvelope<
      Partial<TokenPair> & { recoveryCodes?: string[] }
    > | null;
    const accessToken = envelope?.data?.accessToken;
    if (!response.ok || !envelope?.success || !accessToken || !envelope.data?.user) {
      return {
        error: envelopeError(envelope, "That code is not valid. Try again."),
        code: envelope?.code,
      };
    }

    setSession(
      accessToken,
      envelope.data.refreshToken ?? null,
      envelope.data.user,
      envelope.data.accessTokenExpiresAt ?? null
    );
    return {
      ok: true,
      user: envelope.data.user,
      recoveryCodes: envelope.data.recoveryCodes ?? [],
    };
  } catch {
    return { error: "Could not reach the authentication server." };
  }
}

/** Authenticated MFA setup: generate pending TOTP secret (`POST /api/auth/mfa/setup`). */
export async function mfaSetup(): Promise<
  MfaSetupInfo | { error: string; code?: string }
> {
  const response = await apiFetch("/api/auth/mfa/setup", { method: "POST" });
  const envelope = (await response
    .json()
    .catch(() => null)) as AuthEnvelope<Partial<MfaSetupInfo>> | null;

  if (
    !response.ok ||
    !envelope?.success ||
    !envelope.data?.secret ||
    !envelope.data?.otpauthUri
  ) {
    return {
      error: envelopeError(envelope, "Could not start MFA setup. Try again."),
      code: envelope?.code,
    };
  }

  return {
    secret: envelope.data.secret,
    otpauthUri: envelope.data.otpauthUri,
  };
}

/** Authenticated MFA enable: confirm first TOTP code & return one-time recovery codes (`POST /api/auth/mfa/enable`). */
export async function mfaEnable(
  code: string
): Promise<{ recoveryCodes: string[] } | { error: string; code?: string }> {
  const response = await apiFetch("/api/auth/mfa/enable", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });

  const envelope = (await response
    .json()
    .catch(() => null)) as AuthEnvelope<{ recoveryCodes?: string[] }> | null;

  if (!response.ok || !envelope?.success || !envelope.data?.recoveryCodes) {
    return {
      error: envelopeError(envelope, "That code is not valid. Try again."),
      code: envelope?.code,
    };
  }

  const current = getSession();
  if (current) {
    setSession(
      current.accessToken,
      current.refreshToken,
      { ...current.user, mfaEnabled: true },
      current.accessTokenExpiresAt
    );
  }

  return { recoveryCodes: envelope.data.recoveryCodes };
}

/** Authenticated MFA disable (`POST /api/auth/mfa/disable`). Returns error string or null on success. */
export async function mfaDisable(code: string): Promise<string | null> {
  const response = await apiFetch("/api/auth/mfa/disable", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });

  const envelope = (await response
    .json()
    .catch(() => null)) as AuthEnvelope<null> | null;

  if (!response.ok || !envelope?.success) {
    return envelopeError(envelope, "That code is not valid.");
  }

  const current = getSession();
  if (current) {
    setSession(
      current.accessToken,
      current.refreshToken,
      { ...current.user, mfaEnabled: false },
      current.accessTokenExpiresAt
    );
  }

  return null;
}

/** Change password for password-backed accounts (`POST /api/auth/change-password`). Returns error string or null. */
export async function changePassword(
  currentPassword: string,
  newPassword: string
): Promise<string | null> {
  const response = await apiFetch("/api/auth/change-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currentPassword, newPassword }),
  });

  const envelope = (await response
    .json()
    .catch(() => null)) as AuthEnvelope<null> | null;

  if (!response.ok || !envelope?.success) {
    return envelopeError(
      envelope,
      "Could not change the password. Try again."
    );
  }

  return null;
}

/** Initiate forgot-password flow (`POST /api/auth/forgot-password`). Returns devResetToken if present in dev. */
export async function forgotPassword(
  email: string
): Promise<{ ok: boolean; message: string; devResetToken?: string | null }> {
  try {
    const response = await fetch("/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });

    const envelope = (await response
      .json()
      .catch(() => null)) as AuthEnvelope<ForgotPasswordResponse> | null;

    if (!response.ok || !envelope?.success) {
      return {
        ok: false,
        message: envelopeError(
          envelope,
          "Could not start password reset. Try again."
        ),
      };
    }

    return {
      ok: true,
      message:
        envelope.message ||
        "If the account exists, a password reset link was sent.",
      devResetToken: envelope.data?.devResetToken ?? null,
    };
  } catch {
    return {
      ok: false,
      message: "Could not reach the authentication server.",
    };
  }
}

/** Complete forgot-password flow (`POST /api/auth/reset-password`). Returns error string or null. */
export async function resetPassword(
  token: string,
  newPassword: string
): Promise<string | null> {
  try {
    const response = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, newPassword }),
    });

    const envelope = (await response
      .json()
      .catch(() => null)) as AuthEnvelope<null> | null;

    if (!response.ok || !envelope?.success) {
      return envelopeError(envelope, "The reset link is invalid or expired.");
    }

    return null;
  } catch {
    return "Could not reach the authentication server.";
  }
}

/** Fetch current authenticated user (`GET /api/auth/me`). */
export async function fetchMe(): Promise<SessionUser | null> {
  if (isDemoMode()) {
    return getSession()?.user ?? DEMO_USER;
  }
  const response = await apiFetch("/api/auth/me");
  if (!response.ok) return null;
  const envelope = (await response
    .json()
    .catch(() => null)) as AuthEnvelope<unknown> | null;
  return extractUserFromMeEnvelope(envelope);
}

/** Fetch active device sessions (`GET /api/auth/sessions`, super_admin only). */
export async function getSessions(): Promise<SessionRow[]> {
  if (isDemoMode()) {
    return demoSessionsState.map((row) => ({ ...row }));
  }
  const response = await apiFetch("/api/auth/sessions");
  const envelope = (await response
    .json()
    .catch(() => null)) as AuthEnvelope<SessionRow[]> | null;

  if (!response.ok || !envelope?.success) {
    throw new Error(
      envelopeError(envelope, "Only super admins can view active sessions.")
    );
  }

  return envelope.data ?? [];
}

/** Revoke a device session by id (`DELETE /api/auth/sessions/{id}`, super_admin only). */
export async function revokeSession(id: number): Promise<void> {
  if (isDemoMode()) {
    demoSessionsState = demoSessionsState.filter((row) => row.id !== id);
    return;
  }
  const response = await apiFetch(`/api/auth/sessions/${id}`, {
    method: "DELETE",
  });
  const envelope = (await response
    .json()
    .catch(() => null)) as AuthEnvelope<null> | null;

  if (!response.ok || !envelope?.success) {
    throw new Error(
      envelopeError(envelope, "Could not revoke that session. Try again.")
    );
  }
}

/** Fetch short-lived SignalR ticket (`GET /api/auth/signalr-ticket`). */
export async function getSignalrTicket(): Promise<SignalRTicketResponse | null> {
  if (isDemoMode()) {
    return null;
  }
  const response = await apiFetch("/api/auth/signalr-ticket");
  if (!response.ok) return null;
  const envelope = (await response
    .json()
    .catch(() => null)) as AuthEnvelope<Partial<SignalRTicketResponse>> | null;
  if (!envelope?.data?.ticket) return null;
  return {
    ticket: envelope.data.ticket,
    accessExpiresAt: envelope.data.accessExpiresAt ?? "",
  };
}

/** Revoke current device refresh token (`POST /api/auth/logout`) and clear local session. */
export async function signOut(): Promise<void> {
  if (isDemoMode()) {
    clearSession();
    return;
  }
  const session = getSession();
  if (session?.accessToken) {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          refreshToken: session.refreshToken ?? undefined,
        }),
      });
    } catch {
      // Clear local session regardless of network failure
    }
  }
  clearSession();
}

/** Revoke all device sessions (`POST /api/auth/logout/all`) and clear local session. */
export async function signOutAll(): Promise<void> {
  if (isDemoMode()) {
    clearSession();
    return;
  }
  const session = getSession();
  if (session?.accessToken) {
    try {
      await fetch("/api/auth/logout/all", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
        },
      });
    } catch {
      // Clear local session regardless of network failure
    }
  }
  clearSession();
}
