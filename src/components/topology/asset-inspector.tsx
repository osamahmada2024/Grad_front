"use client";

import React from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import {
  Activity,
  ExternalLink,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Timer,
} from "lucide-react";
import { SeverityBadge } from "@/components/ui/severity-badge";
import { StatusPill } from "@/components/ui/status-pill";
import { formatTimestamp, quarantineThreat, updateLogStatus } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import type { ResourcesSnapshot } from "@/lib/types";
import type { TopologyAsset } from "./topology-graph";

interface AssetInspectorProps {
  asset: TopologyAsset | null;
  resources?: ResourcesSnapshot | null;
  isSuspended?: boolean;
  onSuspendHost?: (hostName: string) => void;
  onUnsuspendHost?: (hostName: string) => void;
}

function statusDisplayLabel(status: TopologyAsset["status"]): string {
  switch (status) {
    case "critical":
      return "Critical";
    case "high":
      return "High risk";
    case "medium":
      return "Medium risk";
    case "investigating":
      return "Investigating";
    case "quarantined":
      return "Quarantined";
    case "healthy":
    default:
      return "Healthy / Protected";
  }
}

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

export function AssetInspector({
  asset,
  resources,
  isSuspended = false,
  onSuspendHost,
  onUnsuspendHost,
}: AssetInspectorProps) {
  const queryClient = useQueryClient();
  const prefersReducedMotion = useReducedMotion();

  const latestActionableAlert = React.useMemo(() => {
    if (!asset || asset.alerts.length === 0) return null;
    const openFirst = asset.alerts.find(
      (a) => a.id !== undefined && (a.status === "open" || a.status === "investigating")
    );
    return openFirst ?? asset.alerts.find((a) => a.id !== undefined) ?? null;
  }, [asset]);

  const invalidateTopologyData = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.logs.all });
    void queryClient.invalidateQueries({ queryKey: ["mobile", "threats"] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.mobile.resources });
  };

  const investigateMutation = useMutation({
    mutationFn: async (logId: number) => updateLogStatus(logId, "investigating"),
    onSuccess: () => {
      invalidateTopologyData();
      toast.success(`Investigation started on ${asset?.hostName ?? "asset"}`);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Failed to update alert status"
      );
    },
  });

  const quarantineMutation = useMutation({
    mutationFn: async ({
      logId,
      quarantine,
    }: {
      logId: number;
      quarantine: boolean;
    }) => quarantineThreat(logId, quarantine),
    onSuccess: (_data, vars) => {
      invalidateTopologyData();
      if (vars.quarantine) {
        toast.success(`Threat quarantined on ${asset?.hostName ?? "asset"}`);
      } else {
        if (asset) onUnsuspendHost?.(asset.hostName);
        toast.success(`Host ${asset?.hostName ?? "asset"} unblocked`);
      }
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Containment request failed"
      );
    },
  });

  if (!asset) {
    return (
      <aside className="w-full xl:w-[320px] shrink-0 min-h-[550px] bg-[var(--background)] border border-[var(--border)] rounded-[10px] pt-[20px] pb-[18px] px-[18px] flex flex-col items-center justify-center text-center gap-2">
        <Activity className="size-7 text-[var(--text-secondary)] opacity-60" />
        <p className="text-[14px] font-semibold text-[var(--text-primary)]">
          No asset selected
        </p>
        <p className="text-[12px] text-[var(--text-secondary)]">
          Select any device node in the topology canvas to inspect its status and
          run response actions.
        </p>
      </aside>
    );
  }

  const handleInvestigate = () => {
    if (latestActionableAlert?.id !== undefined) {
      investigateMutation.mutate(latestActionableAlert.id);
    } else {
      toast.info(
        `No open alerts on ${asset.hostName}. Viewing live host telemetry.`
      );
    }
  };

  const handleMonitor = () => {
    if (latestActionableAlert?.id !== undefined && latestActionableAlert.status === "open") {
      investigateMutation.mutate(latestActionableAlert.id);
    } else {
      toast.success(`Enhanced telemetry monitoring enabled for ${asset.hostName}`);
    }
  };

  const handleQuarantine = () => {
    if (latestActionableAlert?.id !== undefined) {
      quarantineMutation.mutate({
        logId: latestActionableAlert.id,
        quarantine: true,
      });
    } else {
      toast.info(
        `No active threat log ID on ${asset.hostName} to quarantine via API.`
      );
    }
  };

  const handleSuspend = () => {
    onSuspendHost?.(asset.hostName);
    toast.warning(`30-minute containment hold applied to ${asset.hostName}`);
  };

  const handleUnblock = () => {
    if (latestActionableAlert?.id !== undefined) {
      quarantineMutation.mutate({
        logId: latestActionableAlert.id,
        quarantine: false,
      });
    } else {
      onUnsuspendHost?.(asset.hostName);
      toast.success(`Cleared containment hold on ${asset.hostName}`);
    }
  };

  const isBusy = investigateMutation.isPending || quarantineMutation.isPending;

  return (
    <aside className="w-full xl:w-[320px] shrink-0 min-h-[550px] bg-[var(--background)] border border-[var(--border)] rounded-[10px] pt-[20px] pb-[18px] px-[18px] flex flex-col">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={asset.id}
          initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -4 }}
          transition={{
            duration: prefersReducedMotion ? 0.01 : 0.18,
            ease: EASE_OUT_EXPO,
          }}
          className="flex flex-1 flex-col gap-[13px]"
        >
          {/* Header */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] leading-[18px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            ASSET DETAILS
          </span>
          <StatusPill
            status={
              isSuspended
                ? "investigating"
                : asset.status === "healthy"
                  ? "resolved"
                  : asset.status === "investigating"
                    ? "investigating"
                    : "open"
            }
          />
        </div>
        <h3 className="text-[20px] leading-[28px] font-semibold text-[var(--text-primary)] truncate">
          {asset.hostName}
        </h3>
        <p className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
          {asset.role} ·{" "}
          {asset.zone === "priority"
            ? "Priority Assets"
            : asset.zone === "gateway"
              ? "Core Gateway"
              : "User Endpoints"}
        </p>
      </div>

      <div className="h-px w-full bg-[var(--border)]" />

      {/* 3 Stacked Key-Value Fields (Figma TopologyInspectorField) */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
            IP address
          </span>
          <span className="font-mono text-[14px] leading-[20px] font-semibold text-[var(--topology-node-text)] tabular-nums">
            {asset.ipAddress}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
            Security status
          </span>
          <span className="text-[14px] leading-[20px] font-semibold text-[var(--topology-node-text)]">
            {isSuspended ? "Suspended (30m hold)" : statusDisplayLabel(asset.status)}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
            Linked evidence
          </span>
          <span className="text-[14px] leading-[20px] font-semibold text-[var(--topology-node-text)] tabular-nums">
            {asset.logCount} {asset.logCount === 1 ? "log" : "logs"} ·{" "}
            {asset.alertCount} {asset.alertCount === 1 ? "alert" : "alerts"}
          </span>
        </div>
      </div>

      <p className="text-[12px] leading-[18px] text-[var(--text-secondary)] tabular-nums">
        Last event ·{" "}
        {asset.lastEventMs ? formatTimestamp(asset.lastEventMs) : "Live standby"}
      </p>

      {/* Backend Resource Gauges when Gateway is selected */}
      {asset.isGateway && resources && resources.metrics.length > 0 && (
        <div className="flex flex-col gap-2.5 pt-1 border-t border-[var(--border)]">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            <span>Backend Resources</span>
            <span className="text-[var(--low)] normal-case">
              {resources.operationalServices} services up
            </span>
          </div>
          <div className="flex flex-col gap-2">
            {resources.metrics.map((metric) => {
              const pct = Math.max(
                0,
                Math.min(100, Math.round((metric.ratio ?? 0) * 100))
              );
              return (
                <div key={metric.title} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-medium text-[var(--text-primary)]">
                      {metric.title}
                    </span>
                    <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                      {metric.value}
                    </span>
                  </div>
                  <div className="h-[6px] w-full rounded-[3px] bg-[var(--progress-track)] overflow-hidden">
                    <div
                      className="h-full rounded-[3px] bg-[var(--progress-fill)] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  {metric.detail && (
                    <span className="text-[10px] text-[var(--text-secondary)] truncate">
                      {metric.detail}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Recent Alerts on Selected Host */}
      {!asset.isGateway && asset.alerts.length > 0 && (
        <div className="flex flex-col gap-2 pt-1 border-t border-[var(--border)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Recent host alerts
            </span>
            <Link
              href={`/alerts?host=${encodeURIComponent(asset.hostName)}`}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--primary)] hover:underline"
            >
              All alerts
              <ExternalLink className="size-3" />
            </Link>
          </div>
          <div className="flex flex-col gap-1.5 max-h-[124px] overflow-y-auto pr-0.5">
            {asset.alerts.slice(0, 3).map((alert) => (
              <Link
                key={alert.id ?? alert.alertId}
                href={`/alerts?host=${encodeURIComponent(asset.hostName)}`}
                className="p-2 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--primary)] transition-colors flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-[12px] font-medium text-[var(--text-primary)] truncate">
                    {alert.title}
                  </p>
                  <p className="font-mono text-[10px] text-[var(--text-secondary)]">
                    ALT-{alert.id ?? "—"} · {alert.technique}
                  </p>
                </div>
                <SeverityBadge severity={alert.severity ?? "info"} />
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Interactive Response Actions (Figma 7:1385 & 7:651) */}
      <div className="mt-auto pt-2 flex flex-col gap-2">
        <button
          type="button"
          disabled={isBusy}
          onClick={handleInvestigate}
          className="h-[44px] w-full rounded-[8px] bg-[#38bdf8] hover:bg-[#38bdf8]/90 text-[#080d18] text-[14px] leading-[20px] font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
        >
          {investigateMutation.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <ShieldAlert className="size-4" />
          )}
          <span>Investigate</span>
        </button>

        <div className="grid grid-cols-2 gap-[8px]">
          <button
            type="button"
            disabled={isBusy}
            onClick={handleMonitor}
            className="h-[44px] rounded-[8px] bg-[var(--button-secondary-background)] border border-[var(--button-secondary-border)] hover:border-[var(--primary)] text-[var(--button-secondary-text)] text-[14px] leading-[20px] font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer"
          >
            <Activity className="size-3.5" />
            <span>Monitor</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={handleQuarantine}
            className="h-[44px] rounded-[8px] bg-[var(--button-secondary-background)] border border-[var(--button-secondary-border)] hover:border-[var(--critical)] text-[var(--button-secondary-text)] text-[14px] leading-[20px] font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {quarantineMutation.isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <ShieldOff className="size-3.5" />
            )}
            <span>Quarantine</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={handleSuspend}
            className="h-[44px] rounded-[8px] bg-[var(--button-secondary-background)] border border-[var(--button-secondary-border)] hover:border-[var(--medium)] text-[var(--button-secondary-text)] text-[14px] leading-[20px] font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer"
          >
            <Timer className="size-3.5" />
            <span>Suspend 30m</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={handleUnblock}
            className="h-[44px] rounded-[8px] bg-[var(--button-secondary-background)] border border-[var(--button-secondary-border)] hover:border-[var(--low)] text-[var(--button-secondary-text)] text-[14px] leading-[20px] font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer"
          >
            <ShieldCheck className="size-3.5" />
            <span>Unblock</span>
          </button>
        </div>
      </div>
        </motion.div>
      </AnimatePresence>
    </aside>
  );
}
