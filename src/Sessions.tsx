import { useEffect, useState } from 'react'
import { apiFetch, signOut, type Session } from './auth'

type SessionRow = {
  id: number
  createdAt: string
  expiresAt: string
  isMine: boolean
  user: { id: number; email: string; displayName?: string | null; role: string; mfaEnabled?: boolean }
}

export default function Sessions({ session, onError, onSignOut }: { session: Session; onError: (message: string) => void; onSignOut: () => void }) {
  const [rows, setRows] = useState<SessionRow[] | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  function load() {
    void apiFetch('/api/auth/sessions').then(async response => {
      if (!response.ok) {
        onError('Only super admins can view sessions.')
        return
      }
      const envelope = await response.json().catch(() => null) as { data?: SessionRow[] } | null
      setRows(envelope?.data ?? [])
    }).catch(() => onError('Could not reach the backend.'))
  }

  useEffect(load, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function revoke(id: number, mine: boolean) {
    if (busyId !== null) return
    if (mine && !window.confirm(
      'This is the device you are signed in on right now.\nRevoking it signs YOU out too. Continue?')) {
      return
    }
    setBusyId(id)
    const response = await apiFetch(`/api/auth/sessions/${id}`, { method: 'DELETE' })
    if (!response.ok) {
      onError('Could not revoke that session. Try again.')
      setBusyId(null)
      return
    }
    if (mine) {
      // Revoking the current device: the access token may outlive the
      // revoked refresh token by a few minutes — sign out immediately so
      // the UI never shows a session list that no longer includes you.
      await signOut()
      onSignOut()
      return
    }
    load()
    setBusyId(null)
  }

  function shortDate(iso: string) {
    return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  }

  function relative(iso: string) {
    const ms = Date.parse(iso) - Date.now()
    const days = Math.round(ms / 86_400_000)
    if (Math.abs(days) >= 1) return `in ${days} day${Math.abs(days) === 1 ? '' : 's'}`
    const hours = Math.round(ms / 3_600_000)
    if (Math.abs(hours) >= 1) return `in ${hours}h`
    return `in ${Math.max(0, Math.round(ms / 60_000))} min`
  }

  return (
    <div className="sessions-page">
      <section className="panel">
        <div className="panel-title">
          <div>
            <p className="eyebrow">Access control</p>
            <h2>Active sessions</h2>
          </div>
          <button className="text-button" onClick={load}>Refresh</button>
        </div>
        {rows === null && <p className="sessions-empty">Loading sessions…</p>}
        {rows !== null && rows.length === 0 && <p className="sessions-empty">No active sessions right now.</p>}
        {rows !== null && rows.length > 0 && (
          <table className="sessions-table">
            <thead>
              <tr><th>User</th><th>Role</th><th>Signed in</th><th>Expires</th><th></th></tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.id} className={row.isMine ? 'mine' : ''}>
                  <td>
                    <div className="sessions-user">
                      <strong>{row.user.displayName || row.user.email}</strong>
                      <small>{row.user.email}{row.isMine ? ' · this device' : ''}{row.user.mfaEnabled ? ' · MFA on' : ''}</small>
                    </div>
                  </td>
                  <td><span className="profile-role">{row.user.role.replaceAll('_', ' ')}</span></td>
                  <td>{shortDate(row.createdAt)}</td>
                  <td title={`${shortDate(row.expiresAt)} — the current token's life; each refresh renews it`}>
                    {relative(row.expiresAt)}
                  </td>
                  <td>
                    <button
                      className="sessions-revoke"
                      onClick={() => { void revoke(row.id, row.isMine) }}
                      disabled={busyId === row.id}>
                      {busyId === row.id ? 'Revoking…' : row.isMine ? 'Revoke (this device)' : 'Revoke'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="sessions-note">
          A session is one signed-in device. It dies only if it is revoked, unused for 30 days, or
          signed out — while the device is active, every silent refresh renews its lifetime, so the
          shown expiry is the current token's life, not a fixed logout date. Revoking a row signs
          that device out on its next request (your own row signs you out too). Access is enforced
          by the backend: any non-super-admin role gets 403.
        </p>
      </section>
    </div>
  )
}
