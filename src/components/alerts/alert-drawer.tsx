"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  FileCode2,
  FileText,
  GitBranch,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldBan,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import {
  eventHost,
  fetchLogContext,
  fetchLogDetail,
  formatTimestamp,
  getEventAssessment,
  getMitreMappings,
  parseAiResult,
  quarantineThreat,
  toAlert,
  updateLogStatus,
} from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import type { Alert, AnalystStatus, LogEvent } from "@/lib/types";
import { SeverityBadge } from "@/components/ui/severity-badge";
import { StatusPill } from "@/components/ui/status-pill";
import { MarkdownRenderer } from "@/components/ui/markdown-renderer";

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

export interface AlertDrawerProps {
  alert: Alert | null;
  onClose: () => void;
}

function formatRawJson(raw?: string | null): string {
  if (!raw) return "";
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function AlertDrawer({ alert, onClose }: AlertDrawerProps) {
  const queryClient = useQueryClient();
  const prefersReducedMotion = useReducedMotion();
  const alertKey = String(alert?.id ?? alert?.alertId ?? "");
  const [expandedRuleState, setExpandedRuleState] = useState<{
    key: string;
    idx: number;
  } | null>(null);
  const [rawJsonOpenForKey, setRawJsonOpenForKey] = useState<string | null>(
    null
  );
  const [reportViewMode, setReportViewMode] = useState<"formatted" | "raw">(
    "formatted"
  );
  const [copiedReport, setCopiedReport] = useState(false);

  const expandedRuleIdx =
    expandedRuleState?.key === alertKey ? expandedRuleState.idx : null;
  const showRawJson = rawJsonOpenForKey === alertKey && alertKey.length > 0;

  // Close on Escape key
  useEffect(() => {
    if (!alert) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [alert, onClose]);

  const logId = alert?.id;

  const detailQuery = useQuery({
    queryKey: queryKeys.logs.detail(logId ?? "none"),
    queryFn: () => fetchLogDetail(logId!),
    enabled: logId !== undefined && alert !== null,
    staleTime: 30_000,
  });

  const activeAlert: Alert | null = useMemo(() => {
    if (!alert) return null;
    if (detailQuery.data) {
      return toAlert({ ...alert, ...detailQuery.data });
    }
    return alert;
  }, [alert, detailQuery.data]);

  const contextQuery = useQuery({
    queryKey: queryKeys.logs.context(
      activeAlert?.processid ?? 0,
      activeAlert?.timestamp ?? 0
    ),
    queryFn: () =>
      fetchLogContext(activeAlert!.processid, activeAlert!.timestamp!),
    enabled:
      activeAlert !== null &&
      activeAlert.processid > 0 &&
      typeof activeAlert.timestamp === "number" &&
      activeAlert.timestamp > 0,
    staleTime: 60_000,
  });

  const syncUpdatedLog = (updated: LogEvent) => {
    if (updated.id === undefined) return;
    queryClient.setQueryData<LogEvent>(
      queryKeys.logs.detail(updated.id),
      (prev) => (prev ? { ...prev, ...updated } : updated)
    );
    queryClient.setQueriesData<LogEvent[]>(
      { queryKey: ["logs", "alerts"] },
      (prev) =>
        prev
          ? prev.map((item) =>
              item.id === updated.id ? { ...item, ...updated } : item
            )
          : prev
    );
    queryClient.setQueriesData<LogEvent[]>(
      { queryKey: ["logs", "list"] },
      (prev) =>
        prev
          ? prev.map((item) =>
              item.id === updated.id ? { ...item, ...updated } : item
            )
          : prev
    );
    void queryClient.invalidateQueries({ queryKey: queryKeys.logs.summary });
  };

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: AnalystStatus }) =>
      updateLogStatus(id, status),
    onSuccess: (updated, vars) => {
      syncUpdatedLog(updated);
      toast.success(
        `Alert ALT-${vars.id} marked as ${vars.status.replace("_", " ")}`
      );
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Failed to update alert status"
      );
    },
  });

  const quarantineMutation = useMutation({
    mutationFn: ({ id, quarantine }: { id: number; quarantine: boolean }) =>
      quarantineThreat(id, quarantine),
    onSuccess: (res) => {
      if (activeAlert && activeAlert.id !== undefined) {
        syncUpdatedLog({
          ...activeAlert,
          analystStatus: res.analystStatus,
        });
      }
      void queryClient.invalidateQueries({ queryKey: ["mobile", "threats"] });
      toast.success(
        res.handled
          ? `Threat ALT-${res.logId} quarantined`
          : `Threat ALT-${res.logId} released from quarantine`
      );
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Quarantine action failed"
      );
    },
  });

  const analysis = activeAlert ? parseAiResult(activeAlert) : null;
  const assessment = activeAlert ? getEventAssessment(activeAlert, analysis) : null;
  const mitreMappings = activeAlert ? getMitreMappings(analysis) : [];
  const ruleMatches = analysis?.rule_matches ?? [];
  const relatedEvents = analysis?.related_events ?? [];
  const rawJsonText = activeAlert ? formatRawJson(activeAlert.rawEvent) : "";
  const currentStatus =
    activeAlert?.status ?? activeAlert?.analystStatus ?? "open";
  const isQuarantined = currentStatus === "resolved";
  const badgeSeverity =
    activeAlert?.severity ??
    (assessment?.badgeClass === "model-alert"
      ? "model_alert"
      : assessment?.badgeClass === "neutral"
        ? "neutral"
        : "info");

  const handleCopyJson = async () => {
    if (!rawJsonText) return;
    try {
      await navigator.clipboard.writeText(rawJsonText);
      toast.success("Raw Tracee JSON copied to clipboard");
    } catch {
      toast.error("Unable to copy to clipboard");
    }
  };

  const handleCopyReport = async () => {
    const reportText = analysis?.incident_report;
    if (!reportText) return;
    try {
      await navigator.clipboard.writeText(reportText);
      setCopiedReport(true);
      toast.success("AI incident report copied to clipboard");
      setTimeout(() => setCopiedReport(false), 1800);
    } catch {
      toast.error("Unable to copy incident report");
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {activeAlert && assessment ? (
          <motion.div
            key="alert-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.01 : 0.2 }}
            className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-label={`Alert investigation drawer for ALT-${activeAlert.id ?? activeAlert.alertId}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) onClose();
            }}
          >
            <motion.aside
              key="alert-drawer-panel"
              initial={{ x: prefersReducedMotion ? 0 : "100%" }}
              animate={{ x: 0 }}
              exit={{ x: prefersReducedMotion ? 0 : "100%" }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.01 }
                  : {
                      type: "spring",
                      stiffness: 420,
                      damping: 38,
                      mass: 0.9,
                    }
              }
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-[700px] flex-col border-l border-[var(--border)] bg-[var(--background)] shadow-2xl"
            >
        {/* Sticky Drawer Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface)] px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[12px] font-bold text-[var(--primary)]">
                ALT-{activeAlert.id ?? activeAlert.alertId}
              </span>
              <SeverityBadge
                severity={badgeSeverity}
                label={assessment.label}
              />
              <StatusPill
                status={currentStatus}
                requiresTriage={assessment.requiresTriage}
              />
              {activeAlert.score > 0 && (
                <span className="inline-flex h-[22px] items-center rounded-[9px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2 text-[10px] font-bold tabular-nums text-[var(--text-primary)]">
                  Anomaly {activeAlert.score}%
                </span>
              )}
            </div>

            <h2 className="mt-1.5 text-[18px] font-bold leading-[24px] text-[var(--text-primary)]">
              {activeAlert.title}
            </h2>
            <p className="mt-0.5 text-[12px] leading-[18px] text-[var(--text-secondary)]">
              {assessment.hint}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex size-8 shrink-0 items-center justify-center rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
            aria-label="Close drawer"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Analyst Triage & Containment Action Bar */}
        {activeAlert.id !== undefined && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)]/80 px-5 py-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={
                  statusMutation.isPending || currentStatus === "investigating"
                }
                onClick={() =>
                  statusMutation.mutate({
                    id: activeAlert.id!,
                    status: "investigating",
                  })
                }
                className="inline-flex h-[32px] items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 text-[12px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--primary)] disabled:opacity-50"
              >
                <Search className="size-3.5 text-[var(--secondary)]" />
                Investigating
              </button>

              <button
                type="button"
                disabled={
                  statusMutation.isPending || currentStatus === "resolved"
                }
                onClick={() =>
                  statusMutation.mutate({
                    id: activeAlert.id!,
                    status: "resolved",
                  })
                }
                className="inline-flex h-[32px] items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 text-[12px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--low)] disabled:opacity-50"
              >
                <CheckCircle2 className="size-3.5 text-[var(--low)]" />
                Resolve
              </button>

              <button
                type="button"
                disabled={
                  statusMutation.isPending || currentStatus === "false_positive"
                }
                onClick={() =>
                  statusMutation.mutate({
                    id: activeAlert.id!,
                    status: "false_positive",
                  })
                }
                className="inline-flex h-[32px] items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 text-[12px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--medium)] disabled:opacity-50"
              >
                <XCircle className="size-3.5 text-[var(--text-secondary)]" />
                False positive
              </button>

              {currentStatus !== "open" && (
                <button
                  type="button"
                  disabled={statusMutation.isPending}
                  onClick={() =>
                    statusMutation.mutate({
                      id: activeAlert.id!,
                      status: "open",
                    })
                  }
                  className="inline-flex h-[32px] items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12px] font-semibold text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-50"
                >
                  <RotateCcw className="size-3.5" />
                  Reopen
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={quarantineMutation.isPending}
              onClick={() =>
                quarantineMutation.mutate({
                  id: activeAlert.id!,
                  quarantine: !isQuarantined,
                })
              }
              className="inline-flex h-[32px] items-center gap-1.5 rounded-[8px] bg-[#38bdf8] px-3 text-[12px] font-semibold text-[#080d18] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <ShieldBan className="size-3.5" />
              {quarantineMutation.isPending
                ? "Updating..."
                : isQuarantined
                  ? "Release Quarantine"
                  : "Quarantine Threat"}
            </button>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {/* Event Metadata Grid */}
          <section className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-4">
            <h3 className="mb-3 flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              <Activity className="size-3.5 text-[var(--primary)]" />
              Event Metadata
            </h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Log ID
                </p>
                <p className="font-mono text-[12px] font-semibold text-[var(--text-primary)]">
                  {activeAlert.id ?? "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">Host</p>
                <p className="truncate text-[12px] font-semibold text-[var(--text-primary)]">
                  {eventHost(activeAlert)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Process / PID
                </p>
                <p className="truncate font-mono text-[12px] font-semibold text-[var(--text-primary)]">
                  {activeAlert.comm || "unknown"} ({activeAlert.processid})
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Parent PID
                </p>
                <p className="font-mono text-[12px] font-semibold text-[var(--text-primary)]">
                  {activeAlert.parentProcessId}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  UID / Mount NS
                </p>
                <p className="truncate font-mono text-[12px] font-semibold text-[var(--text-primary)]">
                  {activeAlert.userId} / {activeAlert.mountNamespace}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Event / Args
                </p>
                <p className="truncate font-mono text-[12px] font-semibold text-[var(--text-primary)]">
                  {activeAlert.eventName || `#${activeAlert.eventId}`} (
                  {activeAlert.argsNum})
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Return / Flags
                </p>
                <p className="font-mono text-[12px] font-semibold text-[var(--text-primary)]">
                  ret {activeAlert.returnValue} · sus {activeAlert.sus ?? 0} ·
                  evil {activeAlert.evil ?? 0}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Timestamp
                </p>
                <p className="text-[12px] font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatTimestamp(activeAlert.timestamp)}
                </p>
              </div>
            </div>
          </section>

          {/* MITRE ATT&CK Mappings */}
          {mitreMappings.length > 0 && (
            <section className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-4">
              <h3 className="mb-2.5 flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                <ShieldAlert className="size-3.5 text-[var(--primary)]" />
                MITRE ATT&amp;CK Mappings
              </h3>
              <div className="flex flex-wrap gap-2">
                {mitreMappings.map((m) => (
                  <Link
                    key={`${m.tactic}-${m.technique}`}
                    href={`/alerts?mitre=${encodeURIComponent(m.technique)}`}
                    onClick={onClose}
                    className="inline-flex items-center gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[12px] transition-colors hover:border-[var(--primary)]"
                  >
                    <span className="font-mono font-bold text-[var(--primary)]">
                      {m.technique}
                    </span>
                    <span className="text-[var(--text-primary)]">
                      {m.tactic}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* AI Incident Report */}
          <section className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                <FileText className="size-3.5 text-[var(--primary)]" />
                AI Incident Report
              </h3>

              {analysis?.incident_report && (
                <div className="flex items-center gap-1.5">
                  <div
                    role="group"
                    aria-label="Incident report view mode"
                    className="inline-flex items-center rounded-[7px] border border-[var(--border)] bg-[var(--surface-elevated)] p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => setReportViewMode("formatted")}
                      className={`inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                        reportViewMode === "formatted"
                          ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <Sparkles className="size-3" />
                      Formatted
                    </button>
                    <button
                      type="button"
                      onClick={() => setReportViewMode("raw")}
                      className={`inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                        reportViewMode === "raw"
                          ? "bg-[var(--surface)] text-[var(--primary)] shadow-xs"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <Code2 className="size-3" />
                      Raw
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyReport}
                    className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {copiedReport ? (
                      <Check className="size-3 text-[var(--low)]" />
                    ) : (
                      <Copy className="size-3" />
                    )}
                    {copiedReport ? "Copied" : "Copy"}
                  </button>
                </div>
              )}
            </div>

            {analysis?.assessment?.reason && (
              <div className="mb-3 rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-[12px] leading-[18px] text-[var(--text-primary)]">
                <span className="font-semibold text-[var(--primary)]">
                  Assessment:{" "}
                </span>
                {analysis.assessment.reason}
              </div>
            )}

            {analysis?.incident_report ? (
              <AnimatePresence mode="wait" initial={false}>
                {reportViewMode === "formatted" ? (
                  <motion.div
                    key="report-formatted"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: prefersReducedMotion ? 0.01 : 0.14 }}
                    className="max-h-[420px] overflow-y-auto rounded-[8px] border border-[var(--border)] bg-[var(--background)] p-4"
                  >
                    <MarkdownRenderer content={analysis.incident_report} />
                  </motion.div>
                ) : (
                  <motion.pre
                    key="report-raw"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: prefersReducedMotion ? 0.01 : 0.14 }}
                    className="max-h-[420px] overflow-y-auto whitespace-pre-wrap rounded-[8px] border border-[var(--border)] bg-[var(--background)] p-3.5 font-mono text-[12px] leading-[19px] text-[var(--text-primary)]"
                  >
                    {analysis.incident_report}
                  </motion.pre>
                )}
              </AnimatePresence>
            ) : detailQuery.isLoading ? (
              <p className="text-[12px] text-[var(--text-secondary)]">
                Loading full incident report...
              </p>
            ) : (
              <p className="text-[12px] text-[var(--text-secondary)]">
                {activeAlert.aiStatus === "report_pending"
                  ? "Incident report is being generated by the AI agent."
                  : "No narrative incident report was generated for this event."}
              </p>
            )}
          </section>

          {/* Sigma Rule Matches */}
          {ruleMatches.length > 0 && (
            <section className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-4">
              <h3 className="mb-2.5 flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                <AlertTriangle className="size-3.5 text-[var(--high)]" />
                Sigma Rule Matches ({ruleMatches.length})
              </h3>
              <div className="flex flex-col gap-2">
                {ruleMatches.map((rule, idx) => {
                  const expanded = expandedRuleIdx === idx;
                  return (
                    <div
                      key={rule.rule_id ?? idx}
                      className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)]"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedRuleState(
                            expanded ? null : { key: alertKey, idx }
                          )
                        }
                        className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {expanded ? (
                            <ChevronDown className="size-4 shrink-0 text-[var(--text-secondary)]" />
                          ) : (
                            <ChevronRight className="size-4 shrink-0 text-[var(--text-secondary)]" />
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                              {rule.title ?? "Unnamed Sigma Rule"}
                            </p>
                            {rule.rule_id && (
                              <p className="truncate font-mono text-[11px] text-[var(--text-secondary)]">
                                {rule.rule_id}
                              </p>
                            )}
                          </div>
                        </div>
                        {rule.evidence?.level && (
                          <SeverityBadge
                            severity={
                              rule.evidence.level.toLowerCase() as Alert["severity"]
                            }
                          />
                        )}
                      </button>

                      <AnimatePresence initial={false}>
                        {expanded && (
                          <motion.div
                            key="rule-body"
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{
                              duration: prefersReducedMotion ? 0.01 : 0.2,
                              ease: EASE_OUT_EXPO,
                            }}
                            className="overflow-hidden"
                          >
                            <div className="border-t border-[var(--border)] px-3 py-3 text-[12px]">
                              {rule.evidence?.description && (
                                <p className="mb-2 text-[var(--text-secondary)]">
                                  {rule.evidence.description}
                                </p>
                              )}
                              {rule.evidence?.tags &&
                                rule.evidence.tags.length > 0 && (
                                  <div className="mb-2 flex flex-wrap gap-1.5">
                                    {rule.evidence.tags.map((tag) => (
                                      <span
                                        key={tag}
                                        className="rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
                                      >
                                        {tag}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              <pre className="max-h-[200px] overflow-auto rounded-[6px] border border-[var(--border)] bg-[var(--background)] p-2.5 font-mono text-[11px] text-[var(--text-primary)]">
                                {JSON.stringify(rule.evidence ?? rule, null, 2)}
                              </pre>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Related Activity */}
          {relatedEvents.length > 0 && (
            <section className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-4">
              <h3 className="mb-2.5 flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                <Activity className="size-3.5 text-[var(--primary)]" />
                Related Activity ({relatedEvents.length})
              </h3>
              <div className="divide-y divide-[var(--border)] rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)]">
                {relatedEvents.slice(0, 12).map((rel, i) => (
                  <div
                    key={i}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[12px]"
                  >
                    <div className="flex items-center gap-2">
                      <span className="rounded-[6px] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--primary)]">
                        {rel.relation ?? "related"}
                      </span>
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        {rel.process_name ?? "proc"} ({rel.process_id ?? "—"})
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {rel.event_name ?? `evt#${rel.event_id ?? "?"}`}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                      {rel.timestamp ? formatTimestamp(rel.timestamp) : "—"}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Process Context Timeline */}
          <section className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)] p-4">
            <h3 className="mb-2.5 flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              <GitBranch className="size-3.5 text-[var(--primary)]" />
              Process Context Timeline (±5 min)
            </h3>

            {contextQuery.isLoading ? (
              <p className="text-[12px] text-[var(--text-secondary)]">
                Fetching process context...
              </p>
            ) : contextQuery.data && contextQuery.data.length > 0 ? (
              <div className="max-h-[220px] divide-y divide-[var(--border)] overflow-y-auto rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)]">
                {contextQuery.data.slice(0, 25).map((evt, idx) => {
                  const isCurrent =
                    evt.id !== undefined && evt.id === activeAlert.id;
                  return (
                    <div
                      key={evt.id ?? idx}
                      className={`flex items-center justify-between gap-3 px-3 py-2 text-[12px] ${
                        isCurrent ? "bg-[var(--primary)]/10" : ""
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          {evt.comm || "proc"}
                        </span>{" "}
                        <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                          pid:{evt.processid} · {evt.eventName || `#${evt.eventId}`}
                        </span>
                        {isCurrent && (
                          <span className="ml-2 rounded bg-[var(--primary)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--primary)]">
                            THIS EVENT
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                        {formatTimestamp(evt.timestamp)}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-[12px] text-[var(--text-secondary)]">
                No surrounding process events found in the ±5 minute window.
              </p>
            )}
          </section>

          {/* Collapsible Raw Tracee JSON */}
          <section className="rounded-[10px] border border-[var(--border)] bg-[var(--surface)]">
            <div className="flex items-center justify-between px-4 py-3">
              <button
                type="button"
                onClick={() =>
                  setRawJsonOpenForKey((prev) =>
                    prev === alertKey ? null : alertKey
                  )
                }
                className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {showRawJson ? (
                  <ChevronDown className="size-4" />
                ) : (
                  <ChevronRight className="size-4" />
                )}
                <FileCode2 className="size-3.5 text-[var(--primary)]" />
                Raw Tracee JSON
              </button>

              {rawJsonText && (
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <Copy className="size-3" />
                  Copy
                </button>
              )}
            </div>

            <AnimatePresence initial={false}>
              {showRawJson && (
                <motion.div
                  key="raw-json-body"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{
                    duration: prefersReducedMotion ? 0.01 : 0.2,
                    ease: EASE_OUT_EXPO,
                  }}
                  className="overflow-hidden"
                >
                  <div className="border-t border-[var(--border)] p-4">
                    {detailQuery.isLoading ? (
                      <p className="text-[12px] text-[var(--text-secondary)]">
                        Loading raw Tracee payload...
                      </p>
                    ) : rawJsonText ? (
                      <pre className="max-h-[320px] overflow-auto rounded-[8px] border border-[var(--border)] bg-[var(--background)] p-3 font-mono text-[11px] leading-[17px] text-[var(--text-primary)]">
                        {rawJsonText}
                      </pre>
                    ) : (
                      <p className="text-[12px] text-[var(--text-secondary)]">
                        Raw Tracee JSON payload is unavailable for this event.
                      </p>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        </div>
            </motion.aside>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </MotionConfig>
  );
}
