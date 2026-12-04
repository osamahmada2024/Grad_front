"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import QRCode from "qrcode";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import { toast } from "sonner";
import {
  forgotPassword,
  getSession,
  loginWithPassword,
  mfaComplete,
  mfaSetupInfo,
  resetPassword,
  startDemoSession,
  startGoogleSignIn,
  verifyMfa,
} from "@/lib/auth";
import { useAuth, useTheme } from "@/components/providers/app-providers";

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

type AuthMode = "login" | "mfa" | "mfa-setup" | "forgot" | "reset";

const RADAR_BLIPS = [
  { id: "b1", top: "24%", left: "68%", color: "var(--primary)", delay: 0.4, size: 7 },
  { id: "b2", top: "66%", left: "74%", color: "var(--low)", delay: 1.8, size: 6 },
  { id: "b3", top: "71%", left: "29%", color: "var(--secondary)", delay: 3.1, size: 7 },
  { id: "b4", top: "31%", left: "26%", color: "var(--primary)", delay: 4.5, size: 6 },
] as const;

const SHOWCASE_SLIDES = [
  {
    title: "Continuous Threat Visibility",
    subtitle: "Real-time kernel telemetry across endpoints, containers, and cloud workloads.",
  },
  {
    title: "AI-Accelerated Alert Triage",
    subtitle: "Automated Sigma correlation and anomaly scoring with sub-second precision.",
  },
  {
    title: "MITRE ATT&CK Coverage",
    subtitle: "Map adversary tactics and techniques across every active kill chain.",
  },
  {
    title: "Zero-Trust Access Control",
    subtitle: "Enforced workspace SSO, TOTP authentication, and audit-logged sessions.",
  },
] as const;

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

function CyrexonBrandLockup() {
  return (
    <div className="flex items-center gap-3">
      <div className="bg-[#0f203a] drop-shadow-[0px_8px_9px_var(--shadow-color)] flex items-center justify-center rounded-[10px] size-[40px] shrink-0 ring-1 ring-white/10">
        <div className="relative h-[25px] w-[22.5px] overflow-hidden shrink-0">
          <img
            src="/cyrexon-logo.png"
            alt="Cyroxen"
            className="absolute h-[157.59%] w-[99.42%] left-[0.29%] top-[-34.9%] max-w-none pointer-events-none"
          />
        </div>
      </div>
      <div className="flex flex-col">
        <span className="text-[16px] font-bold leading-[20px] tracking-[0.06em] text-[var(--text-primary)]">
          CYROXEN
        </span>
        <span className="text-[11px] font-medium leading-[15px] text-[var(--text-secondary)]">
          Security Operations
        </span>
      </div>
    </div>
  );
}

function ThemeToggleButton({
  theme,
  toggleTheme,
  className = "",
}: {
  theme: string;
  toggleTheme: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
      className={`h-[36px] px-3 rounded-[9px] bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] hover:border-[var(--primary)]/50 transition-colors inline-flex items-center gap-2 text-[12px] font-semibold cursor-pointer ${className}`}
    >
      {theme === "dark" ? (
        <>
          <Sun className="size-3.5 text-[var(--primary)]" strokeWidth={2} />
          <span>Light</span>
        </>
      ) : (
        <>
          <Moon className="size-3.5 text-[var(--primary)]" strokeWidth={2} />
          <span>Dark</span>
        </>
      )}
    </button>
  );
}

function LeftShowcasePanel({ prefersReducedMotion }: { prefersReducedMotion: boolean | null }) {
  const year = new Date().getFullYear();
  const [slideIndex, setSlideIndex] = useState(0);

  useEffect(() => {
    if (prefersReducedMotion) return;
    const interval = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % SHOWCASE_SLIDES.length);
    }, 3500);
    return () => window.clearInterval(interval);
  }, [prefersReducedMotion]);

  const activeSlide = SHOWCASE_SLIDES[slideIndex];

  return (
    <aside
      aria-label="Cyroxen Security Operations"
      className="hidden lg:flex flex-col items-center justify-center p-12 relative overflow-hidden border-r border-[var(--border)] bg-[var(--surface)]"
      style={{
        backgroundImage:
          "linear-gradient(155deg, color-mix(in srgb, var(--surface-elevated) 50%, var(--surface)) 0%, var(--surface) 55%, color-mix(in srgb, var(--background) 80%, var(--surface)) 100%)",
      }}
    >
      {/* Subtle architectural grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            "linear-gradient(to right, var(--primary) 1px, transparent 1px), linear-gradient(to bottom, var(--primary) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      {/* Soft ambient radial glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 size-[460px] rounded-full blur-3xl"
        style={{
          background:
            "radial-gradient(circle, color-mix(in srgb, var(--primary) 16%, transparent) 0%, color-mix(in srgb, var(--secondary) 8%, transparent) 48%, transparent 72%)",
        }}
      />

      {/* Center: Minimal Animated Radar Centerpiece + Smooth Transitioning Taglines */}
      <div className="relative z-10 flex flex-col items-center justify-center gap-9">
        <motion.div
          initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: prefersReducedMotion ? 0.01 : 0.5, ease: EASE_OUT_EXPO }}
          className="relative flex items-center justify-center size-[320px] xl:size-[360px] rounded-full"
          aria-hidden="true"
        >
          {/* Outer ring */}
          <div className="absolute inset-0 rounded-full border border-[var(--border)] bg-[var(--background)]/45 backdrop-blur-[2px]" />

          {/* Concentric rings */}
          <div className="absolute inset-[14%] rounded-full border border-[var(--border)]/80" />
          <div className="absolute inset-[29%] rounded-full border border-dashed border-[var(--primary)]/30" />
          <div className="absolute inset-[44%] rounded-full border border-[var(--border)]/70" />

          {/* Subtle crosshair axes */}
          <div className="absolute inset-x-0 top-1/2 h-px bg-gradient-to-r from-transparent via-[var(--border)] to-transparent" />
          <div className="absolute inset-y-0 left-1/2 w-px bg-gradient-to-b from-transparent via-[var(--border)] to-transparent" />

          {/* Rotating radar sweep beam */}
          <motion.div
            animate={prefersReducedMotion ? undefined : { rotate: 360 }}
            transition={
              prefersReducedMotion
                ? undefined
                : { duration: 6, repeat: Infinity, ease: "linear" }
            }
            className="absolute inset-0 rounded-full overflow-hidden"
          >
            <div
              className="absolute inset-0 rounded-full"
              style={{
                background:
                  "conic-gradient(from 0deg, transparent 0deg, transparent 275deg, color-mix(in srgb, var(--primary) 6%, transparent) 315deg, color-mix(in srgb, var(--primary) 30%, transparent) 356deg, color-mix(in srgb, var(--primary) 65%, transparent) 360deg)",
              }}
            />
            {/* Crisp leading sweep needle */}
            <div
              className="absolute top-0 left-1/2 h-1/2 w-[1.5px] -translate-x-1/2 origin-bottom"
              style={{
                background:
                  "linear-gradient(to top, var(--primary), color-mix(in srgb, var(--primary) 40%, transparent))",
                boxShadow: "0 0 12px var(--primary)",
              }}
            />
          </motion.div>

          {/* Subtle pulsing threat/telemetry blips */}
          {RADAR_BLIPS.map((blip) => (
            <motion.span
              key={blip.id}
              style={{
                top: blip.top,
                left: blip.left,
                width: blip.size,
                height: blip.size,
                backgroundColor: blip.color,
                boxShadow: `0 0 10px ${blip.color}`,
              }}
              animate={
                prefersReducedMotion
                  ? { opacity: 0.75 }
                  : { opacity: [0.2, 1, 0.2], scale: [0.85, 1.35, 0.85] }
              }
              transition={
                prefersReducedMotion
                  ? undefined
                  : {
                      duration: 3.2,
                      delay: blip.delay,
                      repeat: Infinity,
                      ease: "easeInOut",
                    }
              }
              className="absolute rounded-full -translate-x-1/2 -translate-y-1/2"
            />
          ))}

          {/* Center Cyroxen Brand Hub */}
          <div className="relative z-10 flex items-center justify-center size-[64px] rounded-[16px] bg-[#0f203a] border border-[var(--primary)]/40 shadow-[0_0_28px_color-mix(in_srgb,var(--primary)_28%,transparent)]">
            <div className="relative h-[34px] w-[30.5px] overflow-hidden shrink-0">
              <img
                src="/cyrexon-logo.png"
                alt=""
                className="absolute h-[157.59%] w-[99.42%] left-[0.29%] top-[-34.9%] max-w-none pointer-events-none"
              />
            </div>
          </div>
        </motion.div>

        {/* Smooth Transitioning SOC Taglines */}
        <div className="flex flex-col items-center gap-4 w-full max-w-[400px]">
          <div className="min-h-[82px] w-full flex items-center justify-center text-center">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeSlide.title}
                initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -10 }}
                transition={{
                  duration: prefersReducedMotion ? 0.01 : 0.35,
                  ease: EASE_OUT_EXPO,
                }}
                className="flex flex-col gap-2"
              >
                <h2 className="text-[22px] font-bold leading-[28px] tracking-[-0.01em] text-[var(--text-primary)]">
                  {activeSlide.title}
                </h2>
                <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
                  {activeSlide.subtitle}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Subtle Dot Indicators */}
          <div className="flex items-center gap-2" role="tablist" aria-label="Platform highlights">
            {SHOWCASE_SLIDES.map((slide, idx) => {
              const isActive = idx === slideIndex;
              return (
                <button
                  key={slide.title}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={slide.title}
                  onClick={() => setSlideIndex(idx)}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    isActive
                      ? "w-6 bg-[var(--primary)]"
                      : "w-1.5 bg-[var(--border)] hover:bg-[var(--text-secondary)]/60"
                  }`}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom: Minimal Footer */}
      <footer className="absolute bottom-6 inset-x-0 z-10 text-center text-[12px] text-[var(--text-secondary)]">
        © {year} Cyroxen.ai — Security Operations Platform
      </footer>
    </aside>
  );
}

interface LoginContentProps {
  paramError: string;
  paramMfaTicket: string;
  paramMfaSetup: boolean;
  paramResetToken: string;
}

function LoginContent({
  paramError,
  paramMfaTicket,
  paramMfaSetup,
  paramResetToken,
}: LoginContentProps) {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const { isAuthenticated, isLoading, syncSession } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [mode, setMode] = useState<AuthMode>(() => {
    if (paramMfaTicket && paramMfaSetup) return "mfa-setup";
    if (paramMfaTicket) return "mfa";
    if (paramResetToken) return "reset";
    return "login";
  });

  const [mfaTicket, setMfaTicket] = useState(paramMfaTicket);
  const [resetToken, setResetToken] = useState(paramResetToken);
  const [error, setError] = useState(paramError);
  const [notice, setNotice] = useState(() => {
    if (paramMfaTicket && paramMfaSetup) {
      return "Two-factor authentication is required for admin accounts. Scan the QR code to enroll.";
    }
    if (paramMfaTicket) {
      return "Enter the 6-digit code from your authenticator app or a recovery code.";
    }
    return "";
  });

  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [mfaCode, setMfaCode] = useState("");
  const [setupQr, setSetupQr] = useState("");
  const [setupSecret, setSetupSecret] = useState("");
  const [setupDone, setSetupDone] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);

  const setupLoading =
    mode === "mfa-setup" && Boolean(mfaTicket) && !setupDone && !setupQr && !error;

  // Redirect already-authenticated users unless they are finishing forced MFA recovery code display
  useEffect(() => {
    if (!isLoading && isAuthenticated && !setupDone) {
      router.replace("/");
    }
  }, [isAuthenticated, isLoading, router, setupDone]);

  // Forced MFA enrollment: load TOTP secret + QR code automatically
  useEffect(() => {
    if (mode !== "mfa-setup" || !mfaTicket || setupDone || setupQr) return;
    let active = true;
    void mfaSetupInfo(mfaTicket).then(async (outcome) => {
      if (!active) return;
      if ("error" in outcome) {
        setError(outcome.error);
        return;
      }
      setSetupSecret(outcome.secret);
      const dataUrl = await QRCode.toDataURL(outcome.otpauthUri, {
        margin: 1,
        width: 196,
      });
      if (active) {
        setSetupQr(dataUrl);
      }
    });

    return () => {
      active = false;
    };
  }, [mode, mfaTicket, setupDone, setupQr]);

  const finishSignIn = useCallback(() => {
    const session = getSession();
    if (session) {
      syncSession();
      router.replace("/");
    }
  }, [router, syncSession]);

  const handleDemoPreview = useCallback(() => {
    if (busy) return;
    startDemoSession();
    syncSession();
    toast.success("Demo Preview Mode active — exploring sample SOC telemetry.");
    router.replace("/");
  }, [busy, router, syncSession]);

  const resetToLogin = useCallback(() => {
    setMode("login");
    setMfaTicket("");
    setMfaCode("");
    setSetupQr("");
    setSetupSecret("");
    setSetupDone(false);
    setRecoveryCodes([]);
    setError("");
    setNotice("");
  }, []);

  async function handlePasswordLogin(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");

    const outcome = await loginWithPassword(email.trim(), password);
    if ("mfaTicket" in outcome && outcome.setup) {
      setMfaTicket(outcome.mfaTicket);
      setSetupQr("");
      setSetupSecret("");
      setSetupDone(false);
      setMfaCode("");
      setMode("mfa-setup");
      setNotice(
        "Two-factor authentication is required for admin accounts. Scan the QR code to enroll."
      );
    } else if ("mfaTicket" in outcome) {
      setMfaTicket(outcome.mfaTicket);
      setMfaCode("");
      setMode("mfa");
      setNotice(
        "Enter the 6-digit code from your authenticator app or one of your recovery codes."
      );
    } else if ("error" in outcome) {
      setError(outcome.error);
    } else {
      finishSignIn();
    }
    setBusy(false);
  }

  async function handleVerifyMfa(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !mfaTicket) return;
    setBusy(true);
    setError("");
    setNotice("");

    const outcome = await verifyMfa(mfaTicket, mfaCode.trim());
    if ("error" in outcome) {
      setError(outcome.error);
    } else {
      finishSignIn();
    }
    setBusy(false);
  }

  async function handleCompleteMfaSetup(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !mfaTicket) return;
    setBusy(true);
    setError("");
    setNotice("");

    const outcome = await mfaComplete(mfaTicket, mfaCode.trim());
    if ("error" in outcome) {
      setError(outcome.error);
    } else {
      setRecoveryCodes(outcome.recoveryCodes ?? []);
      setSetupDone(true);
      setMfaCode("");
      toast.success("Two-factor authentication enabled.");
    }
    setBusy(false);
  }

  async function handleForgotPassword(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");

    const result = await forgotPassword(email.trim());
    if (!result.ok) {
      setError(result.message);
    } else if (result.devResetToken) {
      setResetToken(result.devResetToken);
      setMode("reset");
      setNotice(
        "Development mode: no email provider is configured locally — set your new password below."
      );
    } else {
      setNotice(
        result.message ||
          `If ${email.trim()} is registered, a password reset link is on its way.`
      );
    }
    setBusy(false);
  }

  async function handleResetPassword(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!resetToken) {
      setError("Missing or expired reset token. Please request a new reset link.");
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
    setNotice("");

    const failure = await resetPassword(resetToken, newPassword);
    if (failure) {
      setError(failure);
    } else {
      setMode("login");
      setResetToken("");
      setPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setNotice("Password updated. Sign in with your email and new password.");
      toast.success("Password updated successfully.");
    }
    setBusy(false);
  }

  async function handleCopySecret() {
    if (!setupSecret) return;
    try {
      await navigator.clipboard.writeText(setupSecret);
      setCopiedSecret(true);
      toast.success("Manual setup key copied to clipboard.");
      setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      toast.error("Could not copy key.");
    }
  }

  async function handleCopyCodes() {
    if (recoveryCodes.length === 0) return;
    try {
      await navigator.clipboard.writeText(recoveryCodes.join("\n"));
      setCopiedCodes(true);
      toast.success("Recovery codes copied to clipboard.");
      setTimeout(() => setCopiedCodes(false), 2000);
    } catch {
      toast.error("Could not copy recovery codes.");
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-[var(--background)] text-[var(--text-primary)]">
        {/* Left Half: Brand & SOC Telemetry Showcase */}
        <LeftShowcasePanel prefersReducedMotion={prefersReducedMotion} />

        {/* Right Half: Auth Workspace */}
        <main className="flex flex-col justify-center items-center p-6 sm:p-12 bg-[var(--background)] relative">
          {/* Desktop Theme Toggle (Top-Right) */}
          <div className="hidden lg:block absolute top-6 right-6 z-20">
            <ThemeToggleButton theme={theme} toggleTheme={toggleTheme} />
          </div>

          {/* Mobile Compact Header (< lg) */}
          <header className="lg:hidden w-full max-w-[440px] flex items-center justify-between mb-6">
            <CyrexonBrandLockup />
            <ThemeToggleButton theme={theme} toggleTheme={toggleTheme} />
          </header>

          {/* Centered Auth Card */}
          <motion.div
            initial={{
              opacity: 0,
              y: prefersReducedMotion ? 0 : 12,
              scale: prefersReducedMotion ? 1 : 0.99,
            }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{
              duration: prefersReducedMotion ? 0.01 : 0.28,
              ease: EASE_OUT_EXPO,
            }}
            className="w-full max-w-[440px] bg-[var(--surface)] border border-[var(--border)] rounded-[14px] p-6 sm:p-8 shadow-[0_12px_32px_var(--shadow-color)]"
          >
            <AnimatePresence mode="wait" initial={false}>
              {/* Mode: LOGIN */}
              {mode === "login" && (
                <motion.div
                  key="mode-login"
                  initial={{ opacity: 0, x: prefersReducedMotion ? 0 : 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: prefersReducedMotion ? 0 : -10 }}
                  transition={{
                    duration: prefersReducedMotion ? 0.01 : 0.2,
                    ease: EASE_OUT_EXPO,
                  }}
                  className="flex flex-col gap-6"
                >
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--primary)]">
                      Security Operations Console
                    </span>
                    <h1 className="text-[24px] font-bold leading-[32px] text-[var(--text-primary)]">
                      Sign in to Cyroxen
                    </h1>
                    <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
                      Authenticate with your workspace Google account or admin credentials.
                    </p>
                  </div>

                  {notice && (
                    <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--primary)]/30 bg-[var(--surface-elevated)] px-3.5 py-3 text-[13px] text-[var(--text-primary)]">
                      <CheckCircle2 className="size-4 shrink-0 text-[var(--primary)] mt-0.5" />
                      <span>{notice}</span>
                    </div>
                  )}

                  {error && (
                    <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--critical)]/40 bg-[var(--critical)]/10 px-3.5 py-3 text-[13px] text-[var(--critical)]">
                      <AlertCircle className="size-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={startGoogleSignIn}
                    className="w-full h-[44px] px-4 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] hover:border-[var(--primary)] text-[var(--text-primary)] text-[14px] font-semibold transition-colors inline-flex items-center justify-center gap-2.5 cursor-pointer"
                  >
                    <svg viewBox="0 0 24 24" className="size-[18px] shrink-0" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.1h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.2-2.1 3.7-5.1 3.7-8.6z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.2 1.2-3.2 0-5.9-2.1-6.9-5l-3.9 3C3.2 21.3 7.3 24 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.1 14.4c-.3-.7-.4-1.5-.4-2.4s.2-1.7.4-2.4l-3.9-3C.4 8.2 0 10 0 12s.4 3.8 1.2 5.4l3.9-3z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.8c1.8 0 3.3.6 4.4 1.7l3.3-3.3C17.9 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.6l3.9 3c1-2.9 3.7-4.8 6.9-4.8z"
                      />
                    </svg>
                    Continue with Google
                  </button>

                  <div className="relative flex items-center justify-center">
                    <div className="w-full border-t border-[var(--border)]" />
                    <span className="bg-[var(--surface)] px-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)] whitespace-nowrap">
                      or admin email
                    </span>
                    <div className="w-full border-t border-[var(--border)]" />
                  </div>

                  <form onSubmit={handlePasswordLogin} className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="login-email"
                        className="text-[12px] font-semibold text-[var(--text-secondary)]"
                      >
                        Email address
                      </label>
                      <div className="relative flex items-center">
                        <Mail className="size-4 text-[var(--text-secondary)] absolute left-3 pointer-events-none" />
                        <input
                          id="login-email"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          autoComplete="email"
                          placeholder="admin@cyrexon.ai"
                          required
                          className="w-full h-[42px] pl-9 pr-3 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none focus:border-[var(--primary)] transition-colors"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="login-password"
                          className="text-[12px] font-semibold text-[var(--text-secondary)]"
                        >
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setMode("forgot");
                            setError("");
                            setNotice("");
                          }}
                          className="text-[12px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative flex items-center">
                        <Lock className="size-4 text-[var(--text-secondary)] absolute left-3 pointer-events-none" />
                        <input
                          id="login-password"
                          type={showPassword ? "text" : "password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          autoComplete="current-password"
                          placeholder="••••••••"
                          required
                          className="w-full h-[42px] pl-9 pr-10 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none focus:border-[var(--primary)] transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          className="absolute right-3 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="size-4" />
                          ) : (
                            <Eye className="size-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full h-[44px] mt-1 rounded-[8px] bg-[var(--button-primary-background)] text-[var(--button-primary-text)] text-[14px] font-bold hover:brightness-110 disabled:opacity-60 transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {busy && <Loader2 className="size-4 animate-spin" />}
                      {busy ? "Signing in…" : "Sign in"}
                    </button>
                  </form>

                  <button
                    type="button"
                    onClick={handleDemoPreview}
                    disabled={busy}
                    className="w-full h-[40px] px-4 rounded-[8px] bg-transparent border border-dashed border-[var(--border)] hover:border-[var(--primary)]/70 hover:bg-[var(--surface-elevated)]/70 text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[13px] font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Sparkles className="size-4 text-[var(--primary)]" strokeWidth={1.9} />
                    Preview UI (Demo Mode)
                  </button>

                  <p className="text-[12px] leading-[18px] text-[var(--text-secondary)] text-center pt-1 border-t border-[var(--border)]">
                    Access is restricted to authorized Cyroxen personnel. Sessions expire
                    automatically.
                  </p>
                </motion.div>
              )}

              {/* Mode: MFA VERIFY */}
              {mode === "mfa" && (
                <motion.div
                  key="mode-mfa"
                  initial={{ opacity: 0, x: prefersReducedMotion ? 0 : 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: prefersReducedMotion ? 0 : -10 }}
                  transition={{
                    duration: prefersReducedMotion ? 0.01 : 0.2,
                    ease: EASE_OUT_EXPO,
                  }}
                  className="flex flex-col gap-6"
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--primary)]">
                      <ShieldCheck className="size-3.5" />
                      Two-Factor Authentication
                    </div>
                    <h1 className="text-[24px] font-bold leading-[32px] text-[var(--text-primary)]">
                      Enter verification code
                    </h1>
                    <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
                      Enter the current 6-digit code from your authenticator app, or one of your
                      one-time recovery codes.
                    </p>
                  </div>

                  {notice && !error && (
                    <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-[12px] text-[var(--text-secondary)]">
                      {notice}
                    </div>
                  )}

                  {error && (
                    <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--critical)]/40 bg-[var(--critical)]/10 px-3.5 py-3 text-[13px] text-[var(--critical)]">
                      <AlertCircle className="size-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <form onSubmit={handleVerifyMfa} className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="mfa-code"
                        className="text-[12px] font-semibold text-[var(--text-secondary)]"
                      >
                        Authenticator or recovery code
                      </label>
                      <input
                        id="mfa-code"
                        type="text"
                        value={mfaCode}
                        onChange={(e) => setMfaCode(e.target.value)}
                        inputMode="text"
                        autoComplete="one-time-code"
                        placeholder="123456 or XXXXX-XXXXX"
                        required
                        autoFocus
                        className="w-full h-[46px] px-3.5 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] font-mono text-[16px] tracking-[0.12em] text-center text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 placeholder:tracking-normal focus:outline-none focus:border-[var(--primary)] transition-colors"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full h-[44px] rounded-[8px] bg-[var(--button-primary-background)] text-[var(--button-primary-text)] text-[14px] font-bold hover:brightness-110 disabled:opacity-60 transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {busy && <Loader2 className="size-4 animate-spin" />}
                      {busy ? "Verifying…" : "Verify and sign in"}
                    </button>

                    <button
                      type="button"
                      onClick={resetToLogin}
                      className="inline-flex items-center justify-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="size-3.5" />
                      Back to sign in
                    </button>
                  </form>
                </motion.div>
              )}

              {/* Mode: FORCED MFA SETUP */}
              {mode === "mfa-setup" && (
                <motion.div
                  key="mode-mfa-setup"
                  initial={{ opacity: 0, x: prefersReducedMotion ? 0 : 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: prefersReducedMotion ? 0 : -10 }}
                  transition={{
                    duration: prefersReducedMotion ? 0.01 : 0.2,
                    ease: EASE_OUT_EXPO,
                  }}
                  className="flex flex-col gap-6"
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--primary)]">
                      <ShieldCheck className="size-3.5" />
                      Required Admin Enrollment
                    </div>
                    <h1 className="text-[24px] font-bold leading-[32px] text-[var(--text-primary)]">
                      {setupDone ? "Save your recovery codes" : "Secure your account"}
                    </h1>
                    <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
                      {setupDone
                        ? "MFA is now active. Save these 10 one-time recovery codes somewhere safe — they are shown only once."
                        : "Admin accounts require MFA. Scan the QR code with Google Authenticator, Authy, or Microsoft Authenticator and confirm the 6-digit code."}
                    </p>
                  </div>

                  {error && (
                    <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--critical)]/40 bg-[var(--critical)]/10 px-3.5 py-3 text-[13px] text-[var(--critical)]">
                      <AlertCircle className="size-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  {!setupDone ? (
                    <div className="flex flex-col gap-4">
                      <div className="flex flex-col items-center gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
                        {setupLoading || !setupQr ? (
                          <div className="size-[196px] flex flex-col items-center justify-center gap-2 text-[var(--text-secondary)]">
                            <Loader2 className="size-6 animate-spin text-[var(--primary)]" />
                            <span className="text-[12px]">Preparing QR code…</span>
                          </div>
                        ) : (
                          <div className="bg-white p-2.5 rounded-[8px]">
                            <img
                              src={setupQr}
                              alt="Scan this QR code with your authenticator app"
                              className="size-[180px] block"
                            />
                          </div>
                        )}

                        {setupSecret && (
                          <div className="w-full flex flex-col gap-1.5">
                            <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)] text-center">
                              Manual setup key
                            </span>
                            <div className="flex items-center gap-2 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] px-3 py-2">
                              <code className="flex-1 font-mono text-[12px] text-[var(--text-primary)] break-all select-all">
                                {setupSecret}
                              </code>
                              <button
                                type="button"
                                onClick={handleCopySecret}
                                className="shrink-0 p-1.5 rounded-[6px] hover:bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--primary)] transition-colors cursor-pointer"
                                title="Copy manual secret"
                              >
                                {copiedSecret ? (
                                  <Check className="size-4 text-[var(--low)]" />
                                ) : (
                                  <Copy className="size-4" />
                                )}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      <form onSubmit={handleCompleteMfaSetup} className="flex flex-col gap-4">
                        <div className="flex flex-col gap-1.5">
                          <label
                            htmlFor="setup-mfa-code"
                            className="text-[12px] font-semibold text-[var(--text-secondary)]"
                          >
                            6-digit authenticator code
                          </label>
                          <input
                            id="setup-mfa-code"
                            type="text"
                            value={mfaCode}
                            onChange={(e) => setMfaCode(e.target.value)}
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            placeholder="123456"
                            required
                            className="w-full h-[44px] px-3.5 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] font-mono text-[16px] tracking-[0.2em] text-center text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 placeholder:tracking-normal focus:outline-none focus:border-[var(--primary)] transition-colors"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={busy || !setupQr}
                          className="w-full h-[44px] rounded-[8px] bg-[var(--button-primary-background)] text-[var(--button-primary-text)] text-[14px] font-bold hover:brightness-110 disabled:opacity-60 transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {busy && <Loader2 className="size-4 animate-spin" />}
                          {busy ? "Verifying…" : "Confirm and continue"}
                        </button>

                        <button
                          type="button"
                          onClick={resetToLogin}
                          className="inline-flex items-center justify-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                        >
                          <ArrowLeft className="size-3.5" />
                          Back to sign in
                        </button>
                      </form>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-4">
                      <div className="grid grid-cols-2 gap-2 rounded-[10px] border border-[var(--border)] bg-[var(--surface-elevated)] p-3.5">
                        {recoveryCodes.map((code) => (
                          <code
                            key={code}
                            className="rounded-[6px] bg-[var(--surface)] border border-[var(--border)] px-2.5 py-1.5 font-mono text-[12px] font-semibold text-center text-[var(--text-primary)] select-all"
                          >
                            {code}
                          </code>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={handleCopyCodes}
                          className="h-[39px] px-3 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] hover:border-[var(--primary)] text-[13px] font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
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
                          className="h-[39px] px-3 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] hover:border-[var(--primary)] text-[13px] font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          <Download className="size-4 text-[var(--text-secondary)]" />
                          Download .txt
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={finishSignIn}
                        className="w-full h-[44px] rounded-[8px] bg-[var(--button-primary-background)] text-[var(--button-primary-text)] text-[14px] font-bold hover:brightness-110 transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        I saved them — continue
                      </button>
                    </div>
                  )}
                </motion.div>
              )}

              {/* Mode: FORGOT PASSWORD */}
              {mode === "forgot" && (
                <motion.div
                  key="mode-forgot"
                  initial={{ opacity: 0, x: prefersReducedMotion ? 0 : 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: prefersReducedMotion ? 0 : -10 }}
                  transition={{
                    duration: prefersReducedMotion ? 0.01 : 0.2,
                    ease: EASE_OUT_EXPO,
                  }}
                  className="flex flex-col gap-6"
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--primary)]">
                      <KeyRound className="size-3.5" />
                      Password Recovery
                    </div>
                    <h1 className="text-[24px] font-bold leading-[32px] text-[var(--text-primary)]">
                      Forgot password
                    </h1>
                    <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
                      Enter your admin email address and we will send a reset link valid for 15
                      minutes.
                    </p>
                  </div>

                  {notice && (
                    <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--primary)]/30 bg-[var(--surface-elevated)] px-3.5 py-3 text-[13px] text-[var(--text-primary)]">
                      <CheckCircle2 className="size-4 shrink-0 text-[var(--primary)] mt-0.5" />
                      <span>{notice}</span>
                    </div>
                  )}

                  {error && (
                    <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--critical)]/40 bg-[var(--critical)]/10 px-3.5 py-3 text-[13px] text-[var(--critical)]">
                      <AlertCircle className="size-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <form onSubmit={handleForgotPassword} className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="forgot-email"
                        className="text-[12px] font-semibold text-[var(--text-secondary)]"
                      >
                        Email address
                      </label>
                      <div className="relative flex items-center">
                        <Mail className="size-4 text-[var(--text-secondary)] absolute left-3 pointer-events-none" />
                        <input
                          id="forgot-email"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          autoComplete="email"
                          placeholder="admin@cyrexon.ai"
                          required
                          autoFocus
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
                      {busy ? "Sending…" : "Send reset link"}
                    </button>

                    <button
                      type="button"
                      onClick={resetToLogin}
                      className="inline-flex items-center justify-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="size-3.5" />
                      Back to sign in
                    </button>
                  </form>
                </motion.div>
              )}

              {/* Mode: RESET PASSWORD */}
              {mode === "reset" && (
                <motion.div
                  key="mode-reset"
                  initial={{ opacity: 0, x: prefersReducedMotion ? 0 : 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: prefersReducedMotion ? 0 : -10 }}
                  transition={{
                    duration: prefersReducedMotion ? 0.01 : 0.2,
                    ease: EASE_OUT_EXPO,
                  }}
                  className="flex flex-col gap-6"
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--primary)]">
                      <KeyRound className="size-3.5" />
                      Password Recovery
                    </div>
                    <h1 className="text-[24px] font-bold leading-[32px] text-[var(--text-primary)]">
                      Set a new password
                    </h1>
                    <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
                      Choose a strong password of at least 8 characters for your Cyroxen account.
                    </p>
                  </div>

                  {notice && !error && (
                    <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--primary)]/30 bg-[var(--surface-elevated)] px-3.5 py-3 text-[13px] text-[var(--text-primary)]">
                      <CheckCircle2 className="size-4 shrink-0 text-[var(--primary)] mt-0.5" />
                      <span>{notice}</span>
                    </div>
                  )}

                  {error && (
                    <div className="flex items-start gap-2.5 rounded-[8px] border border-[var(--critical)]/40 bg-[var(--critical)]/10 px-3.5 py-3 text-[13px] text-[var(--critical)]">
                      <AlertCircle className="size-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <form onSubmit={handleResetPassword} className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="reset-new-password"
                        className="text-[12px] font-semibold text-[var(--text-secondary)]"
                      >
                        New password
                      </label>
                      <div className="relative flex items-center">
                        <Lock className="size-4 text-[var(--text-secondary)] absolute left-3 pointer-events-none" />
                        <input
                          id="reset-new-password"
                          type={showNewPassword ? "text" : "password"}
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
                          onClick={() => setShowNewPassword((prev) => !prev)}
                          aria-label={showNewPassword ? "Hide password" : "Show password"}
                          className="absolute right-3 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {showNewPassword ? (
                            <EyeOff className="size-4" />
                          ) : (
                            <Eye className="size-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="reset-confirm-password"
                        className="text-[12px] font-semibold text-[var(--text-secondary)]"
                      >
                        Confirm new password
                      </label>
                      <div className="relative flex items-center">
                        <Lock className="size-4 text-[var(--text-secondary)] absolute left-3 pointer-events-none" />
                        <input
                          id="reset-confirm-password"
                          type={showNewPassword ? "text" : "password"}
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

                    <button
                      type="button"
                      onClick={resetToLogin}
                      className="inline-flex items-center justify-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="size-3.5" />
                      Back to sign in
                    </button>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>

          {/* Mobile Footer (< lg) */}
          <footer className="lg:hidden mt-6 text-center text-[12px] text-[var(--text-secondary)]">
            Cyroxen Security Operations Platform
          </footer>
        </main>
      </div>
    </MotionConfig>
  );
}

function LoginWithParams() {
  const searchParams = useSearchParams();
  const paramError = searchParams.get("error") ?? "";
  const paramMfaTicket = searchParams.get("mfa_ticket") ?? "";
  const paramMfaSetup = searchParams.get("mfa_setup") === "1";
  const paramResetToken = searchParams.get("reset_token") ?? "";

  return (
    <LoginContent
      key={searchParams.toString()}
      paramError={paramError}
      paramMfaTicket={paramMfaTicket}
      paramMfaSetup={paramMfaSetup}
      paramResetToken={paramResetToken}
    />
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen w-full bg-[var(--background)] flex items-center justify-center text-[var(--text-secondary)]">
          <div className="flex items-center gap-2.5 text-[14px]">
            <Loader2 className="size-5 animate-spin text-[var(--primary)]" />
            <span>Loading authentication console…</span>
          </div>
        </div>
      }
    >
      <LoginWithParams />
    </Suspense>
  );
}
