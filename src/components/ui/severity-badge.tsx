import React from "react";
import { cn } from "@/lib/utils";
import type { Severity } from "@/lib/types";

export type SeverityBadgeLevel =
  | Severity
  | "info"
  | "model_alert"
  | "neutral"
  | null
  | undefined;

const SEVERITY_STYLES: Record<
  Exclude<SeverityBadgeLevel, null | undefined>,
  { textClass: string; defaultLabel: string }
> = {
  critical: {
    textClass: "text-[var(--critical)]",
    defaultLabel: "Critical",
  },
  high: {
    textClass: "text-[var(--high)]",
    defaultLabel: "High",
  },
  medium: {
    textClass: "text-[var(--medium)]",
    defaultLabel: "Medium",
  },
  low: {
    textClass: "text-[var(--low)]",
    defaultLabel: "Low",
  },
  info: {
    textClass: "text-[var(--info)]",
    defaultLabel: "Info",
  },
  model_alert: {
    textClass: "text-[var(--secondary)]",
    defaultLabel: "AI Alert",
  },
  neutral: {
    textClass: "text-[var(--unknown)]",
    defaultLabel: "Unknown",
  },
};

export function SeverityBadge({
  severity,
  label,
  className,
}: {
  severity?: Severity | "info" | "model_alert" | "neutral" | null;
  label?: string;
  className?: string;
}) {
  const key = severity && severity in SEVERITY_STYLES ? severity : "neutral";
  const config = SEVERITY_STYLES[key];

  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center justify-center rounded-[9px] bg-[var(--surface)] px-[10px] text-[10px] font-bold leading-[14px] whitespace-nowrap",
        config.textClass,
        className
      )}
    >
      {label ?? config.defaultLabel}
    </span>
  );
}
