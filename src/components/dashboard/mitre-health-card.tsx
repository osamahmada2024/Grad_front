"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { ArrowRight, ShieldAlert } from "lucide-react";
import {
  eventHost,
  getMitreMappings,
  parseAiResult,
  timestampMs,
} from "@/lib/api";
import type { Alert } from "@/lib/types";

interface MitreHealthRow {
  technique: string;
  tactic: string;
  label: string;
  host: string;
  count: number;
  lastSeenMs: number;
}

interface MitreHealthCardProps {
  alerts: Alert[];
  isLoading?: boolean;
}

function formatRelativeTime(ms: number): string {
  if (!ms) return "—";
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function MitreHealthCard({
  alerts,
  isLoading = false,
}: MitreHealthCardProps) {
  const techniques = useMemo<MitreHealthRow[]>(() => {
    const map = new Map<string, MitreHealthRow>();

    for (const alert of alerts) {
      const parsed = parseAiResult(alert);
      const mappings = getMitreMappings(parsed);
      const alertMs = timestampMs(alert.timestamp) ?? alert.receivedAt;
      const host = eventHost(alert);

      for (const mapping of mappings) {
        if (
          !mapping.technique ||
          mapping.technique === "Unmapped technique" ||
          mapping.technique === "—"
        ) {
          continue;
        }

        const existing = map.get(mapping.technique);
        if (!existing) {
          map.set(mapping.technique, {
            technique: mapping.technique,
            tactic: mapping.tactic,
            label: mapping.ruleTitle || mapping.tactic,
            host,
            count: 1,
            lastSeenMs: alertMs,
          });
        } else {
          existing.count += 1;
          if (alertMs > existing.lastSeenMs) {
            existing.lastSeenMs = alertMs;
            existing.host = host;
          }
        }
      }
    }

    return [...map.values()]
      .sort((a, b) => b.count - a.count || b.lastSeenMs - a.lastSeenMs)
      .slice(0, 4);
  }, [alerts]);

  return (
    <section className="flex min-h-[251px] flex-col rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0px_14px_22px_var(--shadow-color)]">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[14px] font-bold leading-[20px] text-[var(--text-primary)]">
            MITRE technique health
          </h2>
          <p className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
            Mapped host, last check, and supporting evidence
          </p>
        </div>

        <Link
          href="/mitre"
          className="inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-[12px] font-semibold text-[var(--primary)] transition-colors hover:bg-[var(--surface-elevated)]"
        >
          <span>MITRE ATT&amp;CK</span>
          <ArrowRight className="size-3.5" />
        </Link>
      </div>

      {/* Rows */}
      <div className="mt-3 flex flex-1 flex-col gap-[9px]">
        {isLoading ? (
          <div className="flex flex-1 items-center justify-center py-8">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--primary)] border-t-transparent" />
          </div>
        ) : techniques.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-[9px] border border-dashed border-[var(--border)] bg-[var(--surface-elevated)]/40 p-6 text-center">
            <ShieldAlert className="size-5 text-[var(--text-secondary)]" />
            <p className="text-[12px] font-medium text-[var(--text-primary)]">
              No MITRE ATT&amp;CK techniques matched yet
            </p>
            <p className="text-[12px] text-[var(--text-secondary)]">
              Sigma rule detections with ATT&amp;CK tags will populate here
              automatically.
            </p>
          </div>
        ) : (
          techniques.map((item) => (
            <Link
              key={item.technique}
              href={`/alerts?mitre=${encodeURIComponent(item.technique)}`}
              className="grid min-h-[50px] grid-cols-[96px_1fr_72px_72px] items-center gap-[9px] rounded-[9px] border border-[var(--border)] bg-[var(--surface-elevated)] px-[10px] py-2 transition-colors hover:border-[var(--primary)]"
            >
              <span className="truncate font-mono text-[12px] font-bold leading-[18px] text-[var(--primary)]">
                {item.technique}
              </span>

              <div className="min-w-0">
                <p className="truncate text-[12px] font-normal leading-[18px] text-[var(--text-primary)]">
                  {item.label}
                </p>
                <p className="truncate text-[12px] leading-[18px] text-[var(--text-secondary)]">
                  Host: {item.host} · {item.tactic}
                </p>
              </div>

              <span className="text-right text-[12px] leading-[18px] tabular-nums text-[var(--text-primary)]">
                {formatRelativeTime(item.lastSeenMs)}
              </span>

              <span className="text-right text-[12px] font-bold leading-[18px] tabular-nums text-[var(--text-primary)]">
                {item.count} {item.count === 1 ? "log" : "logs"}
              </span>
            </Link>
          ))
        )}
      </div>
    </section>
  );
}
