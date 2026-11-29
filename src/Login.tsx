import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { forgotPassword, getSession, loginWithPassword, mfaComplete, mfaSetupInfo, resetPassword, startGoogleSignIn, verifyMfa, type Session } from './auth'

type Mode = 'login' | 'forgot' | 'reset' | 'mfa' | 'mfa-setup'

export default function Login({
  onSignedIn,
  initialError = '',
  initialResetToken = '',
  initialMfaTicket = '',
  initialMfaSetup = false,
}: {
  onSignedIn: (session: Session) => void
  initialError?: string
  initialResetToken?: string
  initialMfaTicket?: string
  initialMfaSetup?: boolean
}) {
  const [mode, setMode] = useState<Mode>(
    initialMfaSetup ? 'mfa-setup' : initialMfaTicket ? 'mfa' : initialResetToken ? 'reset' : 'login')
  const [mfaTicket, setMfaTicket] = useState(initialMfaTicket)
  const [setupQr, setSetupQr] = useState('')
  const [setupDone, setSetupDone] = useState(false)
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])

  // Forced enrollment: fetch the fresh secret + QR as soon as the setup
  // screen appears (the setup ticket substitutes for a session here).
  useEffect(() => {
    if (mode !== 'mfa-setup' || setupDone || setupQr) return
    void mfaSetupInfo(mfaTicket).then(outcome => {
      if ('error' in outcome) setError(outcome.error)
      else void QRCode.toDataURL(outcome.otpauthUri, { margin: 1, width: 180 }).then(url => setSetupQr(url))
    })
  }, [mode, mfaTicket, setupDone, setupQr])

  // Props from the Google callback arrive after the first render (the
  // callback is processed async), so keep local state in sync with them.
  useEffect(() => {
    if (!initialError) return
    setError(initialError)
  }, [initialError])

  useEffect(() => {
    if (!initialResetToken) return
    setResetToken(initialResetToken)
    setMode('reset')
  }, [initialResetToken])

  useEffect(() => {
    if (!initialMfaTicket) return
    setMfaTicket(initialMfaTicket)
    setMode(initialMfaSetup ? 'mfa-setup' : 'mfa')
    setNotice(initialMfaSetup
      ? 'Two-factor authentication is required for admins. Scan the QR code to enroll.'
      : 'Enter the 6-digit code from your authenticator app.')
  }, [initialMfaTicket, initialMfaSetup])
  const [resetToken, setResetToken] = useState(initialResetToken)
  const [error, setError] = useState(initialError)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [mfaCode, setMfaCode] = useState('')

  function signedIn() {
    const session = getSession()
    if (session) onSignedIn(session)
  }

  async function submitLogin(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    const outcome = await loginWithPassword(email, password)
    if ('mfaTicket' in outcome && outcome.setup) {
      setMfaTicket(outcome.mfaTicket)
      setMode('mfa-setup')
      setNotice('Two-factor authentication is required for admins. Scan the QR code to enroll.')
    } else if ('mfaTicket' in outcome) {
      setMfaTicket(outcome.mfaTicket)
      setMode('mfa')
      setNotice('Enter the 6-digit code from your authenticator app.')
    } else if ('error' in outcome) {
      setError(outcome.error)
    } else signedIn()
    setBusy(false)
  }

  async function submitSetup(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    const outcome = await mfaComplete(mfaTicket, mfaCode)
    if ('error' in outcome) setError(outcome.error)
    else {
      setRecoveryCodes(outcome.recoveryCodes ?? [])
      setSetupDone(true)
      setNotice('')
    }
    setBusy(false)
  }

  async function submitMfa(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    const outcome = await verifyMfa(mfaTicket, mfaCode)
    if ('error' in outcome) setError(outcome.error)
    else signedIn()
    setBusy(false)
  }

  async function submitForgot(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    const devToken = await forgotPassword(email)
    if (devToken) {
      setResetToken(devToken)
      setMode('reset')
      setNotice('No email provider is configured locally — set your new password below.')
    } else {
      setNotice(`If ${email} is registered, a reset link is on its way. Check your inbox.`)
    }
    setBusy(false)
  }

  async function submitReset(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    if (newPassword !== confirmPassword) {
      setError('The two passwords do not match.')
      return
    }
    setBusy(true); setError(''); setNotice('')
    const failure = await resetPassword(resetToken, newPassword)
    if (failure) setError(failure)
    else {
      setNotice('Password updated. Sign in with your email and the new password.')
      setMode('login')
      setResetToken('')
      setPassword(''); setNewPassword(''); setConfirmPassword('')
    }
    setBusy(false)
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand auth-brand"><span className="brand-mark">C</span>Cyroxen<em>.ai</em></div>

        {mode === 'login' && (
          <>
            <p className="eyebrow">Security operations console</p>
            <h1>Sign in</h1>
            <p className="auth-lead">Use your work Google account. Sessions are protected and expire automatically.</p>

            <button className="auth-google" onClick={startGoogleSignIn}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.1h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.2-2.1 3.7-5.1 3.7-8.6z" />
                <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.2 1.2-3.2 0-5.9-2.1-6.9-5l-3.9 3C3.2 21.3 7.3 24 12 24z" />
                <path fill="#FBBC05" d="M5.1 14.4c-.3-.7-.4-1.5-.4-2.4s.2-1.7.4-2.4l-3.9-3C.4 8.2 0 10 0 12s.4 3.8 1.2 5.4l3.9-3z" />
                <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.4 1.7l3.3-3.3C17.9 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.6l3.9 3c1-2.9 3.7-4.8 6.9-4.8z" />
              </svg>
              Continue with Google
            </button>

            <div className="auth-divider"><span>or email</span></div>

            <form className="auth-form" onSubmit={submitLogin}>
              <label>Email
                <input type="email" value={email} onChange={event => setEmail(event.target.value)}
                  autoComplete="email" placeholder="you@cyrexon.com" required />
              </label>
              <label>Password
                <input type="password" value={password} onChange={event => setPassword(event.target.value)}
                  autoComplete="current-password" placeholder="••••••••" required />
              </label>
              {error && <p className="auth-error">{error}</p>}
              <button className="auth-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
              <div className="auth-links">
                <button type="button" className="auth-link" onClick={() => { setMode('forgot'); setError(''); setNotice('') }}>
                  Forgot password?
                </button>
              </div>
            </form>
          </>
        )}

        {mode === 'mfa' && (
          <>
            <p className="eyebrow">Two-factor authentication</p>
            <h1>Verification code</h1>
            <p className="auth-lead">Your account is protected with MFA. Enter the current 6-digit code from your authenticator app, or one of your recovery codes.</p>
            <form className="auth-form" onSubmit={submitMfa}>
              <label>Authenticator code
                <input value={mfaCode} onChange={event => setMfaCode(event.target.value)}
                  inputMode="text" autoComplete="one-time-code" placeholder="123456 or XXXXX-XXXXX" required autoFocus />
              </label>
              {error && <p className="auth-error">{error}</p>}
              {notice && <p className="auth-notice">{notice}</p>}
              <button className="auth-submit" disabled={busy}>{busy ? 'Verifying…' : 'Verify and sign in'}</button>
              <div className="auth-links">
                <button type="button" className="auth-link" onClick={() => { setMode('login'); setMfaTicket(''); setMfaCode(''); setError(''); setNotice('') }}>
                  ← Back to sign in
                </button>
              </div>
            </form>
          </>
        )}

        {mode === 'mfa-setup' && (
          <>
            <p className="eyebrow">Two-factor authentication</p>
            <h1>Secure your account</h1>
            <p className="auth-lead">Admin accounts require MFA. Scan the QR code with your authenticator app (Google Authenticator, Authy…) and confirm the 6-digit code to continue.</p>

            {!setupDone && (
              <div className="mfa-setup-form">
                {setupQr
                  ? <img className="mfa-setup-qr" src={setupQr} alt="Scan this QR code with your authenticator app" />
                  : <p className="auth-lead">Preparing your QR code…</p>}
                <form className="auth-form" onSubmit={submitSetup}>
                  <label>Authenticator code
                    <input value={mfaCode} onChange={event => setMfaCode(event.target.value)}
                      autoComplete="one-time-code" placeholder="123456" required />
                  </label>
                  {error && <p className="auth-error">{error}</p>}
                  {notice && <p className="auth-notice">{notice}</p>}
                  <button className="auth-submit" disabled={busy || !setupQr}>
                    {busy ? 'Verifying…' : 'Confirm and continue'}
                  </button>
                  <div className="auth-links">
                    <button type="button" className="auth-link" onClick={() => { setMode('login'); setMfaTicket(''); setMfaCode(''); setError(''); setNotice('') }}>
                      ← Back to sign in
                    </button>
                  </div>
                </form>
              </div>
            )}

            {setupDone && (
              <div className="mfa-recovery-login">
                <p className="auth-notice">MFA is on. Save these recovery codes somewhere safe — they are shown only once and let you sign in without the app.</p>
                <div className="mfa-codes-login">
                  {recoveryCodes.map(item => <code key={item}>{item}</code>)}
                </div>
                <button className="auth-submit" onClick={signedIn}>I saved them — continue</button>
              </div>
            )}
          </>
        )}

        {mode === 'forgot' && (
          <>
            <p className="eyebrow">Password recovery</p>
            <h1>Forgot password</h1>
            <p className="auth-lead">Enter your email and we will send a reset link valid for 15 minutes.</p>
            {notice && <p className="auth-notice">{notice}</p>}
            <form className="auth-form" onSubmit={submitForgot}>
              <label>Email
                <input type="email" value={email} onChange={event => setEmail(event.target.value)}
                  autoComplete="email" placeholder="you@cyrexon.com" required />
              </label>
              {error && <p className="auth-error">{error}</p>}
              <button className="auth-submit" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
              <div className="auth-links">
                <button type="button" className="auth-link" onClick={() => { setMode('login'); setError(''); setNotice('') }}>
                  ← Back to sign in
                </button>
              </div>
            </form>
          </>
        )}

        {mode === 'reset' && (
          <>
            <p className="eyebrow">Password recovery</p>
            <h1>Set a new password</h1>
            <p className="auth-lead">Choose a password of at least 8 characters for your account.</p>
            <form className="auth-form" onSubmit={submitReset}>
              <label>New password
                <input type="password" value={newPassword} onChange={event => setNewPassword(event.target.value)}
                  autoComplete="new-password" placeholder="••••••••" required minLength={8} />
              </label>
              <label>Confirm new password
                <input type="password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)}
                  autoComplete="new-password" placeholder="••••••••" required minLength={8} />
              </label>
              {error && <p className="auth-error">{error}</p>}
              {notice && <p className="auth-notice">{notice}</p>}
              <button className="auth-submit" disabled={busy}>{busy ? 'Saving…' : 'Update password'}</button>
              <div className="auth-links">
                <button type="button" className="auth-link" onClick={() => { setMode('login'); setError(''); setNotice('') }}>
                  ← Back to sign in
                </button>
              </div>
            </form>
          </>
        )}

        {mode === 'login' && !notice && (
          <p className="auth-footnote">Access is restricted to Cyrexon accounts. Contact your administrator if you cannot sign in.</p>
        )}
      </div>
    </div>
  )
}
