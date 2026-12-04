"use client";

import React, { useMemo } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { Alert } from "@/lib/types";

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

interface SeverityBucket {
  key: "critical" | "high" | "medium" | "low" | "info";
  label: string;
  count: number;
  pct: number;
  color: string;
  queryValue: string;
}

interface SeverityDistributionCardProps {
  alerts: Alert[];
  openAlertsCount?: number;
  isLoading?: boolean;
}

export function SeverityDistributionCard({
  alerts,
  openAlertsCount,
  isLoading = false,
}: SeverityDistributionCardProps) {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();

  const { buckets, totalOpen, critHighCount, critHighPct } = useMemo(() => {
    const openOnly = alerts.filter(
      (a) => a.status === "open" || a.status === "investigating"
    );
    const source = openOnly.length > 0 ? openOnly : alerts;

    const counts = {
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
      info: 0,
    };

    for (const alert of source) {
      if (alert.severity === "critical") counts.critical += 1;
      else if (alert.severity === "high") counts.high += 1;
      else if (alert.severity === "medium") counts.medium += 1;
      else if (alert.severity === "low") counts.low += 1;
      else counts.info += 1;
    }

    const sum =
      counts.critical + counts.high + counts.medium + counts.low + counts.info;
    const denom = sum > 0 ? sum : 1;

    const items: SeverityBucket[] = [
      {
        key: "critical",
        label: "Critical",
        count: counts.critical,
        pct: Math.round((counts.critical / denom) * 100),
        color: "var(--critical)",
        queryValue: "critical",
      },
      {
        key: "high",
        label: "High",
        count: counts.high,
        pct: Math.round((counts.high / denom) * 100),
        color: "var(--high)",
        queryValue: "high",
      },
      {
        key: "medium",
        label: "Medium",
        count: counts.medium,
        pct: Math.round((counts.medium / denom) * 100),
        color: "var(--medium)",
        queryValue: "medium",
      },
      {
        key: "low",
        label: "Low",
        count: counts.low,
        pct: Math.round((counts.low / denom) * 100),
        color: "var(--low)",
        queryValue: "low",
      },
      {
        key: "info",
        label: "Info / AI",
        count: counts.info,
        pct: Math.round((counts.info / denom) * 100),
        color: "var(--info)",
        queryValue: "info",
      },
    ];

    const critHigh = counts.critical + counts.high;
    const chPct = sum > 0 ? Math.round((critHigh / sum) * 100) : 0;

    return {
      buckets: items,
      totalOpen: openAlertsCount ?? openOnly.length,
      critHighCount: critHigh,
      critHighPct: chPct,
    };
  }, [alerts, openAlertsCount]);

  const pieData = useMemo(() => {
    const nonZero = buckets.filter((b) => b.count > 0);
    if (nonZero.length === 0) {
      return [
        {
          key: "empty",
          label: "No open alerts",
          count: 1,
          color: "var(--surface-elevated)",
        },
      ];
    }
    return nonZero;
  }, [buckets]);

  return (
    <section className="flex min-h-[383px] flex-col justify-between gap-[14px] rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-5">
      {/* Header */}
      <div className="flex flex-col gap-[2px]">
        <h2 className="text-[16px] font-semibold leading-[24px] text-[var(--text-primary)]">
          Severity distribution
        </h2>
        <p className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
          Current alert queue · {totalOpen.toLocaleString()} open
        </p>
      </div>

      {/* Body: 176x176 Donut + 5 SeverityLegendRows */}
      {isLoading ? (
        <div className="flex min-h-[224px] items-center justify-center">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--primary)] border-t-transparent" />
        </div>
      ) : (
        <div className="flex flex-col items-center gap-5 sm:flex-row">
          {/* Donut Chart */}
          <div className="relative size-[176px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="count"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={58}
                  outerRadius={84}
                  paddingAngle={pieData.length > 1 ? 2 : 0}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {pieData.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Pie>
                {pieData[0]?.key !== "empty" && (
                  <Tooltip
                    formatter={(value, name) => [
                      `${Number(value ?? 0).toLocaleString()} alerts`,
                      String(name ?? ""),
                    ]}
                    contentStyle={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--border)",
                      borderRadius: "8px",
                      fontSize: "12px",
                      color: "var(--text-primary)",
                    }}
                    itemStyle={{ color: "var(--text-primary)" }}
                  />
                )}
              </PieChart>
            </ResponsiveContainer>

            {/* Centered Total Overlay */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[32px] font-bold leading-[38px] tabular-nums text-[var(--text-primary)]">
                {totalOpen.toLocaleString()}
              </span>
              <span className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
                Open alerts
              </span>
            </div>
          </div>

          {/* 5 SeverityLegendRows */}
          <div className="flex w-full flex-1 flex-col gap-1">
            {buckets.map((row, idx) => {
              const targetWidth = row.count > 0 ? Math.max(row.pct, 3) : 0;
              return (
                <button
                  key={row.key}
                  type="button"
                  onClick={() =>
                    router.push(
                      row.key === "info"
                        ? "/alerts"
                        : `/alerts?severity=${row.queryValue}`
                    )
                  }
                  className="flex h-[40px] w-full flex-col justify-center gap-[6px] rounded-[6px] px-1.5 text-left transition-colors hover:bg-[var(--surface-elevated)]/60"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: row.color }}
                    />
                    <span className="flex-1 truncate text-[12px] leading-[18px] text-[var(--text-primary)]">
                      {row.label}
                    </span>
                    <span className="text-[12px] font-semibold leading-[18px] tabular-nums text-[var(--text-primary)]">
                      {row.count.toLocaleString()}
                    </span>
                    <span className="w-[44px] text-right text-[12px] leading-[18px] tabular-nums text-[var(--text-secondary)]">
                      {row.pct}%
                    </span>
                  </div>
                  <div className="h-[4px] w-full overflow-hidden rounded-[2px] bg-[var(--surface-elevated)]">
                    <motion.div
                      className="h-full rounded-[2px]"
                      initial={{
                        width: prefersReducedMotion ? `${targetWidth}%` : "0%",
                      }}
                      animate={{ width: `${targetWidth}%` }}
                      transition={{
                        duration: prefersReducedMotion ? 0.01 : 0.45,
                        delay: prefersReducedMotion ? 0 : idx * 0.05,
                        ease: EASE_OUT_EXPO,
                      }}
                      style={{ backgroundColor: row.color }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer Priority Strip */}
      <div className="flex min-h-[31px] items-center gap-2 rounded-[6px] bg-[var(--surface-elevated)] px-[10px] py-1.5">
        <span
          className="size-[6px] shrink-0 rounded-full"
          style={{ backgroundColor: "var(--high)" }}
        />
        <p className="text-[12px] leading-[18px] text-[var(--text-primary)]">
          <span className="font-semibold tabular-nums">
            {critHighCount.toLocaleString()}
          </span>{" "}
          critical or high ·{" "}
          <span className="font-semibold tabular-nums">{critHighPct}%</span> of
          queue
        </p>
      </div>
    </section>
  );
}
