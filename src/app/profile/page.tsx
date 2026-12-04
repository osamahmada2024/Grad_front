"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  MonitorOff,
  Shield,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { useAuth } from "@/components/providers/app-providers";
import {
  changePassword,
  mfaDisable,
  mfaEnable,
  mfaSetup,
} from "@/lib/auth";

type MfaView = "idle" | "qr" | "codes" | "disable";

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

function formatLastLogin(iso?: string | null): string {
  if (!iso) return "Current session";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Current session";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function downloadRecoveryCodes(codes: string[]) {
  const content = [
    "Cyroxen Security Operations — One-Time Recovery Codes",
    "Store these codes in a secure password manager. Each code can be used once.",
    "",
    ...codes,
    "",
  ].join("\n");
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "cyrexon-recovery-codes.txt";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export default function ProfilePage() {
  const router = useRouter();
  const { user, signOut, signOutAll, refreshUser } = useAuth();

  const [signingOut, setSigningOut] = useState(false);
  const [confirmSignOutAll, setConfirmSignOutAll] = useState(false);

  // MFA state
  const [mfaOverride, setMfaOverride] = useState<boolean | null>(null);
  const mfaEnabled = mfaOverride ?? Boolean(user?.mfaEnabled);
  const [mfaView, setMfaView] = useState<MfaView>("idle");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaError, setMfaError] = useState("");
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");

  const displayName = user?.displayName || user?.email || "Analyst";
  const roleLabel = (user?.role || "analyst").replaceAll("_", " ");
  const isBreakGlass = !user || user.id === 0;
  const canManageMfa = Boolean(user && user.id > 0);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    await signOut();
    router.replace("/login");
  }

  async function handleSignOutAll() {
    if (signingOut) return;
    setSigningOut(true);
    await signOutAll();
    toast.success("Signed out on all devices.");
    router.replace("/login");
  }

  async function handleStartMfaSetup() {
    if (mfaBusy) return;
    setMfaBusy(true);
    setMfaError("");
    const outcome = await mfaSetup();
    if ("error" in outcome) {
      setMfaError(outcome.error);
    } else {
      setSecret(outcome.secret);
      const dataUrl = await QRCode.toDataURL(outcome.otpauthUri, {
        margin: 1,
        width: 196,
      });
      setQrDataUrl(dataUrl);
      setMfaCode("");
      setMfaView("qr");
    }
    setMfaBusy(false);
  }

  async function handleConfirmEnable(event: React.FormEvent) {
    event.preventDefault();
    if (mfaBusy) return;
    setMfaBusy(true);
    setMfaError("");
    const outcome = await mfaEnable(mfaCode.trim());
    if ("error" in outcome) {
      setMfaError(outcome.error);
    } else {
      setRecoveryCodes(outcome.recoveryCodes);
      setMfaOverride(true);
      setMfaCode("");
      setMfaView("codes");
      toast.success("Two-factor authentication enabled.");
    }
    setMfaBusy(false);
  }

  async function handleConfirmDisable(event: React.FormEvent) {
    event.preventDefault();
    if (mfaBusy) return;
    setMfaBusy(true);
    setMfaError("");
    const failure = await mfaDisable(mfaCode.trim());
    if (failure) {
      setMfaError(failure);
    } else {
      setMfaOverride(false);
      setMfaCode("");
      setMfaView("idle");
      toast.success("Two-factor authentication disabled.");
    }
    setMfaBusy(false);
  }

  async function handleCopySecret() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      setCopiedSecret(true);
      toast.success("Setup key copied.");
      setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      toast.error("Could not copy setup key.");
    }
  }

  async function handleCopyCodes() {
    if (recoveryCodes.length === 0) return;
    try {
      await navigator.clipboard.writeText(recoveryCodes.join("\n"));
      setCopiedCodes(true);
      toast.success("Recovery codes copied.");
      setTimeout(() => setCopiedCodes(false), 2000);
    } catch {
      toast.error("Could not copy recovery codes.");
    }
  }

  async function handleChangePassword(event: React.FormEvent) {
    event.preventDefault();
    if (pwBusy) return;
    setPwError("");
    setPwSuccess("");

    if (newPassword.length < 8) {
      setPwError("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("New password and confirmation do not match.");
      return;
    }

    setPwBusy(true);
    const failure = await changePassword(currentPassword, newPassword);
    if (failure) {
      const normalized = failure.toLowerCase();
      if (normalized.includes("no_password") || normalized.includes("google")) {
        setPwError(
          "This account signs in with Google only and does not have a local password to change."
        );
      } else {
        setPwError(failure);
      }
    } else {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwSuccess("Password updated successfully.");
      toast.success("Password updated.");
    }
    setPwBusy(false);
  }

  return (
    <AppShell>
      <div className="flex w-full flex-col gap-6">
        <PageHeader
          title="Profile & Security"
          subtitle="Manage your analyst identity, two-factor authentication, and password credentials."
        />

        {/* 1. Profile Overview Card */}
        <section className="rounded-[10px] bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6 flex flex-col gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="size-[64px] rounded-full bg-[var(--surface-elevated)] border border-[var(--border)] flex items-center justify-center overflow-hidden shrink-0 text-[20px] font-bold text-[var(--primary)]">
                {user?.photoUrl ? (
                  <img
                    src={user.photoUrl}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    className="size-full object-cover"
                  />
                ) : (
                  <span>{getInitials(displayName)}</span>
                )}
              </div>

              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[18px] font-bold text-[var(--text-primary)] truncate">
                    {displayName}
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1 h-[22px] px-2.5 rounded-[9px] text-[10px] font-bold uppercase tracking-[0.04em] ${
                      user?.role === "super_admin"
                        ? "bg-[var(--primary)]/15 text-[var(--primary)] border border-[var(--primary)]/30"
                        : "bg-[var(--surface-elevated)] text-[var(--text-secondary)] border border-[var(--border)]"
                    }`}
                  >
                    <Shield className="size-3" />
                    {roleLabel}
                  </span>
                </div>

                <p className="text-[13px] text-[var(--text-secondary)] truncate">
                  {user?.email || "Break-glass administrator"}
                </p>

                <div className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
                  <Clock className="size-3.5 shrink-0" />
                  <span>Last sign-in: {formatLastLogin(user?.lastLoginAt)}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="h-[39px] px-4 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] hover:border-[var(--primary)] text-[var(--text-primary)] text-[13px] font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <LogOut className="size-4 text-[var(--text-secondary)]" />
                Sign out
              </button>

              {!confirmSignOutAll ? (
                <button
                  type="button"
                  onClick={() => setConfirmSignOutAll(true)}
                  disabled={signingOut}
                  className="h-[39px] px-4 rounded-[8px] bg-[var(--surface)] border border-[var(--critical)]/40 hover:bg-[var(--critical)]/10 text-[var(--critical)] text-[13px] font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <MonitorOff className="size-4" />
                  Sign out all devices
                </button>
              ) : (
                <div className="flex items-center gap-2 rounded-[8px] border border-[var(--critical)]/50 bg-[var(--critical)]/10 px-3 py-1.5">
                  <span className="text-[12px] font-medium text-[var(--critical)]">
                    Revoke all sessions?
                  </span>
                  <button
                    type="button"
                    onClick={handleSignOutAll}
                    disabled={signingOut}
                    className="h-[28px] px-2.5 rounded-[6px] bg-[var(--critical)] text-white text-[12px] font-semibold hover:brightness-110 cursor-pointer"
                  >
                    {signingOut ? "Signing out…" : "Confirm"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmSignOutAll(false)}
                    className="h-[28px] px-2 rounded-[6px] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 2. Two-Factor Authentication Card */}
        <section className="rounded-[10px] bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6 flex flex-col gap-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--primary)]">
                Account Security
              </span>
              <h2 className="text-[18px] font-bold text-[var(--text-primary)]">
                Two-Factor Authentication (MFA)
              </h2>
              <p className="text-[13px] leading-[20px] text-[var(--text-secondary)] max-w-[640px]">
                Add a time-based one-time password (TOTP) from Google Authenticator, Authy, or Microsoft Authenticator. Recovery codes let you regain access if you lose your device.
              </p>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 h-[26px] px-3 rounded-[9px] text-[11px] font-bold uppercase tracking-[0.06em] shrink-0 self-start ${
                mfaEnabled
                  ? "bg-[var(--low)]/15 text-[var(--low)] border border-[var(--low)]/30"
                  : "bg-[var(--surface-elevated)] text-[var(--text-secondary)] border border-[var(--border)]"
              }`}
            >
              {mfaEnabled ? (
                <>
                  <ShieldCheck className="size-3.5" />
                  MFA ON
                </>
              ) : (
                <>
                  <ShieldOff className="size-3.5" />
                  MFA OFF
                </>
              )}
            </span>
          </div>

          {mfaError && (
            <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--critical)]/40 bg-[var(--critical)]/10 px-3.5 py-3 text-[13px] text-[var(--critical)]">
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{mfaError}</span>
            </div>
          )}

          {isBreakGlass && (
            <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-3 text-[13px] text-[var(--text-secondary)]">
              <Info className="size-4 shrink-0 text-[var(--primary)] mt-0.5" />
              <span>
                MFA is not available for the break-glass admin session (account ID 0). Sign in with a persisted analyst or super admin account to configure MFA.
              </span>
            </div>
          )}

          {canManageMfa && mfaView === "idle" && !mfaEnabled && (
            <div>
              <button
                type="button"
                onClick={handleStartMfaSetup}
                disabled={mfaBusy}
                className="h-[39px] px-4 rounded-[8px] bg-[var(--button-primary-background)] text-[var(--button-primary-text)] text-[14px] font-bold hover:brightness-110 disabled:opacity-60 transition-all inline-flex items-center gap-2 cursor-pointer"
              >
                {mfaBusy ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <ShieldCheck className="size-4" />
                )}
                {mfaBusy ? "Preparing setup…" : "Enable MFA"}
              </button>
            </div>
          )}

          {canManageMfa && mfaView === "qr" && (
            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-elevated)] p-5 grid grid-cols-1 md:grid-cols-[210px_1fr] gap-6 items-start">
              <div className="flex flex-col items-center gap-2">
                <div className="bg-white p-2.5 rounded-[8px] border border-[var(--border)]">
                  <img
                    src={qrDataUrl}
                    alt="Scan this QR code with your authenticator app"
                    className="size-[180px] block"
                  />
                </div>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Scan with authenticator app
                </span>
              </div>

              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <p className="text-[13px] text-[var(--text-primary)]">
                    <strong className="text-[var(--primary)]">1.</strong> Scan the QR code with your authenticator app, or enter this key manually:
                  </p>
                  <div className="flex items-center gap-2 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] px-3 py-2">
                    <code className="flex-1 font-mono text-[12px] text-[var(--text-primary)] break-all select-all">
                      {secret}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopySecret}
                      className="shrink-0 p-1.5 rounded-[6px] hover:bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--primary)] transition-colors cursor-pointer"
                      title="Copy secret"
                    >
                      {copiedSecret ? (
                        <Check className="size-4 text-[var(--low)]" />
                      ) : (
                        <Copy className="size-4" />
                      )}
                    </button>
                  </div>
                </div>

                <form onSubmit={handleConfirmEnable} className="flex flex-col gap-3">
                  <label
                    htmlFor="profile-mfa-confirm"
                    className="text-[13px] text-[var(--text-primary)]"
                  >
                    <strong className="text-[var(--primary)]">2.</strong> Enter the 6-digit verification code to activate MFA:
                  </label>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      id="profile-mfa-confirm"
                      type="text"
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value)}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="123456"
                      required
                      className="h-[40px] w-[180px] px-3 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] font-mono text-[15px] tracking-[0.16em] text-center text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
                    />
                    <button
                      type="submit"
                      disabled={mfaBusy}
                      className="h-[40px] px-4 rounded-[8px] bg-[var(--button-primary-background)] text-[var(--button-primary-text)] text-[13px] font-bold hover:brightness-110 disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
                    >
                      {mfaBusy && <Loader2 className="size-4 animate-spin" />}
                      {mfaBusy ? "Verifying…" : "Confirm & Enable"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMfaView("idle");
                        setMfaCode("");
                        setMfaError("");
                      }}
                      className="h-[40px] px-3.5 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {canManageMfa && mfaView === "codes" && (
            <div className="rounded-[10px] border border-[var(--low)]/40 bg-[var(--surface-elevated)] p-5 flex flex-col gap-4">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="size-5 text-[var(--low)] shrink-0 mt-0.5" />
                <div className="flex flex-col gap-1">
                  <h3 className="text-[15px] font-bold text-[var(--text-primary)]">
                    Save your one-time recovery codes
                  </h3>
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    These 10 codes are shown only once. Store them securely — each code can be used once if you lose access to your authenticator app.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {recoveryCodes.map((code) => (
                  <code
                    key={code}
                    className="rounded-[6px] bg-[var(--surface)] border border-[var(--border)] px-2.5 py-2 font-mono text-[12px] font-semibold text-center text-[var(--text-primary)] select-all"
                  >
                    {code}
                  </code>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleCopyCodes}
                  className="h-[38px] px-3.5 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--primary)] text-[13px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 cursor-pointer"
                >
                  {copiedCodes ? (
                    <Check className="size-4 text-[var(--low)]" />
                  ) : (
                    <Copy className="size-4 text-[var(--text-secondary)]" />
                  )}
                  {copiedCodes ? "Copied" : "Copy all"}
                </button>

                <button
                  type="button"
                  onClick={() => downloadRecoveryCodes(recoveryCodes)}
                  className="h-[38px] px-3.5 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--primary)] text-[13px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 cursor-pointer"
                >
                  <Download className="size-4 text-[var(--text-secondary)]" />
                  Download .txt
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMfaView("idle");
                    setRecoveryCodes([]);
                    void refreshUser();
                  }}
                  className="h-[38px] px-4 rounded-[8px] bg-[var(--button-primary-background)] text-[var(--button-primary-text)] text-[13px] font-bold hover:brightness-110 ml-auto cursor-pointer"
                >
                  I saved them
                </button>
              </div>
            </div>
          )}

          {canManageMfa && mfaView === "idle" && mfaEnabled && (
            <div>
              <button
                type="button"
                onClick={() => {
                  setMfaView("disable");
                  setMfaCode("");
                  setMfaError("");
                }}
                className="h-[39px] px-4 rounded-[8px] bg-[var(--surface)] border border-[var(--critical)]/40 hover:bg-[var(--critical)]/10 text-[var(--critical)] text-[13px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <ShieldOff className="size-4" />
                Disable MFA
              </button>
            </div>
          )}

          {canManageMfa && mfaView === "disable" && (
            <form
              onSubmit={handleConfirmDisable}
              className="rounded-[10px] border border-[var(--critical)]/30 bg-[var(--surface-elevated)] p-4 flex flex-col gap-3"
            >
              <p className="text-[13px] text-[var(--text-primary)]">
                Enter a valid 6-digit authenticator code or unused recovery code to disable MFA.
                {user?.role === "super_admin" && (
                  <span className="text-[var(--text-secondary)]">
                    {" "}
                    Note: super admins may be prompted to re-enroll at next web sign-in.
                  </span>
                )}
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  autoComplete="one-time-code"
                  placeholder="123456 or XXXXX-XXXXX"
                  required
                  className="h-[40px] w-[220px] px-3 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] font-mono text-[14px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)]"
                />
                <button
                  type="submit"
                  disabled={mfaBusy}
                  className="h-[40px] px-4 rounded-[8px] bg-[var(--critical)] text-white text-[13px] font-semibold hover:brightness-110 disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
                >
                  {mfaBusy && <Loader2 className="size-4 animate-spin" />}
                  {mfaBusy ? "Disabling…" : "Confirm disable"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMfaView("idle");
                    setMfaCode("");
                    setMfaError("");
                  }}
                  className="h-[40px] px-3.5 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </section>

        {/* 3. Change Password Card */}
        <section className="rounded-[10px] bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6 flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--primary)]">
              Credentials
            </span>
            <h2 className="text-[18px] font-bold text-[var(--text-primary)]">
              Change Password
            </h2>
            <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
              Update your local password for password-backed admin accounts. Google-only accounts manage authentication through Google Workspace.
            </p>
          </div>

          {isBreakGlass ? (
            <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-3 text-[13px] text-[var(--text-secondary)]">
              <Info className="size-4 shrink-0 text-[var(--primary)] mt-0.5" />
              <span>
                Password changes are not supported for the break-glass admin session.
              </span>
            </div>
          ) : (
            <form onSubmit={handleChangePassword} className="flex flex-col gap-4 max-w-[480px]">
              {pwError && (
                <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--critical)]/40 bg-[var(--critical)]/10 px-3.5 py-3 text-[13px] text-[var(--critical)]">
                  <AlertCircle className="size-4 shrink-0 mt-0.5" />
                  <span>{pwError}</span>
                </div>
              )}

              {pwSuccess && (
                <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--low)]/40 bg-[var(--low)]/10 px-3.5 py-3 text-[13px] text-[var(--low)]">
                  <CheckCircle2 className="size-4 shrink-0 mt-0.5" />
                  <span>{pwSuccess}</span>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="current-password"
                  className="text-[12px] font-semibold text-[var(--text-secondary)]"
                >
                  Current password
                </label>
                <div className="relative flex items-center">
                  <Lock className="size-4 text-[var(--text-secondary)] absolute left-3 pointer-events-none" />
                  <input
                    id="current-password"
                    type={showPasswords ? "text" : "password"}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    placeholder="Enter current password"
                    required
                    className="w-full h-[40px] pl-9 pr-10 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none focus:border-[var(--primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((prev) => !prev)}
                    aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
                    className="absolute right-3 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {showPasswords ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="new-password"
                    className="text-[12px] font-semibold text-[var(--text-secondary)]"
                  >
                    New password
                  </label>
                  <div className="relative flex items-center">
                    <KeyRound className="size-4 text-[var(--text-secondary)] absolute left-3 pointer-events-none" />
                    <input
                      id="new-password"
                      type={showPasswords ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      autoComplete="new-password"
                      placeholder="Min 8 characters"
                      minLength={8}
                      required
                      className="w-full h-[40px] pl-9 pr-3 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none focus:border-[var(--primary)]"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="confirm-new-password"
                    className="text-[12px] font-semibold text-[var(--text-secondary)]"
                  >
                    Confirm new password
                  </label>
                  <div className="relative flex items-center">
                    <KeyRound className="size-4 text-[var(--text-secondary)] absolute left-3 pointer-events-none" />
                    <input
                      id="confirm-new-password"
                      type={showPasswords ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      placeholder="Re-enter password"
                      minLength={8}
                      required
                      className="w-full h-[40px] pl-9 pr-3 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none focus:border-[var(--primary)]"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={pwBusy}
                  className="h-[39px] px-4 rounded-[8px] bg-[var(--button-primary-background)] text-[var(--button-primary-text)] text-[14px] font-bold hover:brightness-110 disabled:opacity-60 transition-all inline-flex items-center gap-2 cursor-pointer"
                >
                  {pwBusy && <Loader2 className="size-4 animate-spin" />}
                  {pwBusy ? "Updating…" : "Update password"}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </AppShell>
  );
}
