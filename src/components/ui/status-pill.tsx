import React from "react";
import { cn } from "@/lib/utils";
import type { AnalystStatus } from "@/lib/types";

const STATUS_STYLES: Record<
  string,
  { textClass: string; dotClass: string; label: string }
> = {
  open: {
    textClass: "text-[var(--high)]",
    dotClass: "bg-[var(--high)]",
    label: "Open",
  },
  investigating: {
    textClass: "text-[var(--status-investigating)]",
    dotClass: "bg-[var(--status-investigating)]",
    label: "Investigating",
  },
  resolved: {
    textClass: "text-[var(--status-resolved)]",
    dotClass: "bg-[var(--status-resolved)]",
    label: "Resolved",
  },
  false_positive: {
    textClass: "text-[var(--unknown)]",
    dotClass: "bg-[var(--unknown)]",
    label: "False Positive",
  },
  active: {
    textClass: "text-[var(--status-active)]",
    dotClass: "bg-[var(--status-active)]",
    label: "Active",
  },
  pending: {
    textClass: "text-[var(--medium)]",
    dotClass: "bg-[var(--medium)]",
    label: "Pending",
  },
};

function formatFallbackStatus(raw: string): string {
  return raw
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function StatusPill({
  status,
  requiresTriage = true,
  className,
}: {
  status: AnalystStatus | string;
  requiresTriage?: boolean;
  className?: string;
}) {
  if (!requiresTriage) {
    return (
      <span
        className={cn(
          "inline-flex h-[22px] items-center gap-1.5 rounded-[9px] border border-[var(--border)] bg-[var(--surface)] px-[10px] text-[10px] font-bold leading-[14px] text-[var(--unknown)] whitespace-nowrap",
          className
        )}
      >
        <span className="size-1.5 rounded-full bg-[var(--unknown)]" />
        No Triage
      </span>
    );
  }

  const normalized = status?.toLowerCase?.() ?? "open";
  const config = STATUS_STYLES[normalized] ?? {
    textClass: "text-[var(--text-secondary)]",
    dotClass: "bg-[var(--text-secondary)]",
    label: formatFallbackStatus(status || "Unknown"),
  };

  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center gap-1.5 rounded-[9px] border border-[var(--border)] bg-[var(--surface)] px-[10px] text-[10px] font-bold leading-[14px] whitespace-nowrap",
        config.textClass,
        className
      )}
    >
      <span className={cn("size-1.5 rounded-full shrink-0", config.dotClass)} />
      {config.label}
    </span>
  );
}
