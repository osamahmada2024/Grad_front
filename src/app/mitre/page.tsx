"use client";

import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ChevronDown,
  ChevronRight,
  Search,
  ShieldAlert,
  Server,
  Clock,
  Layers,
  Activity,
  ExternalLink,
} from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { SeverityBadge } from "@/components/ui/severity-badge";
import { StatusPill } from "@/components/ui/status-pill";
import { AlertDrawer } from "@/components/alerts/alert-drawer";
import { StaggerItem, StaggerList } from "@/components/ui/motion-primitives";

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;
import {
  eventHost,
  fetchAlerts,
  formatTimestamp,
  getMitreMappings,
  parseAiResult,
  SEVERITY_ORDER,
  timestampMs,
  toAlert,
} from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import type { Alert, Severity } from "@/lib/types";

const TECHNIQUE_NAMES: Record<string, string> = {
  "T1059": "Command and Scripting Interpreter",
  "T1059.001": "PowerShell",
  "T1059.003": "Windows Command Shell",
  "T1059.004": "Unix Shell",
  "T1059.006": "Python",
  "T1003": "OS Credential Dumping",
  "T1003.001": "LSASS Memory",
  "T1003.008": "/etc/passwd and /etc/shadow",
  "T1110": "Brute Force",
  "T1110.001": "Password Guessing",
  "T1110.003": "Password Spraying",
  "T1041": "Exfiltration Over C2 Channel",
  "T1048": "Exfiltration Over Alternative Protocol",
  "T1068": "Exploitation for Privilege Escalation",
  "T1548": "Abuse Elevation Control Mechanism",
  "T1548.001": "Setuid and Setgid",
  "T1548.003": "Sudo and Sudo Caching",
  "T1070": "Indicator Removal",
  "T1070.002": "Clear Linux or Mac System Logs",
  "T1070.004": "File Deletion",
  "T1053": "Scheduled Task/Job",
  "T1053.003": "Cron",
  "T1082": "System Information Discovery",
  "T1083": "File and Directory Discovery",
  "T1046": "Network Service Discovery",
  "T1021": "Remote Services",
  "T1021.004": "SSH",
  "T1078": "Valid Accounts",
  "T1105": "Ingress Tool Transfer",
  "T1027": "Obfuscated Files or Information",
  "T1055": "Process Injection",
  "T1098": "Account Manipulation",
  "T1136": "Create Account",
  "T1543": "Create or Modify System Process",
  "T1543.002": "Systemd Service",
  "T1562": "Impair Defenses",
  "T1562.001": "Disable or Modify Tools",
  "T1486": "Data Encrypted for Impact",
  "T1496": "Resource Hijacking",
  "T1611": "Escape to Host",
};

interface AggregatedTechnique {
  techniqueId: string;
  name: string;
  tactics: string[];
  primaryTactic: string;
  hosts: string[];
  ruleTitles: string[];
  alerts: Alert[];
  highestSeverity: Severity | null;
  lastSeenMs: number | null;
  confirmationLabel: string;
}

function severityRank(sev: Severity | null): number {
  if (!sev) return 99;
  const idx = SEVERITY_ORDER.indexOf(sev);
  return idx === -1 ? 99 : idx;
}

function formatShortTime(ms: number | null): string {
  if (!ms) return "—";
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

export default function MitrePage() {
  const prefersReducedMotion = useReducedMotion();
  const [search, setSearch] = useState("");
  const [selectedTactic, setSelectedTactic] = useState<string>("All");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [activeAlert, setActiveAlert] = useState<Alert | null>(null);

  const alertsQuery = useQuery({
    queryKey: queryKeys.logs.alerts(2000),
    queryFn: () => fetchAlerts(2000),
  });

  const alerts = useMemo<Alert[]>(
    () => (alertsQuery.data ?? []).map(toAlert),
    [alertsQuery.data]
  );

  const techniques = useMemo<AggregatedTechnique[]>(() => {
    const map = new Map<
      string,
      {
        techniqueId: string;
        tactics: Set<string>;
        hosts: Set<string>;
        ruleTitles: Set<string>;
        alerts: Alert[];
        alertIds: Set<string>;
        highestSeverity: Severity | null;
        lastSeenMs: number | null;
        hasSigma: boolean;
        hasAi: boolean;
      }
    >();

    for (const alert of alerts) {
      const analysis = parseAiResult(alert);
      const mappings = getMitreMappings(analysis);
      if (mappings.length === 0) continue;

      const host = eventHost(alert);
      const ts = timestampMs(alert.timestamp);
      const isRule = analysis?.assessment?.kind === "rule_alert" || (analysis?.rule_matches?.length ?? 0) > 0;
      const isAi = analysis?.is_alert === true;

      for (const m of mappings) {
        const key = m.technique;
        let entry = map.get(key);
        if (!entry) {
          entry = {
            techniqueId: key,
            tactics: new Set<string>(),
            hosts: new Set<string>(),
            ruleTitles: new Set<string>(),
            alerts: [],
            alertIds: new Set<string>(),
            highestSeverity: null,
            lastSeenMs: null,
            hasSigma: false,
            hasAi: false,
          };
          map.set(key, entry);
        }

        if (m.tactic && m.tactic !== "Unmapped tactic") {
          entry.tactics.add(m.tactic);
        }
        entry.hosts.add(host);
        if (m.ruleTitle) entry.ruleTitles.add(m.ruleTitle);
        if (isRule) entry.hasSigma = true;
        if (isAi) entry.hasAi = true;

        const dedupKey = alert.id !== undefined ? String(alert.id) : alert.alertId;
        if (!entry.alertIds.has(dedupKey)) {
          entry.alertIds.add(dedupKey);
          entry.alerts.push(alert);
        }

        if (
          alert.severity &&
          severityRank(alert.severity) < severityRank(entry.highestSeverity)
        ) {
          entry.highestSeverity = alert.severity;
        }

        if (ts !== null && (entry.lastSeenMs === null || ts > entry.lastSeenMs)) {
          entry.lastSeenMs = ts;
        }
      }
    }

    return [...map.values()]
      .map((entry): AggregatedTechnique => {
        const tactics = [...entry.tactics];
        const ruleTitles = [...entry.ruleTitles];
        const knownName = TECHNIQUE_NAMES[entry.techniqueId];
        const name = knownName ?? ruleTitles[0] ?? entry.techniqueId;
        const confirmationLabel =
          entry.hasSigma && entry.hasAi
            ? "Confirmed by Sigma + AI"
            : entry.hasSigma
              ? "Confirmed by Sigma Rule"
              : "Detected by AI Agent";

        return {
          techniqueId: entry.techniqueId,
          name,
          tactics,
          primaryTactic: tactics[0] ?? "Unmapped",
          hosts: [...entry.hosts],
          ruleTitles,
          alerts: entry.alerts.sort(
            (a, b) =>
              (timestampMs(b.timestamp) ?? 0) - (timestampMs(a.timestamp) ?? 0)
          ),
          highestSeverity: entry.highestSeverity,
          lastSeenMs: entry.lastSeenMs,
          confirmationLabel,
        };
      })
      .sort(
        (a, b) =>
          severityRank(a.highestSeverity) - severityRank(b.highestSeverity) ||
          b.alerts.length - a.alerts.length ||
          (b.lastSeenMs ?? 0) - (a.lastSeenMs ?? 0)
      );
  }, [alerts]);

  const tacticOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tech of techniques) {
      for (const tactic of tech.tactics.length ? tech.tactics : [tech.primaryTactic]) {
        counts.set(tactic, (counts.get(tactic) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [techniques]);

  const filteredTechniques = useMemo(() => {
    const q = search.trim().toLowerCase();
    return techniques.filter((tech) => {
      if (
        selectedTactic !== "All" &&
        !tech.tactics.includes(selectedTactic) &&
        tech.primaryTactic !== selectedTactic
      ) {
        return false;
      }
      if (!q) return true;
      return (
        tech.techniqueId.toLowerCase().includes(q) ||
        tech.name.toLowerCase().includes(q) ||
        tech.primaryTactic.toLowerCase().includes(q) ||
        tech.tactics.some((t) => t.toLowerCase().includes(q)) ||
        tech.hosts.some((h) => h.toLowerCase().includes(q)) ||
        tech.ruleTitles.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [techniques, selectedTactic, search]);

  const summaryStats = useMemo(() => {
    const uniqueHosts = new Set<string>();
    const uniqueTactics = new Set<string>();
    let mappedAlertCount = 0;
    let criticalOrHigh = 0;

    for (const tech of techniques) {
      tech.hosts.forEach((h) => uniqueHosts.add(h));
      tech.tactics.forEach((t) => uniqueTactics.add(t));
      mappedAlertCount += tech.alerts.length;
      if (tech.highestSeverity === "critical" || tech.highestSeverity === "high") {
        criticalOrHigh += 1;
      }
    }

    return {
      techniqueCount: techniques.length,
      tacticCount: uniqueTactics.size,
      hostCount: uniqueHosts.size,
      mappedAlertCount,
      criticalOrHigh,
    };
  }, [techniques]);

  const toggleExpand = (techniqueId: string) => {
    setExpandedIds((prev) => ({ ...prev, [techniqueId]: !prev[techniqueId] }));
  };

  return (
    <AppShell globalSearch={search} onGlobalSearchChange={setSearch}>
      <div className="flex flex-col gap-[18px]">
        <PageHeader
          title="MITRE ATT&CK"
          subtitle="Technique coverage mapped to hosts, last validation, evidence volume, and status descriptions."
        />

        {/* Top Summary Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] px-4 py-3.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--text-secondary)]">
              <span>Detected techniques</span>
              <ShieldAlert className="size-4 text-[var(--primary)]" />
            </div>
            <div className="text-[24px] leading-[34px] font-bold text-[var(--text-primary)] tabular-nums">
              {summaryStats.techniqueCount}
            </div>
            <div className="text-[12px] text-[var(--text-secondary)]">
              {summaryStats.criticalOrHigh} critical or high severity
            </div>
          </div>

          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] px-4 py-3.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--text-secondary)]">
              <span>Active tactics</span>
              <Layers className="size-4 text-[var(--secondary)]" />
            </div>
            <div className="text-[24px] leading-[34px] font-bold text-[var(--text-primary)] tabular-nums">
              {summaryStats.tacticCount}
            </div>
            <div className="text-[12px] text-[var(--text-secondary)]">
              Mapped across ATT&amp;CK matrix
            </div>
          </div>

          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] px-4 py-3.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--text-secondary)]">
              <span>Affected hosts</span>
              <Server className="size-4 text-[var(--high)]" />
            </div>
            <div className="text-[24px] leading-[34px] font-bold text-[var(--text-primary)] tabular-nums">
              {summaryStats.hostCount}
            </div>
            <div className="text-[12px] text-[var(--text-secondary)]">
              Monitored endpoints with hits
            </div>
          </div>

          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] px-4 py-3.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--text-secondary)]">
              <span>Mapped evidence</span>
              <Activity className="size-4 text-[var(--low)]" />
            </div>
            <div className="text-[24px] leading-[34px] font-bold text-[var(--text-primary)] tabular-nums">
              {summaryStats.mappedAlertCount}
            </div>
            <div className="text-[12px] text-[var(--text-secondary)]">
              Correlated Sigma &amp; AI logs
            </div>
          </div>
        </div>

        {/* Filter Bar: Tactic Pills + Search */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedTactic("All")}
              className={`h-[32px] px-3 rounded-[8px] text-[12px] font-semibold border transition-colors cursor-pointer ${
                selectedTactic === "All"
                  ? "bg-[var(--surface-elevated)] border-[var(--primary)] text-[var(--primary)]"
                  : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              All ({techniques.length})
            </button>
            {tacticOptions.map(([tactic, count]) => (
              <button
                key={tactic}
                type="button"
                onClick={() => setSelectedTactic(tactic)}
                className={`h-[32px] px-3 rounded-[8px] text-[12px] font-semibold border transition-colors cursor-pointer ${
                  selectedTactic === tactic
                    ? "bg-[var(--surface-elevated)] border-[var(--primary)] text-[var(--primary)]"
                    : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {tactic} ({count})
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-[290px] shrink-0">
            <Search className="size-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter technique ID, tactic, host..."
              className="w-full h-[36px] pl-9 pr-3 rounded-[9px] bg-[var(--input-background)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none text-[12px] text-[var(--input-text)] placeholder:text-[var(--text-secondary)]"
            />
          </div>
        </div>

        {/* Technique List Card — Figma 7:1631 (Dark) & 7:529 (Light) */}
        <section className="bg-[var(--surface)] border border-[var(--border)] rounded-[12px] p-4 shadow-[0_12px_20px_var(--shadow-color)]">
          {alertsQuery.isLoading ? (
            <div className="flex flex-col gap-[9px]">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-[58px] rounded-[9px] bg-[var(--surface-elevated)] border border-[var(--border)] animate-pulse"
                />
              ))}
            </div>
          ) : alertsQuery.isError ? (
            <div className="py-10 text-center flex flex-col items-center gap-2">
              <p className="text-[14px] font-semibold text-[var(--critical)]">
                Failed to load MITRE ATT&amp;CK telemetry
              </p>
              <p className="text-[12px] text-[var(--text-secondary)]">
                {alertsQuery.error instanceof Error
                  ? alertsQuery.error.message
                  : "Unable to query /api/logs/alerts."}
              </p>
              <button
                type="button"
                onClick={() => void alertsQuery.refetch()}
                className="mt-2 h-[36px] px-4 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] text-[12px] font-semibold text-[var(--text-primary)] hover:border-[var(--primary)] cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : filteredTechniques.length === 0 ? (
            <div className="py-12 text-center flex flex-col items-center gap-2">
              <ShieldAlert className="size-8 text-[var(--text-secondary)] opacity-60" />
              <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                No MITRE ATT&amp;CK techniques matched
              </p>
              <p className="text-[12px] text-[var(--text-secondary)] max-w-md">
                {techniques.length === 0
                  ? "No Sigma rule detections with MITRE ATT&CK tags have been recorded in the current alert queue."
                  : "Adjust your tactic filter or search query to view detected techniques."}
              </p>
            </div>
          ) : (
            <StaggerList
              key={selectedTactic}
              className="flex flex-col gap-[9px]"
              staggerDelay={0.035}
            >
              {filteredTechniques.map((tech) => {
                const isExpanded = Boolean(expandedIds[tech.techniqueId]);
                const hostSummary =
                  tech.hosts.length <= 2
                    ? tech.hosts.join(", ")
                    : `${tech.hosts.slice(0, 2).join(", ")} +${tech.hosts.length - 2}`;

                return (
                  <StaggerItem key={tech.techniqueId}>
                    <div
                      className={`rounded-[9px] bg-[var(--surface-elevated)] border transition-colors ${
                        isExpanded
                          ? "border-[var(--primary)]"
                          : "border-[var(--border)] hover:border-[var(--primary)]/60"
                      }`}
                    >
                      {/* Main Technique Row */}
                      <button
                        type="button"
                        onClick={() => toggleExpand(tech.techniqueId)}
                        className="w-full text-left p-[10px] min-h-[54px] grid grid-cols-[20px_96px_1fr_auto] md:grid-cols-[20px_104px_1fr_auto_76px_84px] gap-[9px] items-center cursor-pointer"
                      >
                        <span className="text-[var(--text-secondary)] flex items-center justify-center">
                          {isExpanded ? (
                            <ChevronDown className="size-4 text-[var(--primary)]" />
                          ) : (
                            <ChevronRight className="size-4" />
                          )}
                        </span>

                        {/* Col 1: Cousine Bold Monospace Technique ID */}
                        <span className="font-mono font-bold text-[12px] leading-[18px] text-[var(--primary)] tracking-tight">
                          {tech.techniqueId}
                        </span>

                        {/* Col 2: Technique Title + Tactic Badge + Affected Hosts */}
                        <div className="min-w-0 flex flex-col gap-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[12px] leading-[18px] font-bold text-[var(--text-primary)] truncate">
                              {tech.name}
                            </span>
                            <span className="inline-flex items-center h-[20px] px-2 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] text-[10px] font-semibold text-[var(--text-secondary)]">
                              {tech.primaryTactic}
                            </span>
                          </div>
                          <p className="text-[12px] leading-[18px] text-[var(--text-primary)] truncate">
                            Host:{" "}
                            <span className="text-[var(--primary)] font-medium">
                              {hostSummary}
                            </span>{" "}
                            <span className="text-[var(--text-secondary)]">
                              • {tech.confirmationLabel}
                            </span>
                          </p>
                        </div>

                        {/* Highest Severity Badge */}
                        <div className="flex items-center justify-end">
                          <SeverityBadge
                            severity={tech.highestSeverity ?? "info"}
                          />
                        </div>

                        {/* Col 3: Last Seen Timestamp */}
                        <div className="hidden md:flex items-center justify-end gap-1 text-[12px] leading-[18px] text-[var(--text-primary)] tabular-nums">
                          <Clock className="size-3 text-[var(--text-secondary)] shrink-0" />
                          <span>{formatShortTime(tech.lastSeenMs)}</span>
                        </div>

                        {/* Col 4: Evidence Volume */}
                        <div className="hidden md:block text-right text-[12px] leading-[18px] font-bold text-[var(--text-primary)] tabular-nums">
                          {tech.alerts.length}{" "}
                          {tech.alerts.length === 1 ? "log" : "logs"}
                        </div>
                      </button>

                      {/* Expanded Matching Alerts */}
                      <AnimatePresence initial={false}>
                        {isExpanded && (
                          <motion.div
                            key={`${tech.techniqueId}-alerts`}
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{
                              duration: prefersReducedMotion ? 0.01 : 0.22,
                              ease: EASE_OUT_EXPO,
                            }}
                            className="overflow-hidden"
                          >
                            <div className="border-t border-[var(--border)] px-3 py-3 bg-[var(--surface)]/70 rounded-b-[9px]">
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                                  <span className="font-semibold uppercase tracking-wide">
                                    Matching Alerts ({tech.alerts.length})
                                  </span>
                                  {tech.ruleTitles.length > 0 && (
                                    <span>
                                      · Rules: {tech.ruleTitles.slice(0, 3).join(", ")}
                                    </span>
                                  )}
                                </div>
                                <Link
                                  href={`/alerts?mitre=${encodeURIComponent(tech.techniqueId)}`}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--primary)] hover:underline"
                                >
                                  Open in Alerts queue
                                  <ExternalLink className="size-3" />
                                </Link>
                              </div>

                              <div className="flex flex-col gap-1.5">
                                {tech.alerts.slice(0, 12).map((alert) => (
                                  <button
                                    key={alert.id ?? alert.alertId}
                                    type="button"
                                    onClick={() => setActiveAlert(alert)}
                                    className="w-full text-left px-3 py-2 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] hover:border-[var(--primary)] transition-colors grid grid-cols-[90px_auto_1fr_auto_auto] gap-3 items-center cursor-pointer"
                                  >
                                    <span className="font-mono text-[11px] font-bold text-[var(--primary)]">
                                      ALT-{alert.id ?? "—"}
                                    </span>
                                    <SeverityBadge
                                      severity={alert.severity ?? "info"}
                                    />
                                    <div className="min-w-0">
                                      <p className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                                        {alert.title}
                                      </p>
                                      <p className="text-[11px] text-[var(--text-secondary)] truncate">
                                        {eventHost(alert)} · {alert.comm ?? alert.eventName ?? "process"} (PID {alert.processid})
                                      </p>
                                    </div>
                                    <StatusPill status={alert.status} />
                                    <span className="text-[11px] text-[var(--text-secondary)] tabular-nums hidden sm:inline">
                                      {formatTimestamp(alert.timestamp)}
                                    </span>
                                  </button>
                                ))}
                                {tech.alerts.length > 12 && (
                                  <p className="text-[11px] text-[var(--text-secondary)] text-center pt-1">
                                    Showing latest 12 of {tech.alerts.length} alerts.{" "}
                                    <Link
                                      href={`/alerts?mitre=${encodeURIComponent(tech.techniqueId)}`}
                                      className="text-[var(--primary)] font-semibold hover:underline"
                                    >
                                      View all in Alerts
                                    </Link>
                                  </p>
                                )}
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </StaggerItem>
                );
              })}
            </StaggerList>
          )}
        </section>
      </div>

      <AlertDrawer alert={activeAlert} onClose={() => setActiveAlert(null)} />
    </AppShell>
  );
}
