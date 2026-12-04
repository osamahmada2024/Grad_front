"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ChevronDown } from "lucide-react";
import {
  eventHost,
  fetchAlerts,
  fetchEventsTimeline,
  fetchResources,
  fetchSummary,
  parseAiResult,
  timestampMs,
  toAlert,
} from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import type { Alert } from "@/lib/types";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { KpiCard } from "@/components/ui/kpi-card";
import { SeverityBadge } from "@/components/ui/severity-badge";
import {
  ThreatActivityChart,
  type TimeRangeOption,
} from "@/components/dashboard/threat-activity-chart";
import { SeverityDistributionCard } from "@/components/dashboard/severity-distribution-card";
import { MitreHealthCard } from "@/components/dashboard/mitre-health-card";
import { AlertDrawer } from "@/components/alerts/alert-drawer";
import {
  FadeIn,
  StaggerItem,
  StaggerList,
} from "@/components/ui/motion-primitives";

function formatShortTime(ts?: number | null): string {
  const ms = timestampMs(ts);
  if (ms === null) return "—";
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

function getDetectorLabel(alert: Alert): string {
  const parsed = parseAiResult(alert);
  if (
    parsed?.assessment?.kind === "rule_alert" ||
    (parsed?.rule_matches?.length ?? 0) > 0
  ) {
    return "Sigma Rule";
  }
  if (parsed?.assessment?.kind === "model_alert" || parsed?.is_alert) {
    return "AI Agent";
  }
  return "Tracee";
}

const SEVERITY_PRIORITY: Record<string, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export default function SecurityOverviewPage() {
  const [range, setRange] = useState<TimeRangeOption>("24h");
  const [globalSearch, setGlobalSearch] = useState("");
  const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);

  const binMinutes = range === "6h" ? 30 : 120;

  const summaryQuery = useQuery({
    queryKey: queryKeys.logs.summary,
    queryFn: fetchSummary,
    refetchInterval: 30_000,
  });

  const alertsQuery = useQuery({
    queryKey: queryKeys.logs.alerts(2000),
    queryFn: () => fetchAlerts(2000),
    refetchInterval: 30_000,
  });

  const timelineQuery = useQuery({
    queryKey: queryKeys.events.timeline({ binMinutes }),
    queryFn: () => fetchEventsTimeline({ binMinutes }),
    refetchInterval: 60_000,
  });

  const resourcesQuery = useQuery({
    queryKey: queryKeys.mobile.resources,
    queryFn: fetchResources,
    refetchInterval: 30_000,
  });

  const alerts = useMemo<Alert[]>(() => {
    const raw = alertsQuery.data ?? [];
    return raw.map(toAlert);
  }, [alertsQuery.data]);

  const filteredAlerts = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return alerts;
    return alerts.filter((a) => {
      return (
        a.title.toLowerCase().includes(q) ||
        eventHost(a).toLowerCase().includes(q) ||
        a.technique.toLowerCase().includes(q) ||
        a.tactic.toLowerCase().includes(q) ||
        `alt-${a.id ?? ""}`.includes(q) ||
        (a.comm ?? "").toLowerCase().includes(q)
      );
    });
  }, [alerts, globalSearch]);

  const kpis = useMemo(() => {
    let criticalTotal = 0;
    let criticalOpen = 0;
    let openCount = 0;
    let investigatingCount = 0;
    const hosts = new Set<string>();

    for (const a of alerts) {
      const host = eventHost(a);
      if (host !== "Unknown host") hosts.add(host);
      if (a.severity === "critical") {
        criticalTotal += 1;
        if (a.status === "open" || a.status === "investigating") {
          criticalOpen += 1;
        }
      }
      if (a.status === "open") openCount += 1;
      if (a.status === "investigating") investigatingCount += 1;
    }

    const summary = summaryQuery.data;
    const resources = resourcesQuery.data;

    return {
      criticalCount: criticalTotal,
      criticalDelta: `${criticalOpen} open requiring immediate triage`,
      openIncidents: summary?.openAlerts ?? openCount + investigatingCount,
      openDelta: `${investigatingCount} currently investigating`,
      eventsToday: (summary?.today ?? 0).toLocaleString(),
      eventsDelta: `${(summary?.total ?? 0).toLocaleString()} total telemetry events`,
      monitoredHosts: resources?.monitoredResources ?? Math.max(hosts.size, 1),
      hostsDelta: resources
        ? `${resources.operationalServices} operational services`
        : `${hosts.size} active reporting hosts`,
    };
  }, [alerts, summaryQuery.data, resourcesQuery.data]);

  const recentAlerts = useMemo(() => {
    return [...filteredAlerts]
      .sort((a, b) => {
        const pDiff =
          (SEVERITY_PRIORITY[b.severity ?? ""] ?? 0) -
          (SEVERITY_PRIORITY[a.severity ?? ""] ?? 0);
        if (pDiff !== 0) return pDiff;
        return (
          (timestampMs(b.timestamp) ?? b.receivedAt) -
          (timestampMs(a.timestamp) ?? a.receivedAt)
        );
      })
      .slice(0, 5);
  }, [filteredAlerts]);

  return (
    <AppShell
      globalSearch={globalSearch}
      onGlobalSearchChange={setGlobalSearch}
    >
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-[14px]">
        {/* Page Header + Time Range Selector */}
        <PageHeader
          title="Security overview"
          subtitle="Monitor threat activity, detection quality, and response workload."
          actions={
            <div className="relative">
              <select
                aria-label="Time range"
                value={range}
                onChange={(e) => setRange(e.target.value as TimeRangeOption)}
                className="h-[42px] appearance-none rounded-[9px] border border-[var(--border)] bg-[var(--surface)] pl-3.5 pr-9 text-[14px] font-medium text-[var(--text-primary)] outline-none transition-colors hover:border-[var(--primary)] focus:border-[var(--primary)]"
              >
                <option value="24h">Last 24 hours</option>
                <option value="6h">Last 6 hours</option>
                <option value="7d">Last 7 days</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[var(--text-secondary)]" />
            </div>
          }
        />

        {/* Row 1: 4 KPI Summary Cards */}
        <StaggerList className="grid grid-cols-1 gap-[14px] pt-1 sm:grid-cols-2 xl:grid-cols-4">
          <StaggerItem>
            <Link href="/alerts?severity=critical" className="block">
              <KpiCard
                label="Critical alerts"
                value={kpis.criticalCount.toLocaleString()}
                delta={kpis.criticalDelta}
                className="transition-colors hover:border-[var(--primary)]"
              />
            </Link>
          </StaggerItem>

          <StaggerItem>
            <Link href="/alerts?status=open" className="block">
              <KpiCard
                label="Open incidents"
                value={kpis.openIncidents.toLocaleString()}
                delta={kpis.openDelta}
                className="transition-colors hover:border-[var(--primary)]"
              />
            </Link>
          </StaggerItem>

          <StaggerItem>
            <Link href="/alerts" className="block">
              <KpiCard
                label="Events today"
                value={kpis.eventsToday}
                delta={kpis.eventsDelta}
                className="transition-colors hover:border-[var(--primary)]"
              />
            </Link>
          </StaggerItem>

          <StaggerItem>
            <Link href="/topology" className="block">
              <KpiCard
                label="Monitored hosts"
                value={kpis.monitoredHosts}
                delta={kpis.hostsDelta}
                className="transition-colors hover:border-[var(--primary)]"
              />
            </Link>
          </StaggerItem>
        </StaggerList>

        {/* Row 2: Threat Activity Chart (8 cols) + Severity Distribution Card (4 cols) */}
        <div className="grid grid-cols-1 gap-[14px] lg:grid-cols-12">
          <FadeIn delay={0.08} className="lg:col-span-7 xl:col-span-8">
            <ThreatActivityChart
              timeline={timelineQuery.data}
              alerts={filteredAlerts}
              range={range}
              isLoading={timelineQuery.isLoading && !timelineQuery.data}
            />
          </FadeIn>

          <FadeIn delay={0.14} className="lg:col-span-5 xl:col-span-4">
            <SeverityDistributionCard
              alerts={filteredAlerts}
              openAlertsCount={
                globalSearch.trim() ? undefined : summaryQuery.data?.openAlerts
              }
              isLoading={alertsQuery.isLoading && !alertsQuery.data}
            />
          </FadeIn>
        </div>

        {/* Row 3: Recent Alerts (5-col transparent rows) + MITRE Technique Health */}
        <div className="grid grid-cols-1 gap-[14px] lg:grid-cols-12">
          {/* Recent Alerts Card */}
          <FadeIn delay={0.18} className="lg:col-span-7">
            <section className="flex h-full min-h-[251px] flex-col rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0px_14px_22px_var(--shadow-color)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[14px] font-bold leading-[20px] text-[var(--text-primary)]">
                  Recent alerts
                </h2>
                <p className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
                  Highest priority detections requiring review
                </p>
              </div>

              <Link
                href="/alerts"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-[9px] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[12px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]"
              >
                <span>View all alerts</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>

            <div className="mt-3 flex-1 overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left">
                <thead>
                  <tr className="h-[32.5px] border-b border-[var(--border)] text-[10px] font-extrabold leading-[14px] text-[var(--text-secondary)]">
                    <th className="px-2.5 font-extrabold">Severity</th>
                    <th className="px-2.5 font-extrabold">Alert</th>
                    <th className="px-2.5 font-extrabold">Detector</th>
                    <th className="px-2.5 font-extrabold">Host</th>
                    <th className="px-2.5 text-right font-extrabold">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {alertsQuery.isLoading ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-10 text-center text-[12px] text-[var(--text-secondary)]"
                      >
                        Loading recent alerts...
                      </td>
                    </tr>
                  ) : recentAlerts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-10 text-center text-[12px] text-[var(--text-secondary)]"
                      >
                        No alerts match the current filter.
                      </td>
                    </tr>
                  ) : (
                    recentAlerts.map((alert) => (
                      <tr
                        key={alert.id ?? alert.alertId}
                        onClick={() => setSelectedAlert(alert)}
                        className="h-[43px] cursor-pointer border-b border-[var(--border)] bg-transparent transition-colors last:border-b-0 hover:bg-[var(--surface-elevated)]/60"
                      >
                        <td className="px-2.5">
                          <SeverityBadge
                            severity={alert.severity ?? "model_alert"}
                            label={alert.severity ?? "AI Alert"}
                          />
                        </td>
                        <td className="max-w-[240px] truncate px-2.5 text-[12px] text-[var(--text-primary)]">
                          {alert.title}
                        </td>
                        <td className="whitespace-nowrap px-2.5 text-[12px] font-bold text-[var(--text-primary)]">
                          {getDetectorLabel(alert)}
                        </td>
                        <td className="whitespace-nowrap px-2.5 text-[12px] text-[var(--text-primary)]">
                          {eventHost(alert)}
                        </td>
                        <td className="whitespace-nowrap px-2.5 text-right text-[12px] tabular-nums text-[var(--text-primary)]">
                          {formatShortTime(alert.timestamp)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
          </FadeIn>

          {/* MITRE Technique Health Card */}
          <FadeIn delay={0.22} className="lg:col-span-5">
            <MitreHealthCard
              alerts={filteredAlerts}
              isLoading={alertsQuery.isLoading && !alertsQuery.data}
            />
          </FadeIn>
        </div>
      </div>

      <AlertDrawer
        alert={selectedAlert}
        onClose={() => setSelectedAlert(null)}
      />
    </AppShell>
  );
}
