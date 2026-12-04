"use client";

import React from "react";
import { MotionConfig, motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

export function KpiCard({
  label,
  value,
  delta,
  deltaTone = "neutral",
  icon,
  className,
}: {
  label: string;
  value: string | number;
  delta?: string;
  deltaTone?: "up" | "down" | "neutral";
  icon?: React.ReactNode;
  className?: string;
}) {
  const prefersReducedMotion = useReducedMotion();

  const deltaClass =
    deltaTone === "up"
      ? "text-[var(--low)]"
      : deltaTone === "down"
        ? "text-[var(--critical)]"
        : "text-[var(--text-secondary)]";

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        whileHover={prefersReducedMotion ? undefined : { y: -2 }}
        transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
        className={cn(
          "flex min-h-[132px] flex-col justify-between gap-[10px] rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-4 pt-[17px] pb-[15px]",
          className
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-semibold leading-[18px] text-[var(--text-secondary)]">
            {label}
          </span>
          {icon ? (
            <span className="text-[var(--text-secondary)] shrink-0">{icon}</span>
          ) : null}
        </div>

        <div className="text-[32px] font-bold leading-[46px] tracking-tight text-[var(--text-primary)] tabular-nums">
          {value}
        </div>

        {delta ? (
          <p className={cn("text-[12px] font-normal leading-[18px]", deltaClass)}>
            {delta}
          </p>
        ) : (
          <div className="h-[18px]" aria-hidden="true" />
        )}
      </motion.div>
    </MotionConfig>
  );
}
