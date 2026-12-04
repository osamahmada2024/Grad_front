"use client";

import React, { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { timestampMs, parseAiResult } from "@/lib/api";
import type { Alert, EventsTimeline } from "@/lib/types";

export type TimeRangeOption = "6h" | "24h" | "7d";

interface ThreatActivityPoint {
  label: string;
  fullTime: string;
  totalEvents: number;
  aiAlerts: number;
  criticalOrRule: number;
}

interface ThreatActivityChartProps {
  timeline?: EventsTimeline | null;
  alerts: Alert[];
  range: TimeRangeOption;
  isLoading?: boolean;
}

function formatBinLabel(iso: string, range: TimeRangeOption): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  if (range === "7d") {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
    }).format(date);
  }
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function formatFullTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function isCriticalOrRuleAlert(alert: Alert): boolean {
  if (alert.severity === "critical" || alert.severity === "high") return true;
  const parsed = parseAiResult(alert);
  return (
    parsed?.assessment?.kind === "rule_alert" ||
    (parsed?.rule_matches?.length ?? 0) > 0
  );
}

const RANGE_SUBTITLE: Record<TimeRangeOption, string> = {
  "6h": "Telemetry and detections over the last 6 hours",
  "24h": "Telemetry and detections over the last 24 hours",
  "7d": "Telemetry and detections over the last 7 days",
};

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    dataKey?: string;
  }>;
  label?: string;
}

function ChartTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 shadow-lg">
      <p className="mb-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
        {label}
      </p>
      <div className="flex flex-col gap-1">
        {payload.map((entry) => (
          <div
            key={String(entry.dataKey ?? entry.name)}
            className="flex items-center justify-between gap-4 text-[12px]"
          >
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span
                className="size-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color }}
              />
              {entry.name}
            </span>
            <span className="font-semibold tabular-nums text-[var(--text-primary)]">
              {(entry.value ?? 0).toLocaleString()}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ThreatActivityChart({
  timeline,
  alerts,
  range,
  isLoading = false,
}: ThreatActivityChartProps) {
  const [mountNow] = useState(() => Date.now());

  const data = useMemo<ThreatActivityPoint[]>(() => {
    const timelineEndMs = timeline?.end ? Date.parse(timeline.end) : NaN;
    const latestAlertMs = alerts.reduce((max, a) => {
      const ts = timestampMs(a.timestamp) ?? a.receivedAt;
      return ts > max ? ts : max;
    }, 0);
    const now = Number.isFinite(timelineEndMs)
      ? timelineEndMs
      : latestAlertMs > 0
        ? latestAlertMs
        : mountNow;
    const windowMs =
      range === "6h"
        ? 6 * 3600_000
        : range === "7d"
          ? 7 * 24 * 3600_000
          : 24 * 3600_000;
    const cutoff = now - windowMs;

    // Pre-extract alert timestamps for fast bin matching
    const alertPoints = alerts
      .map((a) => ({
        ms: timestampMs(a.timestamp) ?? a.receivedAt,
        isCritOrRule: isCriticalOrRuleAlert(a),
      }))
      .filter((a) => a.ms >= cutoff);

    // If server timeline bins are available and range is 6h or 24h, use them
    if (timeline?.bins?.length && range !== "7d") {
      const relevantBins =
        range === "6h"
          ? timeline.bins.filter((bin) => {
              const endMs = Date.parse(bin.end);
              return Number.isFinite(endMs) ? endMs >= cutoff : true;
            })
          : timeline.bins;

      const sourceBins = relevantBins.length > 0 ? relevantBins : timeline.bins;

      return sourceBins.map((bin) => {
        const startMs = Date.parse(bin.start);
        const endMs = Date.parse(bin.end);
        let critOrRule = 0;

        if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
          for (const pt of alertPoints) {
            if (pt.ms >= startMs && pt.ms < endMs && pt.isCritOrRule) {
              critOrRule += 1;
            }
          }
        }

        return {
          label: formatBinLabel(bin.start, range),
          fullTime: formatFullTime(bin.start),
          totalEvents: bin.total,
          aiAlerts: bin.alerts,
          criticalOrRule: critOrRule,
        };
      });
    }

    // Fallback or 7d view: build contiguous client-side bins from alerts
    const bucketCount = range === "7d" ? 7 : range === "6h" ? 6 : 12;
    const bucketSize = windowMs / bucketCount;
    const bins: ThreatActivityPoint[] = [];

    for (let i = 0; i < bucketCount; i++) {
      const bStart = cutoff + i * bucketSize;
      const bEnd = bStart + bucketSize;
      const iso = new Date(bStart).toISOString();

      let total = 0;
      let critOrRule = 0;

      for (const pt of alertPoints) {
        if (pt.ms >= bStart && pt.ms < bEnd) {
          total += 1;
          if (pt.isCritOrRule) critOrRule += 1;
        }
      }

      bins.push({
        label: formatBinLabel(iso, range),
        fullTime: formatFullTime(iso),
        totalEvents: total,
        aiAlerts: total,
        criticalOrRule: critOrRule,
      });
    }

    return bins;
  }, [timeline, alerts, range, mountNow]);

  return (
    <section className="flex min-h-[383px] flex-col justify-between rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0px_14px_22px_var(--shadow-color)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[14px] font-bold leading-[20px] text-[var(--text-primary)]">
            Threat activity
          </h2>
          <p className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
            {RANGE_SUBTITLE[range]}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] leading-[16px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: "var(--data-network-traffic)" }}
            />
            Total events
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: "var(--data-failed-logins)" }}
            />
            AI alerts
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: "var(--data-malware-detections)" }}
            />
            Critical / Rule
          </span>
        </div>
      </div>

      <div className="mt-3 h-[280px] w-full">
        {isLoading ? (
          <div className="flex h-full w-full items-center justify-center rounded-[8px] bg-[var(--surface-elevated)]/40">
            <div className="flex flex-col items-center gap-2">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--primary)] border-t-transparent" />
              <span className="text-[12px] text-[var(--text-secondary)]">
                Loading telemetry timeline...
              </span>
            </div>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={data}
              margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
            >
              <defs>
                <linearGradient id="cyrexonTotalGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="5%"
                    stopColor="var(--data-network-traffic)"
                    stopOpacity={0.22}
                  />
                  <stop
                    offset="95%"
                    stopColor="var(--data-network-traffic)"
                    stopOpacity={0}
                  />
                </linearGradient>
                <linearGradient id="cyrexonAiGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="5%"
                    stopColor="var(--data-failed-logins)"
                    stopOpacity={0.2}
                  />
                  <stop
                    offset="95%"
                    stopColor="var(--data-failed-logins)"
                    stopOpacity={0}
                  />
                </linearGradient>
                <linearGradient id="cyrexonCritGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="5%"
                    stopColor="var(--data-malware-detections)"
                    stopOpacity={0.22}
                  />
                  <stop
                    offset="95%"
                    stopColor="var(--data-malware-detections)"
                    stopOpacity={0}
                  />
                </linearGradient>
              </defs>

              <CartesianGrid
                stroke="var(--border)"
                strokeDasharray="3 3"
                vertical={false}
                opacity={0.65}
              />
              <XAxis
                dataKey="label"
                tick={{ fill: "var(--text-secondary)", fontSize: 10 }}
                axisLine={{ stroke: "var(--border)" }}
                tickLine={false}
                minTickGap={16}
              />
              <YAxis
                tick={{ fill: "var(--text-secondary)", fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip
                content={<ChartTooltip />}
                labelFormatter={(_, payload) =>
                  (payload?.[0]?.payload as ThreatActivityPoint | undefined)
                    ?.fullTime ?? ""
                }
              />

              <Area
                type="monotone"
                dataKey="totalEvents"
                name="Total events"
                stroke="var(--data-network-traffic)"
                strokeWidth={2}
                fill="url(#cyrexonTotalGrad)"
                activeDot={{ r: 4, strokeWidth: 0 }}
              />
              <Area
                type="monotone"
                dataKey="aiAlerts"
                name="AI alerts"
                stroke="var(--data-failed-logins)"
                strokeWidth={2}
                fill="url(#cyrexonAiGrad)"
                activeDot={{ r: 4, strokeWidth: 0 }}
              />
              <Area
                type="monotone"
                dataKey="criticalOrRule"
                name="Critical / Rule"
                stroke="var(--data-malware-detections)"
                strokeWidth={2}
                fill="url(#cyrexonCritGrad)"
                activeDot={{ r: 4, strokeWidth: 0 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
