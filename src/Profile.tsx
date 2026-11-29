import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { mfaDisable, mfaEnable, mfaSetup, signOut, type Session } from './auth'

type MfaView = 'idle' | 'qr' | 'codes' | 'disable'

export default function Profile({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  function initials(name: string) {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || '?'
  }

  const name = session.user.displayName || session.user.email || 'Analyst'
  const canManageMfa = session.user.id > 0
  const [mfaEnabled, setMfaEnabled] = useState(!!session.user.mfaEnabled)
  const [view, setView] = useState<MfaView>('idle')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [secret, setSecret] = useState('')
  const [code, setCode] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setMfaEnabled(!!session.user.mfaEnabled)
  }, [session.user.mfaEnabled])

  async function startSetup() {
    if (busy) return
    setBusy(true); setError('')
    const outcome = await mfaSetup()
    if ('error' in outcome) setError(outcome.error)
    else {
      setSecret(outcome.secret)
      setQrDataUrl(await QRCode.toDataURL(outcome.otpauthUri, { margin: 1, width: 180 }))
      setView('qr')
    }
    setBusy(false)
  }

  async function confirmEnable() {
    if (busy) return
    setBusy(true); setError('')
    const outcome = await mfaEnable(code)
    if ('error' in outcome) setError(outcome.error)
    else {
      setRecoveryCodes(outcome.recoveryCodes)
      setMfaEnabled(true)
      setCode('')
      setView('codes')
    }
    setBusy(false)
  }

  async function confirmDisable() {
    if (busy) return
    setBusy(true); setError('')
    const failure = await mfaDisable(code)
    if (failure) setError(failure)
    else {
      setMfaEnabled(false)
      setCode('')
      setView('idle')
    }
    setBusy(false)
  }

  return (
    <div className="profile-page">
      <section className="panel profile-card">
        <span className="avatar xlarge">
          {session.user.photoUrl
            ? <img src={session.user.photoUrl} alt="" referrerPolicy="no-referrer" />
            : initials(name)}
        </span>
        <div className="profile-card-info">
          <h2>{name}</h2>
          <p>{session.user.email}</p>
          <div className="profile-badges">
            <span className="profile-role">{session.user.role.replaceAll('_', ' ')}</span>
          </div>
        </div>
        <button className="profile-signout" onClick={() => { void signOut().then(onSignOut) }}>Sign out</button>
      </section>

      <section className="panel profile-mfa">
        <div className="profile-mfa-head">
          <div>
            <p className="profile-title">Security</p>
            <h2>Two-factor authentication</h2>
            <p className="profile-mfa-lead">
              A second factor from your authenticator app (Google Authenticator, Authy, Microsoft Authenticator…)
              on top of your sign-in. Recovery codes let you back in without the app.
            </p>
          </div>
          <span className={`mfa-status ${mfaEnabled ? 'on' : 'off'}`}>{mfaEnabled ? 'ON' : 'OFF'}</span>
        </div>

        {error && <p className="auth-error">{error}</p>}

        {canManageMfa && view === 'idle' && !mfaEnabled && (
          <div className="mfa-actions">
            <button className="profile-save" onClick={() => { void startSetup() }} disabled={busy}>
              {busy ? 'Preparing…' : 'Enable MFA'}
            </button>
          </div>
        )}
        {!canManageMfa && (
          <p className="mfa-hint">MFA is not available for the break-glass admin session.</p>
        )}

        {view === 'qr' && (
          <div className="mfa-setup">
            <div className="mfa-qr"><img src={qrDataUrl} alt="Scan this QR code with your authenticator app" /></div>
            <div className="mfa-setup-info">
              <p><strong>1.</strong> Scan the QR code with your authenticator app.</p>
              <p><strong>2.</strong> Or enter this key manually:</p>
              <code className="mfa-secret">{secret}</code>
              <p><strong>3.</strong> Enter the 6-digit code it shows to confirm.</p>
              <div className="mfa-inline-form">
                <input value={code} onChange={event => setCode(event.target.value)}
                  autoComplete="one-time-code" placeholder="123456" />
                <button className="profile-save" onClick={() => { void confirmEnable() }} disabled={busy}>
                  {busy ? 'Verifying…' : 'Confirm'}
                </button>
                <button className="profile-signout" onClick={() => { setView('idle'); setCode(''); setError('') }}>Cancel</button>
              </div>
            </div>
          </div>
        )}

        {view === 'codes' && (
          <div className="mfa-recovery">
            <p className="profile-title">Recovery codes — shown only once. Store them somewhere safe.</p>
            <div className="mfa-codes">
              {recoveryCodes.map(item => <code key={item}>{item}</code>)}
            </div>
            <button className="profile-save" onClick={() => { setView('idle'); setRecoveryCodes([]) }}>
              I saved them
            </button>
          </div>
        )}

        {view === 'idle' && mfaEnabled && (
          <div className="mfa-actions">
            <button className="profile-save" onClick={() => { setView('disable'); setError('') }}>
              Disable MFA
            </button>
          </div>
        )}
        {view === 'disable' && (
          <div className="mfa-inline-form">
            <input value={code} onChange={event => setCode(event.target.value)}
              autoComplete="one-time-code" placeholder="Code or recovery code" />
            <button className="profile-signout" onClick={() => { void confirmDisable() }} disabled={busy}>
              {busy ? 'Turning off…' : 'Confirm disable'}
            </button>
            <button className="profile-signout" onClick={() => { setView('idle'); setCode(''); setError('') }}>Cancel</button>
          </div>
        )}
      </section>
    </div>
  )
}
