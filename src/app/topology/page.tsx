"use client";

import React, { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Cpu, HardDrive, Network, RotateCcw, Server } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import {
  TopologyGraph,
  type AssetDeviceKind,
  type AssetSecurityStatus,
  type TopologyAsset,
} from "@/components/topology/topology-graph";
import { AssetInspector } from "@/components/topology/asset-inspector";
import {
  eventHost,
  fetchAlerts,
  fetchLogs,
  fetchResources,
  SEVERITY_ORDER,
  timestampMs,
  toAlert,
} from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import type { Alert, Severity } from "@/lib/types";

type HealthFilter = "all" | "compromised" | "healthy";

function severityRank(sev: Severity | null): number {
  if (!sev) return 99;
  const idx = SEVERITY_ORDER.indexOf(sev);
  return idx === -1 ? 99 : idx;
}

function deterministicIp(hostName: string, zone: "priority" | "endpoint"): string {
  let hash = 0;
  for (let i = 0; i < hostName.length; i++) {
    hash = (hash * 31 + hostName.charCodeAt(i)) % 240;
  }
  const octet = 10 + (Math.abs(hash) % 235);
  return zone === "priority" ? `10.20.10.${octet}` : `10.20.40.${octet}`;
}

function inferDeviceKind(hostName: string, isPriority: boolean): AssetDeviceKind {
  const lower = hostName.toLowerCase();
  if (lower.includes("auth") || lower.includes("iam") || lower.includes("idp")) {
    return "identity";
  }
  if (lower.includes("mob") || lower.includes("phone") || lower.includes("ios") || lower.includes("android")) {
    return "mobile";
  }
  if (lower.includes("lt") || lower.includes("laptop") || lower.includes("mac")) {
    return "laptop";
  }
  if (lower.includes("ws") || lower.includes("desktop") || lower.includes("workstation")) {
    return "workstation";
  }
  if (isPriority || lower.includes("srv") || lower.includes("db") || lower.includes("api") || lower.includes("linux") || lower.includes("ubuntu") || lower.includes("prod")) {
    return "server";
  }
  return "workstation";
}

function inferRole(hostName: string, kind: AssetDeviceKind): string {
  const lower = hostName.toLowerCase();
  if (lower.includes("fin")) return "Finance server";
  if (lower.includes("auth") || kind === "identity") return "Identity & Auth";
  if (lower.includes("db") || lower.includes("sql")) return "Database server";
  if (kind === "server") return "Monitored Linux server";
  if (kind === "mobile") return "Mobile endpoint";
  if (kind === "laptop") return "Managed laptop";
  return "User workstation";
}

function deriveStatus(
  alerts: Alert[],
  highestSeverity: Severity | null
): AssetSecurityStatus {
  const openAlerts = alerts.filter((a) => a.status === "open");
  const investigatingAlerts = alerts.filter((a) => a.status === "investigating");

  if (openAlerts.length > 0) {
    if (highestSeverity === "critical") return "critical";
    if (highestSeverity === "high") return "high";
    if (highestSeverity === "medium") return "medium";
    return "high";
  }
  if (investigatingAlerts.length > 0) {
    return "investigating";
  }
  return "healthy";
}

export default function TopologyPage() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<HealthFilter>("all");
  const [selectedId, setSelectedId] = useState<string>("");
  const [suspendedHosts, setSuspendedHosts] = useState<Record<string, number>>(
    {}
  );
  const graphResetRef = useRef<(() => void) | null>(null);

  const logsQuery = useQuery({
    queryKey: queryKeys.logs.list({ limit: 1000, hours: 24 }),
    queryFn: () => fetchLogs({ limit: 1000, hours: 24 }),
  });

  const alertsQuery = useQuery({
    queryKey: queryKeys.logs.alerts(2000),
    queryFn: () => fetchAlerts(2000),
  });

  const resourcesQuery = useQuery({
    queryKey: queryKeys.mobile.resources,
    queryFn: fetchResources,
    refetchInterval: 30_000,
  });

  const { priorityAssets, gatewayAsset, endpointAssets, allAssets } =
    useMemo(() => {
      const logs = logsQuery.data ?? [];
      const alerts = (alertsQuery.data ?? []).map(toAlert);

      const hostMap = new Map<
        string,
        {
          hostName: string;
          logCount: number;
          alerts: Alert[];
          highestSeverity: Severity | null;
          lastEventMs: number | null;
        }
      >();

      const touchHost = (hostName: string, ts: number | null) => {
        let entry = hostMap.get(hostName);
        if (!entry) {
          entry = {
            hostName,
            logCount: 0,
            alerts: [],
            highestSeverity: null,
            lastEventMs: null,
          };
          hostMap.set(hostName, entry);
        }
        if (ts !== null && (entry.lastEventMs === null || ts > entry.lastEventMs)) {
          entry.lastEventMs = ts;
        }
        return entry;
      };

      for (const log of logs) {
        const host = eventHost(log);
        const entry = touchHost(host, timestampMs(log.timestamp));
        entry.logCount += 1;
      }

      for (const alert of alerts) {
        const host = eventHost(alert);
        const entry = touchHost(host, timestampMs(alert.timestamp));
        entry.alerts.push(alert);
        if (
          alert.severity &&
          severityRank(alert.severity) < severityRank(entry.highestSeverity)
        ) {
          entry.highestSeverity = alert.severity;
        }
      }

      const rawHosts: TopologyAsset[] = [...hostMap.values()]
        .sort(
          (a, b) =>
            severityRank(a.highestSeverity) - severityRank(b.highestSeverity) ||
            b.alerts.length - a.alerts.length ||
            b.logCount - a.logCount
        )
        .map((entry) => {
          const status = deriveStatus(entry.alerts, entry.highestSeverity);
          const isPriority =
            status === "critical" ||
            status === "high" ||
            status === "investigating" ||
            entry.alerts.length > 0;
          const zone = isPriority ? "priority" : "endpoint";
          const deviceKind = inferDeviceKind(entry.hostName, isPriority);

          return {
            id: `host:${entry.hostName}`,
            hostName: entry.hostName,
            role: inferRole(entry.hostName, deviceKind),
            zone,
            deviceKind,
            ipAddress: deterministicIp(entry.hostName, zone),
            status,
            highestSeverity: entry.highestSeverity,
            logCount: Math.max(entry.logCount, entry.alerts.length),
            alertCount: entry.alerts.length,
            openAlertCount: entry.alerts.filter((a) => a.status === "open").length,
            lastEventMs: entry.lastEventMs,
            alerts: entry.alerts.sort(
              (a, b) =>
                (timestampMs(b.timestamp) ?? 0) - (timestampMs(a.timestamp) ?? 0)
            ),
          };
        });

      const priority: TopologyAsset[] = [];
      const endpoints: TopologyAsset[] = [];

      for (const asset of rawHosts) {
        if (asset.zone === "priority") {
          priority.push(asset);
        } else {
          endpoints.push(asset);
        }
      }

      // Balance columns if all live hosts are in one column, or provide baseline nodes when backend has few hosts
      if (priority.length === 0) {
        priority.push({
          id: "baseline:siem-sensor",
          hostName: "TRACEE-SENSOR-01",
          role: "eBPF Telemetry Collector",
          zone: "priority",
          deviceKind: "server",
          ipAddress: "10.20.10.12",
          status: "healthy",
          highestSeverity: null,
          logCount: logs.length,
          alertCount: 0,
          openAlertCount: 0,
          lastEventMs: logs[0] ? timestampMs(logs[0].timestamp) : null,
          alerts: [],
          isBaseline: true,
        });
      }

      if (endpoints.length === 0) {
        endpoints.push({
          id: "baseline:soc-console",
          hostName: "SOC-ANALYST-WS",
          role: "Analyst Workstation",
          zone: "endpoint",
          deviceKind: "workstation",
          ipAddress: "10.20.40.18",
          status: "healthy",
          highestSeverity: null,
          logCount: 0,
          alertCount: 0,
          openAlertCount: 0,
          lastEventMs: null,
          alerts: [],
          isBaseline: true,
        });
      }

      const totalLogs = logs.length;
      const totalAlerts = alerts.length;
      const latestMs =
        rawHosts.reduce<number | null>(
          (max, h) =>
            h.lastEventMs !== null && (max === null || h.lastEventMs > max)
              ? h.lastEventMs
              : max,
          null
        ) ?? null;

      const gateway: TopologyAsset = {
        id: "core:gateway",
        hostName: "CORE-GW-01",
        role: "Cyroxen SIEM Gateway",
        zone: "gateway",
        deviceKind: "gateway",
        ipAddress: "10.20.0.1",
        status: "healthy",
        highestSeverity: null,
        logCount: totalLogs,
        alertCount: totalAlerts,
        openAlertCount: alerts.filter((a) => a.status === "open").length,
        lastEventMs: latestMs,
        alerts: alerts.slice(0, 10),
        isGateway: true,
      };

      return {
        priorityAssets: priority.slice(0, 6),
        gatewayAsset: gateway,
        endpointAssets: endpoints.slice(0, 6),
        allAssets: [...priority.slice(0, 6), gateway, ...endpoints.slice(0, 6)],
      };
    }, [logsQuery.data, alertsQuery.data]);

  const matchesFilterAndSearch = (asset: TopologyAsset): boolean => {
    const q = search.trim().toLowerCase();
    if (q) {
      const hit =
        asset.hostName.toLowerCase().includes(q) ||
        asset.role.toLowerCase().includes(q) ||
        asset.ipAddress.toLowerCase().includes(q) ||
        asset.status.toLowerCase().includes(q);
      if (!hit) return false;
    }

    if (filter === "compromised") {
      return (
        asset.status === "critical" ||
        asset.status === "high" ||
        asset.status === "medium" ||
        asset.status === "investigating"
      );
    }
    if (filter === "healthy") {
      return asset.status === "healthy";
    }
    return true;
  };

  const visiblePriority = priorityAssets.filter(matchesFilterAndSearch);
  const visibleEndpoints = endpointAssets.filter(matchesFilterAndSearch);
  const visibleCount = visiblePriority.length + visibleEndpoints.length + 1;

  const effectiveSelectedId = useMemo(() => {
    if (selectedId && allAssets.some((a) => a.id === selectedId)) {
      return selectedId;
    }
    return priorityAssets[0]?.id ?? gatewayAsset.id;
  }, [selectedId, allAssets, priorityAssets, gatewayAsset.id]);

  const selectedAsset = useMemo(
    () => allAssets.find((a) => a.id === effectiveSelectedId) ?? gatewayAsset,
    [allAssets, effectiveSelectedId, gatewayAsset]
  );

  const handleResetView = () => {
    setFilter("all");
    setSearch("");
    setSelectedId(priorityAssets[0]?.id ?? gatewayAsset.id);
    graphResetRef.current?.();
  };

  const handleSuspendHost = (hostName: string) => {
    setSuspendedHosts((prev) => ({
      ...prev,
      [hostName]: Date.now() + 30 * 60 * 1000,
    }));
  };

  const handleUnsuspendHost = (hostName: string) => {
    setSuspendedHosts((prev) => {
      const next = { ...prev };
      delete next[hostName];
      return next;
    });
  };

  const resources = resourcesQuery.data;

  return (
    <AppShell globalSearch={search} onGlobalSearchChange={setSearch}>
      <div className="flex flex-col gap-[18px] w-full min-w-0 overflow-x-hidden">
        <PageHeader
          title="Network Topology"
          subtitle="See real network assets as connected device nodes: router, servers, laptops, mobile endpoints, and identity systems."
        />

        {/* Filter Pills + Live Backend Resource Summary Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `All (${allAssets.length})` },
                {
                  id: "compromised",
                  label: `Compromised (${
                    allAssets.filter(
                      (a) => !a.isGateway && a.status !== "healthy"
                    ).length
                  })`,
                },
                {
                  id: "healthy",
                  label: `Healthy (${
                    allAssets.filter((a) => a.status === "healthy").length
                  })`,
                },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`h-[32px] px-3 rounded-[8px] text-[12px] font-semibold border transition-colors cursor-pointer ${
                  filter === pill.id
                    ? "bg-[var(--surface-elevated)] border-[var(--primary)] text-[var(--primary)]"
                    : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Live Backend Resource Summary Bar */}
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <div className="inline-flex items-center gap-1.5 h-[32px] px-3 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)]">
              <Server className="size-3.5 text-[var(--low)]" />
              <span>
                Services:{" "}
                <strong className="text-[var(--text-primary)] tabular-nums">
                  {resources?.operationalServices ?? "—"}
                </strong>
              </span>
            </div>
            <div className="inline-flex items-center gap-1.5 h-[32px] px-3 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)]">
              <Network className="size-3.5 text-[var(--primary)]" />
              <span>
                Monitored:{" "}
                <strong className="text-[var(--text-primary)] tabular-nums">
                  {resources?.monitoredResources ?? allAssets.length}
                </strong>
              </span>
            </div>
            {resources?.metrics?.slice(0, 2).map((metric) => (
              <div
                key={metric.title}
                className="hidden sm:inline-flex items-center gap-1.5 h-[32px] px-3 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)]"
              >
                {metric.title.toLowerCase().includes("cpu") ? (
                  <Cpu className="size-3.5 text-[var(--primary)]" />
                ) : (
                  <HardDrive className="size-3.5 text-[var(--secondary)]" />
                )}
                <span>
                  {metric.title}:{" "}
                  <strong className="text-[var(--text-primary)] tabular-nums">
                    {metric.value}
                  </strong>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Main Topology Workspace Card — Figma 7:1385 (Dark) & 7:651 (Light) */}
        <section className="w-full min-w-0 overflow-x-hidden bg-[var(--surface)] border border-[var(--border)] rounded-[12px] p-4 flex flex-col gap-4">
          {/* Workspace Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-[3px] min-w-0">
              <h2 className="text-[18px] leading-[26px] font-semibold text-[var(--text-primary)]">
                Network topology
              </h2>
              <p className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
                {visibleCount} connected assets · Select a device to inspect or
                drag nodes to reposition
              </p>
            </div>

            <button
              type="button"
              onClick={handleResetView}
              className="h-[40px] px-4 rounded-[8px] bg-[var(--button-secondary-background)] border border-[var(--button-secondary-border)] hover:border-[var(--primary)] text-[var(--button-secondary-text)] text-[14px] leading-[20px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw className="size-3.5" />
              <span>Reset view</span>
            </button>
          </div>

          {/* Graph + Right Inspector Split */}
          {logsQuery.isLoading && alertsQuery.isLoading ? (
            <div className="flex flex-col xl:flex-row gap-5 w-full min-w-0">
              <div className="flex-1 min-w-0 h-[560px] rounded-[10px] bg-[var(--background)] border border-[var(--border)] animate-pulse" />
              <div className="w-full xl:w-[320px] shrink-0 h-[560px] rounded-[10px] bg-[var(--background)] border border-[var(--border)] animate-pulse" />
            </div>
          ) : (
            <div className="flex flex-col xl:flex-row gap-5 items-stretch w-full min-w-0">
              <TopologyGraph
                priorityAssets={visiblePriority}
                gatewayAsset={gatewayAsset}
                endpointAssets={visibleEndpoints}
                selectedId={effectiveSelectedId}
                onSelect={(asset) => setSelectedId(asset.id)}
                suspendedHosts={suspendedHosts}
                resetRef={graphResetRef}
              />

              <AssetInspector
                asset={selectedAsset}
                resources={resources}
                isSuspended={Boolean(suspendedHosts[selectedAsset.hostName])}
                onSuspendHost={handleSuspendHost}
                onUnsuspendHost={handleUnsuspendHost}
              />
            </div>
          )}

          {/* Legend Footer */}
          <div className="flex flex-wrap items-center gap-6 text-[12px] leading-[18px] pt-1">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--critical)]">
              <span className="size-2 rounded-full bg-[var(--critical)]" />
              Critical
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--low)]">
              <span className="size-2 rounded-full bg-[var(--low)]" />
              Healthy / Protected
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--secondary)]">
              <span className="size-2 rounded-full bg-[var(--secondary)]" />
              Investigating
            </span>
            <span className="text-[var(--text-secondary)]">
              Connections show gateway relationships.
            </span>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
