"use client";

import React from "react";
import { motion, useReducedMotion } from "motion/react";

export interface CyrexonLoaderProps {
  /** Render full-viewport centered overlay/screen. Default: false (inline) */
  fullScreen?: boolean;
  /** Primary status headline */
  label?: string;
  /** Optional secondary telemetry/status line */
  sublabel?: string;
  /** Optional extra className on outer wrapper */
  className?: string;
}

/**
 * Signature Cyroxen SOC radar-pulse loading animation.
 * Uses the real Cyroxen mark centered inside counter-rotating orbital telemetry rings,
 * an animated sonar wave, and a sleek shimmer progress bar.
 */
export function CyrexonLoader({
  fullScreen = false,
  label = "Initializing Cyroxen Console",
  sublabel = "Securing session & telemetry stream",
  className = "",
}: CyrexonLoaderProps) {
  const prefersReducedMotion = useReducedMotion();

  const orbSize = fullScreen ? 104 : 64;
  const hubSize = fullScreen ? 52 : 34;
  const logoSize = fullScreen ? 30 : 20;

  const core = (
    <div className="flex flex-col items-center justify-center gap-5 select-none">
      {/* Animated Radar Orb */}
      <div
        className="relative flex items-center justify-center"
        style={{ width: orbSize, height: orbSize }}
        role="status"
        aria-label={label}
      >
        {/* Expanding sonar pulse ring */}
        {!prefersReducedMotion && (
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full border border-[var(--primary)]/40"
            initial={{ scale: 0.72, opacity: 0.75 }}
            animate={{ scale: 1.38, opacity: 0 }}
            transition={{
              duration: 1.9,
              repeat: Infinity,
              ease: [0.16, 1, 0.3, 1],
            }}
          />
        )}

        {/* Outer counter-rotating dashed telemetry ring */}
        <motion.svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          className="pointer-events-none absolute inset-0 size-full"
          animate={prefersReducedMotion ? undefined : { rotate: -360 }}
          transition={
            prefersReducedMotion
              ? undefined
              : { duration: 14, repeat: Infinity, ease: "linear" }
          }
        >
          <circle
            cx="50"
            cy="50"
            r="46"
            fill="none"
            stroke="var(--border)"
            strokeWidth="1.25"
            strokeDasharray="4 6"
          />
        </motion.svg>

        {/* Primary rotating radar arc sweep */}
        <motion.svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          className="pointer-events-none absolute inset-0 size-full"
          animate={prefersReducedMotion ? undefined : { rotate: 360 }}
          transition={
            prefersReducedMotion
              ? undefined
              : { duration: 1.45, repeat: Infinity, ease: "linear" }
          }
        >
          <defs>
            <linearGradient
              id="cyrexon-loader-sweep"
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
            >
              <stop offset="0%" stopColor="var(--primary)" stopOpacity="1" />
              <stop offset="55%" stopColor="var(--secondary)" stopOpacity="0.65" />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <circle
            cx="50"
            cy="50"
            r="38"
            fill="none"
            stroke="url(#cyrexon-loader-sweep)"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeDasharray="78 165"
          />
        </motion.svg>

        {/* Center Navy Hub with Real Cyroxen Logo */}
        <motion.div
          className="relative flex items-center justify-center rounded-[14px] border border-[var(--primary)]/35 bg-[#0f203a] shadow-[0_10px_28px_rgba(8,13,24,0.45)]"
          style={{ width: hubSize, height: hubSize }}
          animate={
            prefersReducedMotion
              ? undefined
              : { scale: [1, 1.045, 1] }
          }
          transition={
            prefersReducedMotion
              ? undefined
              : { duration: 2.2, repeat: Infinity, ease: "easeInOut" }
          }
        >
          <img
            src="/cyrexon-mark.png"
            alt="Cyroxen"
            width={logoSize}
            height={logoSize}
            className="pointer-events-none object-contain"
          />
        </motion.div>
      </div>

      {/* Labels + Shimmer Bar */}
      <div className="flex flex-col items-center gap-2 text-center">
        <p
          className={
            fullScreen
              ? "text-[14px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
              : "text-[13px] font-medium text-[var(--text-primary)]"
          }
        >
          {label}
        </p>
        {sublabel && (
          <p className="font-mono text-[11px] text-[var(--text-secondary)]">
            {sublabel}
          </p>
        )}

        {/* Animated telemetry progress track */}
        <div
          className="mt-1 h-[3px] w-[160px] overflow-hidden rounded-full bg-[var(--surface-elevated)]"
          aria-hidden="true"
        >
          <motion.div
            className="h-full w-[64px] rounded-full bg-gradient-to-r from-transparent via-[var(--primary)] to-transparent"
            initial={{ x: -64 }}
            animate={prefersReducedMotion ? { x: 48 } : { x: [-64, 168] }}
            transition={
              prefersReducedMotion
                ? undefined
                : { duration: 1.35, repeat: Infinity, ease: "easeInOut" }
            }
          />
        </div>
      </div>
    </div>
  );

  if (fullScreen) {
    return (
      <div
        className={`relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[var(--background)] px-6 ${className}`}
      >
        {/* Subtle ambient radial glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute size-[420px] rounded-full opacity-25 blur-[96px]"
          style={{
            background:
              "radial-gradient(circle, var(--primary) 0%, transparent 70%)",
          }}
        />
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10"
        >
          {core}
        </motion.div>
      </div>
    );
  }

  return (
    <div className={`flex w-full items-center justify-center py-12 ${className}`}>
      {core}
    </div>
  );
}
