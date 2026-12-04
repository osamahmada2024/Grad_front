"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Moon,
  Sun,
} from "lucide-react";
import { toast } from "sonner";
import { clearSession, resetPassword } from "@/lib/auth";
import { useAuth, useTheme } from "@/components/providers/app-providers";

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { syncSession } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const token = searchParams.get("token") ?? "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  // Clear any active session when landing on a password reset link
  useEffect(() => {
    clearSession();
    syncSession();
  }, [syncSession]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;

    if (!token) {
      setError("This reset link is missing a valid token. Please request a new one.");
      return;
    }
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("The two passwords do not match.");
      return;
    }

    setBusy(true);
    setError("");
    const failure = await resetPassword(token, newPassword);
    if (failure) {
      setError(failure);
    } else {
      setDone(true);
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated. You can now sign in.");
    }
    setBusy(false);
  }

  return (
    <div className="min-h-screen w-full bg-[var(--background)] text-[var(--text-primary)] flex flex-col justify-between relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            "linear-gradient(to right, var(--primary) 1px, transparent 1px), linear-gradient(to bottom, var(--primary) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      <header className="relative z-10 w-full flex items-center justify-between px-6 py-5 max-w-[1280px] mx-auto">
        <div className="flex items-center gap-3">
          <div className="bg-[#0f203a] drop-shadow-[0px_8px_9px_var(--shadow-color)] flex items-center justify-center rounded-[10px] size-[40px] shrink-0">
            <div className="relative h-[25px] w-[22.5px] overflow-hidden shrink-0">
              <img
                src="/cyrexon-logo.png"
                alt="Cyroxen"
                className="absolute h-[157.59%] w-[99.42%] left-[0.29%] top-[-34.9%] max-w-none pointer-events-none"
              />
            </div>
          </div>
          <div className="flex flex-col">
            <span className="text-[16px] font-bold leading-[22px] tracking-[0.04em] text-[var(--text-primary)]">
              CYROXEN
            </span>
            <span className="text-[12px] font-normal leading-[16px] text-[var(--text-secondary)]">
              Security Operations
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          className="h-[38px] px-3.5 rounded-[9px] bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] transition-colors inline-flex items-center gap-2 text-[13px] font-semibold cursor-pointer"
        >
          {theme === "dark" ? (
            <>
              <Sun className="size-4 text-[var(--primary)]" strokeWidth={2} />
              <span>Light Mode</span>
            </>
          ) : (
            <>
              <Moon className="size-4 text-[var(--primary)]" strokeWidth={2} />
              <span>Dark Mode</span>
            </>
          )}
        </button>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-[440px] bg-[var(--surface)] border border-[var(--border)] rounded-[12px] p-6 sm:p-8 flex flex-col gap-6">
          <div className="flex flex-col gap-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--primary)]">
              <KeyRound className="size-3.5" />
              Password Recovery
            </div>
            <h1 className="text-[24px] font-bold leading-[32px] text-[var(--text-primary)]">
              {done ? "Password updated" : "Set a new password"}
            </h1>
            <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
              {done
                ? "Your Cyroxen password has been changed. Sign in with your new credentials."
                : "Choose a password of at least 8 characters for your Cyroxen account."}
            </p>
          </div>

          {!token && !done && (
            <div className="flex flex-col gap-4">
              <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--critical)]/40 bg-[var(--critical)]/10 px-3.5 py-3 text-[13px] text-[var(--critical)]">
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <span>
                  This password reset link is incomplete or invalid. Request a fresh link from the sign-in screen.
                </span>
              </div>
              <Link
                href="/login"
                className="w-full h-[44px] rounded-[8px] bg-[var(--button-primary-background)] text-[var(--button-primary-text)] text-[14px] font-bold hover:brightness-110 transition-all inline-flex items-center justify-center"
              >
                Return to sign in
              </Link>
            </div>
          )}

          {done && (
            <div className="flex flex-col gap-4">
              <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--low)]/40 bg-[var(--low)]/10 px-3.5 py-3 text-[13px] text-[var(--low)]">
                <CheckCircle2 className="size-4 shrink-0 mt-0.5" />
                <span>Your password was updated successfully.</span>
              </div>
              <button
                type="button"
                onClick={() => router.replace("/login")}
                className="w-full h-[44px] rounded-[8px] bg-[var(--button-primary-background)] text-[var(--button-primary-text)] text-[14px] font-bold hover:brightness-110 transition-all inline-flex items-center justify-center cursor-pointer"
              >
                Continue to sign in
              </button>
            </div>
          )}

          {token && !done && (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {error && (
                <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--critical)]/40 bg-[var(--critical)]/10 px-3.5 py-3 text-[13px] text-[var(--critical)]">
                  <AlertCircle className="size-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="reset-page-password"
                  className="text-[12px] font-semibold text-[var(--text-secondary)]"
                >
                  New password
                </label>
                <div className="relative flex items-center">
                  <Lock className="size-4 text-[var(--text-secondary)] absolute left-3 pointer-events-none" />
                  <input
                    id="reset-page-password"
                    type={showPassword ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    minLength={8}
                    required
                    autoFocus
                    className="w-full h-[42px] pl-9 pr-10 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none focus:border-[var(--primary)] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="reset-page-confirm"
                  className="text-[12px] font-semibold text-[var(--text-secondary)]"
                >
                  Confirm new password
                </label>
                <div className="relative flex items-center">
                  <Lock className="size-4 text-[var(--text-secondary)] absolute left-3 pointer-events-none" />
                  <input
                    id="reset-page-confirm"
                    type={showPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="Re-enter new password"
                    minLength={8}
                    required
                    className="w-full h-[42px] pl-9 pr-3 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none focus:border-[var(--primary)] transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full h-[44px] rounded-[8px] bg-[var(--button-primary-background)] text-[var(--button-primary-text)] text-[14px] font-bold hover:brightness-110 disabled:opacity-60 transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {busy && <Loader2 className="size-4 animate-spin" />}
                {busy ? "Updating password…" : "Update password"}
              </button>

              <Link
                href="/login"
                className="inline-flex items-center justify-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
              >
                <ArrowLeft className="size-3.5" />
                Back to sign in
              </Link>
            </form>
          )}
        </div>
      </main>

      <footer className="relative z-10 py-4 text-center text-[12px] text-[var(--text-secondary)]">
        Cyroxen.ai — Security Operations Platform
      </footer>
    </div>
  );
}

export default function AuthResetPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen w-full bg-[var(--background)] flex items-center justify-center text-[var(--text-secondary)]">
          <div className="flex items-center gap-2.5 text-[14px]">
            <Loader2 className="size-5 animate-spin text-[var(--primary)]" />
            <span>Loading password reset…</span>
          </div>
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
