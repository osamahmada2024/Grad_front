import { useEffect, useState } from 'react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import Login from './Login'
import { apiFetch, clearSession, consumeAuthCallback, getSession, setSession, type Session, type SessionUser } from './auth'
import './styles.css'

/**
 * Auth gate: handles the Google callback landing, hydrates the profile, and
 * renders either the login screen or the console.
 */
function AppGate() {
  const [callbackError, setCallbackError] = useState('')
  const [mfaTicket, setMfaTicket] = useState('')
  const [mfaSetup, setMfaSetup] = useState(false)

  // The emailed reset link lands on /auth/reset?token=... It must be handled
  // even when a session exists, otherwise signed-in users never see the form.
  const [resetPathToken, setResetPathToken] = useState(() =>
    location.pathname === '/auth/reset'
      ? new URLSearchParams(location.search).get('token') ?? ''
      : '')
  const [session, setSessionState] = useState<Session | null>(() =>
    resetPathToken ? null : getSession())

  useEffect(() => {
    if (location.pathname === '/auth/reset') {
      history.replaceState(null, '', location.origin + '/')
      if (getSession()) clearSession()
    }
  }, [])

  useEffect(() => {
    void consumeAuthCallback().then(outcome => {
      if (!outcome) return
      if ('mfaTicket' in outcome) {
        setMfaTicket(outcome.mfaTicket)
        setMfaSetup(outcome.setup === true)
      }
      else setCallbackError(outcome.error)
    })
  }, [])

  // Hydrate the profile in the background and drop sessions that the server
  // no longer accepts (revoked or the user was deleted).
  useEffect(() => {
    if (!session) return
    void apiFetch('/api/auth/me').then(async response => {
      if (!response.ok) {
        if (response.status === 401) { clearSession(); setSessionState(null) }
        return
      }
      const envelope = await response.json().catch(() => null) as { data?: SessionUser } | null
      if (!envelope?.data) return
      const current = getSession()
      if (current) {
        setSession(current.accessToken, current.refreshToken, envelope.data)
        setSessionState({ ...current, user: envelope.data })
      }
    }).catch(() => undefined)
  }, [])

  if (!session) {
    return (
      <Login onSignedIn={current => { setMfaTicket(''); setMfaSetup(false); setSessionState(current) }}
        initialError={callbackError}
        initialResetToken={resetPathToken}
        initialMfaTicket={mfaTicket}
        initialMfaSetup={mfaSetup} />
    )
  }
  return <App session={session} onSignedOut={() => setSessionState(null)} initialError={callbackError} />
}

createRoot(document.getElementById('root')!).render(<StrictMode><AppGate /></StrictMode>)
