"use client";

import React, { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import {
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  RotateCcw,
  Search,
  X,
  XCircle,
} from "lucide-react";
import {
  eventHost,
  fetchAlerts,
  getEventAssessment,
  getMitreMappings,
  parseAiResult,
  timestampMs,
  toAlert,
  updateLogStatus,
} from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import type { Alert, AnalystStatus, LogEvent, Severity } from "@/lib/types";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { SeverityBadge } from "@/components/ui/severity-badge";
import { StatusPill } from "@/components/ui/status-pill";
import { AlertDrawer } from "@/components/alerts/alert-drawer";
import { FadeIn } from "@/components/ui/motion-primitives";

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

type SeverityFilter = "all" | Severity;
type StatusFilter = "all" | AnalystStatus;

const SEVERITY_PILLS: Array<{ value: SeverityFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "critical", label: "Critical" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

function formatTimeHms(ts?: number | null): string {
  const ms = timestampMs(ts);
  if (ms === null) return "—";
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

function getDetector(alert: Alert): string {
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

function getProcessOrSource(alert: Alert): string {
  if (alert.comm) {
    return `${alert.comm} (${alert.processid})`;
  }
  if (alert.eventName) {
    return alert.eventName;
  }
  return `PID ${alert.processid}`;
}

function AlertsQueueContent() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const prefersReducedMotion = useReducedMotion();

  const initialSeverity = ((): SeverityFilter => {
    const param = searchParams.get("severity")?.toLowerCase();
    if (
      param === "critical" ||
      param === "high" ||
      param === "medium" ||
      param === "low"
    ) {
      return param;
    }
    return "all";
  })();

  const initialStatus = ((): StatusFilter => {
    const param = searchParams.get("status")?.toLowerCase();
    if (
      param === "open" ||
      param === "investigating" ||
      param === "resolved" ||
      param === "false_positive"
    ) {
      return param;
    }
    return "all";
  })();

  const initialSearch =
    searchParams.get("q") ??
    searchParams.get("host") ??
    searchParams.get("mitre") ??
    "";

  const [severityFilter, setSeverityFilter] =
    useState<SeverityFilter>(initialSeverity);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialStatus);
  const [tacticFilter, setTacticFilter] = useState<string>("all");
  const [search, setSearch] = useState<string>(initialSearch);
  const [expandedRowKey, setExpandedRowKey] = useState<string | null>(null);
  const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);

  const alertsQuery = useQuery({
    queryKey: queryKeys.logs.alerts(2000),
    queryFn: () => fetchAlerts(2000),
    refetchInterval: 30_000,
  });

  const alerts = useMemo<Alert[]>(() => {
    return (alertsQuery.data ?? []).map(toAlert);
  }, [alertsQuery.data]);

  const availableTactics = useMemo(() => {
    const set = new Set<string>();
    for (const a of alerts) {
      if (a.tactic && a.tactic !== "Unmapped") {
        set.add(a.tactic);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [alerts]);

  const filteredAlerts = useMemo(() => {
    const q = search.trim().toLowerCase();

    return alerts.filter((alert) => {
      if (severityFilter !== "all" && alert.severity !== severityFilter) {
        return false;
      }
      if (statusFilter !== "all" && alert.status !== statusFilter) {
        return false;
      }
      if (tacticFilter !== "all" && alert.tactic !== tacticFilter) {
        return false;
      }
      if (q) {
        const parsed = parseAiResult(alert);
        const mitreTags = getMitreMappings(parsed)
          .map((m) => `${m.technique} ${m.tactic}`)
          .join(" ")
          .toLowerCase();
        const haystack = [
          `alt-${alert.id ?? ""}`,
          alert.alertId,
          alert.title,
          getDetector(alert),
          eventHost(alert),
          alert.comm ?? "",
          alert.eventName ?? "",
          alert.tactic,
          alert.technique,
          mitreTags,
        ]
          .join(" ")
          .toLowerCase();

        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [alerts, severityFilter, statusFilter, tacticFilter, search]);

  const quickStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: AnalystStatus }) =>
      updateLogStatus(id, status),
    onSuccess: (updated, vars) => {
      queryClient.setQueriesData<LogEvent[]>(
        { queryKey: ["logs", "alerts"] },
        (prev) =>
          prev
            ? prev.map((item) =>
                item.id === updated.id ? { ...item, ...updated } : item
              )
            : prev
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.logs.summary });
      toast.success(
        `Alert ALT-${vars.id} updated to ${vars.status.replace("_", " ")}`
      );
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Failed to update alert status"
      );
    },
  });

  const hasActiveFilters =
    severityFilter !== "all" ||
    statusFilter !== "all" ||
    tacticFilter !== "all" ||
    search.trim().length > 0;

  const clearFilters = () => {
    setSeverityFilter("all");
    setStatusFilter("all");
    setTacticFilter("all");
    setSearch("");
  };

  return (
    <AppShell globalSearch={search} onGlobalSearchChange={setSearch}>
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-[18px]">
        <PageHeader
          title="Alerts"
          subtitle="Investigate detections with source context, detector engine, host, and raw event evidence."
        />

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
          {/* Severity Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {SEVERITY_PILLS.map((pill) => {
              const active = severityFilter === pill.value;
              return (
                <button
                  key={pill.value}
                  type="button"
                  onClick={() => setSeverityFilter(pill.value)}
                  className={`h-[32px] rounded-[8px] px-3 text-[12px] font-semibold transition-colors ${
                    active
                      ? "bg-[#38bdf8] text-[#080d18]"
                      : "border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {/* Selects + Inline Search + Count */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by analyst status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="h-[34px] rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] outline-none focus:border-[var(--primary)]"
            >
              <option value="all">All statuses</option>
              <option value="open">Open</option>
              <option value="investigating">Investigating</option>
              <option value="resolved">Resolved</option>
              <option value="false_positive">False positive</option>
            </select>

            <select
              aria-label="Filter by MITRE tactic"
              value={tacticFilter}
              onChange={(e) => setTacticFilter(e.target.value)}
              className="h-[34px] rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] outline-none focus:border-[var(--primary)]"
            >
              <option value="all">All MITRE tactics</option>
              {availableTactics.map((tactic) => (
                <option key={tactic} value={tactic}>
                  {tactic}
                </option>
              ))}
            </select>

            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2.5 size-3.5 text-[var(--text-secondary)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter queue..."
                className="h-[34px] w-[190px] rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)] pl-8 pr-7 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none focus:border-[var(--primary)]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="absolute right-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex h-[34px] items-center gap-1 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <RotateCcw className="size-3" />
                Reset
              </button>
            )}

            <span className="ml-1 text-[12px] tabular-nums text-[var(--text-secondary)]">
              Showing{" "}
              <strong className="font-semibold text-[var(--text-primary)]">
                {filteredAlerts.length.toLocaleString()}
              </strong>{" "}
              of {alerts.length.toLocaleString()}
            </span>
          </div>
        </div>

        {/* 8-Column Elevated-Row Alerts Table Card */}
        <FadeIn delay={0.05}>
          <section className="overflow-x-auto rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0px_14px_44px_var(--shadow-color)]">
            <table className="w-full min-w-[860px] border-separate border-spacing-y-[4px] text-left">
              <thead>
                <tr className="h-[32.5px] text-[10px] font-extrabold leading-[14px] text-[var(--text-secondary)]">
                  <th className="w-[44px] border-b border-[var(--border)] px-2.5 font-extrabold" />
                  <th className="w-[130px] border-b border-[var(--border)] px-2.5 font-extrabold">
                    ID
                  </th>
                  <th className="w-[136px] border-b border-[var(--border)] px-2.5 font-extrabold">
                    Severity
                  </th>
                  <th className="border-b border-[var(--border)] px-2.5 font-extrabold">
                    Description
                  </th>
                  <th className="w-[140px] border-b border-[var(--border)] px-2.5 font-extrabold">
                    Detector
                  </th>
                  <th className="w-[155px] border-b border-[var(--border)] px-2.5 font-extrabold">
                    Host
                  </th>
                  <th className="w-[175px] border-b border-[var(--border)] px-2.5 font-extrabold">
                    Process / Source
                  </th>
                  <th className="w-[105px] border-b border-[var(--border)] px-2.5 text-right font-extrabold">
                    Time
                  </th>
                </tr>
              </thead>
              <motion.tbody
                key={`${severityFilter}-${statusFilter}-${tacticFilter}`}
                initial={{ opacity: prefersReducedMotion ? 1 : 0.65 }}
                animate={{ opacity: 1 }}
                transition={{
                  duration: prefersReducedMotion ? 0.01 : 0.18,
                  ease: EASE_OUT_EXPO,
                }}
              >
              {alertsQuery.isLoading ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-16 text-center text-[13px] text-[var(--text-secondary)]"
                  >
                    Loading alerts queue...
                  </td>
                </tr>
              ) : filteredAlerts.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-16 text-center text-[13px] text-[var(--text-secondary)]"
                  >
                    No alerts match your active filters.
                  </td>
                </tr>
              ) : (
                filteredAlerts.map((alert) => {
                  const rowKey = String(alert.id ?? alert.alertId);
                  const isExpanded = expandedRowKey === rowKey;
                  const parsed = parseAiResult(alert);
                  const assessment = getEventAssessment(alert, parsed);
                  const mitreMappings = getMitreMappings(parsed);

                  return (
                    <React.Fragment key={rowKey}>
                      <tr
                        onClick={() => setSelectedAlert(alert)}
                        className="h-[44px] cursor-pointer bg-[var(--surface-elevated)] transition-colors hover:brightness-105"
                      >
                        {/* Col 1: Expand Chevron */}
                        <td className="rounded-l-[6px] border-y border-l border-[var(--border)] px-2.5">
                          <button
                            type="button"
                            aria-label={
                              isExpanded
                                ? "Collapse quick summary"
                                : "Expand quick summary"
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedRowKey(isExpanded ? null : rowKey);
                            }}
                            className="flex size-6 items-center justify-center rounded-[6px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
                          >
                            <ChevronRight
                              className={`size-4 transition-transform ${
                                isExpanded ? "rotate-90 text-[var(--primary)]" : ""
                              }`}
                            />
                          </button>
                        </td>

                        {/* Col 2: Alert ID (Cousine mono) */}
                        <td className="border-y border-[var(--border)] px-2.5 font-mono text-[12px] font-normal text-[var(--text-primary)]">
                          ALT-{alert.id ?? alert.alertId}
                        </td>

                        {/* Col 3: Severity Pill */}
                        <td className="border-y border-[var(--border)] px-2.5">
                          <SeverityBadge
                            severity={alert.severity ?? "model_alert"}
                            label={alert.severity ?? "AI Alert"}
                          />
                        </td>

                        {/* Col 4: Description / Title */}
                        <td className="max-w-[360px] truncate border-y border-[var(--border)] px-2.5 text-[12px] text-[var(--text-primary)]">
                          {alert.title}
                        </td>

                        {/* Col 5: Detector (Bold) */}
                        <td className="whitespace-nowrap border-y border-[var(--border)] px-2.5 text-[12px] font-bold text-[var(--text-primary)]">
                          {getDetector(alert)}
                        </td>

                        {/* Col 6: Host */}
                        <td className="max-w-[155px] truncate border-y border-[var(--border)] px-2.5 text-[12px] text-[var(--text-primary)]">
                          {eventHost(alert)}
                        </td>

                        {/* Col 7: Process / Source */}
                        <td className="max-w-[175px] truncate border-y border-[var(--border)] px-2.5 font-mono text-[12px] text-[var(--text-primary)]">
                          {getProcessOrSource(alert)}
                        </td>

                        {/* Col 8: Time */}
                        <td className="rounded-r-[6px] border-y border-r border-[var(--border)] px-2.5 text-right text-[12px] tabular-nums text-[var(--text-primary)]">
                          {formatTimeHms(alert.timestamp)}
                        </td>
                      </tr>

                      {/* Inline Quick-Summary Expanded Row */}
                      <AnimatePresence initial={false}>
                        {isExpanded && (
                          <tr key={`${rowKey}-expanded`}>
                            <td colSpan={8} className="p-0">
                              <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: "auto" }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{
                                  duration: prefersReducedMotion ? 0.01 : 0.22,
                                  ease: EASE_OUT_EXPO,
                                }}
                                className="overflow-hidden"
                              >
                                <div className="rounded-[8px] border border-[var(--border)] bg-[var(--background)] px-5 py-4">
                                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                                    <div className="min-w-0 flex-1 space-y-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <StatusPill
                                          status={alert.status}
                                          requiresTriage={assessment.requiresTriage}
                                        />
                                        {alert.score > 0 && (
                                          <span className="rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--text-primary)]">
                                            Anomaly score: {alert.score}%
                                          </span>
                                        )}
                                        {mitreMappings.map((m) => (
                                          <span
                                            key={`${m.tactic}-${m.technique}`}
                                            className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px]"
                                          >
                                            <span className="font-mono font-bold text-[var(--primary)]">
                                              {m.technique}
                                            </span>
                                            <span className="text-[var(--text-secondary)]">
                                              {m.tactic}
                                            </span>
                                          </span>
                                        ))}
                                      </div>

                                      <p className="text-[12px] leading-[18px] text-[var(--text-secondary)]">
                                        {parsed?.assessment?.reason ??
                                          assessment.hint}
                                      </p>
                                    </div>

                                    {/* Quick Triage Actions + Open Investigation Drawer */}
                                    <div className="flex flex-wrap items-center gap-2">
                                      {alert.id !== undefined && (
                                        <>
                                          <button
                                            type="button"
                                            disabled={
                                              quickStatusMutation.isPending ||
                                              alert.status === "investigating"
                                            }
                                            onClick={() =>
                                              quickStatusMutation.mutate({
                                                id: alert.id!,
                                                status: "investigating",
                                              })
                                            }
                                            className="inline-flex h-[32px] items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12px] font-semibold text-[var(--text-primary)] hover:border-[var(--primary)] disabled:opacity-50"
                                          >
                                            <Search className="size-3.5 text-[var(--secondary)]" />
                                            Investigating
                                          </button>
                                          <button
                                            type="button"
                                            disabled={
                                              quickStatusMutation.isPending ||
                                              alert.status === "resolved"
                                            }
                                            onClick={() =>
                                              quickStatusMutation.mutate({
                                                id: alert.id!,
                                                status: "resolved",
                                              })
                                            }
                                            className="inline-flex h-[32px] items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12px] font-semibold text-[var(--text-primary)] hover:border-[var(--low)] disabled:opacity-50"
                                          >
                                            <CheckCircle2 className="size-3.5 text-[var(--low)]" />
                                            Resolve
                                          </button>
                                          <button
                                            type="button"
                                            disabled={
                                              quickStatusMutation.isPending ||
                                              alert.status === "false_positive"
                                            }
                                            onClick={() =>
                                              quickStatusMutation.mutate({
                                                id: alert.id!,
                                                status: "false_positive",
                                              })
                                            }
                                            className="inline-flex h-[32px] items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12px] font-semibold text-[var(--text-primary)] hover:border-[var(--medium)] disabled:opacity-50"
                                          >
                                            <XCircle className="size-3.5 text-[var(--text-secondary)]" />
                                            False positive
                                          </button>
                                        </>
                                      )}

                                      <button
                                        type="button"
                                        onClick={() => setSelectedAlert(alert)}
                                        className="inline-flex h-[32px] items-center gap-1.5 rounded-[8px] bg-[#38bdf8] px-3 text-[12px] font-semibold text-[#080d18] transition-opacity hover:opacity-90"
                                      >
                                        <span>Investigate</span>
                                        <ExternalLink className="size-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </motion.div>
                            </td>
                          </tr>
                        )}
                      </AnimatePresence>
                    </React.Fragment>
                  );
                })
              )}
              </motion.tbody>
            </table>
          </section>
        </FadeIn>
      </div>

      <AlertDrawer
        alert={selectedAlert}
        onClose={() => setSelectedAlert(null)}
      />
    </AppShell>
  );
}

export default function AlertsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--background)] text-[13px] text-[var(--text-secondary)]">
          Loading alerts queue...
        </div>
      }
    >
      <AlertsQueueContent />
    </Suspense>
  );
}
