"use client";

import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Eye,
  FileJson,
  FileText,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { MarkdownRenderer } from "@/components/ui/markdown-renderer";
import { ModalBackdrop } from "@/components/ui/motion-primitives";
import { SeverityBadge } from "@/components/ui/severity-badge";
import { StatusPill } from "@/components/ui/status-pill";
import {
  eventHost,
  formatTimestamp,
  getMitreMappings,
  parseAiResult,
  timestampMs,
} from "@/lib/api";
import type {
  Alert,
  LogSummary,
  MobileReport,
  ResourcesSnapshot,
} from "@/lib/types";

export type TimeframeOption = "24h" | "7d" | "30d" | "all";
export type SeverityScope = "all" | "critical_high" | "critical";

export interface LiveSocReport {
  id: string;
  reportKey: string;
  title: string;
  category: string;
  timeframe: string;
  metricBadge: string;
  summary: string;
  generatedAt: string;
  markdown: string;
  jsonPayload: Record<string, unknown>;
}

export interface CustomReport {
  id: string;
  reportKey: string;
  title: string;
  timeframe: TimeframeOption;
  severityScope: SeverityScope;
  notes: string;
  matchedAlerts: number;
  summary: string;
  createdAt: string;
  markdown: string;
  jsonPayload: Record<string, unknown>;
}

export type ReportModalState =
  | { mode: "create" }
  | { mode: "period"; report: MobileReport }
  | { mode: "live"; report: LiveSocReport }
  | { mode: "custom"; report: CustomReport }
  | { mode: "incident"; alert: Alert }
  | null;

interface ReportModalProps {
  state: ReportModalState;
  alerts: Alert[];
  summary?: LogSummary | null;
  onClose: () => void;
  onTogglePeriodChecked?: (report: MobileReport) => void;
  isTogglingChecked?: boolean;
  onCreateCustomReport?: (report: CustomReport) => void;
  onDeleteCustomReport?: (id: string) => void;
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = "text/markdown;charset=utf-8"
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function escapeTableCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

function slugify(value: string, fallback = "cyrexon-soc-report"): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || fallback
  );
}

function topHostsSummary(alerts: Alert[], limit = 6) {
  const hostMap = new Map<
    string,
    { host: string; total: number; open: number; critical: number; high: number }
  >();
  for (const alert of alerts) {
    const host = eventHost(alert);
    const entry = hostMap.get(host) ?? {
      host,
      total: 0,
      open: 0,
      critical: 0,
      high: 0,
    };
    entry.total += 1;
    if (alert.status === "open" || alert.status === "investigating") {
      entry.open += 1;
    }
    if (alert.severity === "critical") entry.critical += 1;
    if (alert.severity === "high") entry.high += 1;
    hostMap.set(host, entry);
  }
  return [...hostMap.values()]
    .sort((a, b) => b.critical - a.critical || b.total - a.total)
    .slice(0, limit);
}

function topMitreSummary(alerts: Alert[], limit = 8) {
  const map = new Map<
    string,
    { tactic: string; technique: string; count: number; ruleTitle: string }
  >();
  for (const alert of alerts) {
    const parsed = parseAiResult(alert);
    const mappings = getMitreMappings(parsed);
    if (mappings.length === 0) {
      if (alert.technique && alert.technique !== "—") {
        const key = `${alert.tactic}|${alert.technique}`;
        const existing = map.get(key) ?? {
          tactic: alert.tactic,
          technique: alert.technique,
          count: 0,
          ruleTitle: alert.title,
        };
        existing.count += 1;
        map.set(key, existing);
      }
      continue;
    }
    for (const m of mappings) {
      const key = `${m.tactic}|${m.technique}`;
      const existing = map.get(key) ?? {
        tactic: m.tactic,
        technique: m.technique,
        count: 0,
        ruleTitle: m.ruleTitle,
      };
      existing.count += 1;
      map.set(key, existing);
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}

export function buildIncidentMarkdown(alert: Alert): string {
  const parsed = parseAiResult(alert);
  const mitre = getMitreMappings(parsed);
  const reportBody =
    parsed?.incident_report?.trim() ||
    parsed?.assessment?.reason ||
    "No AI incident narrative available.";
  const mitreText =
    mitre.length > 0
      ? mitre.map((m) => `\`${m.technique}\` (${m.tactic})`).join(", ")
      : "Unmapped";

  const lines = [
    `# Cyroxen Incident Report — RPT-${alert.id ?? alert.alertId}`,
    "",
    "| Field | Value |",
    "| --- | --- |",
    `| **Alert ID** | \`ALT-${alert.id ?? alert.alertId}\` |`,
    `| **Title** | ${escapeTableCell(alert.title)} |`,
    `| **Severity** | ${(alert.severity ?? "info").toUpperCase()} |`,
    `| **Analyst Status** | \`${alert.status}\` |`,
    `| **Host** | \`${escapeTableCell(eventHost(alert))}\` |`,
    `| **Process** | \`${escapeTableCell(alert.comm ?? alert.eventName ?? "unknown")}\` (PID ${alert.processid}) |`,
    `| **Detected At** | ${formatTimestamp(alert.timestamp)} |`,
    `| **Anomaly Score** | ${alert.score}% |`,
    `| **MITRE ATT&CK** | ${mitreText} |`,
    "",
    "## AI Incident Analysis",
    "",
    reportBody,
    "",
    "## Recommended Actions",
    "",
    `- [${alert.status === "resolved" || alert.status === "false_positive" ? "x" : " "}] Confirm process lineage for PID \`${alert.processid}\` on \`${escapeTableCell(eventHost(alert))}\``,
    `- [${alert.status === "resolved" ? "x" : " "}] Validate containment and update analyst status from \`${alert.status}\``,
    "- [ ] Correlate related telemetry events and archive findings in case management",
    "",
  ];

  return lines.join("\n");
}

export function buildPeriodMarkdown(
  report: MobileReport,
  alerts: Alert[],
  summary?: LogSummary | null
): string {
  const critical = alerts.filter((a) => a.severity === "critical").length;
  const high = alerts.filter((a) => a.severity === "high").length;
  const medium = alerts.filter((a) => a.severity === "medium").length;
  const low = alerts.filter((a) => a.severity === "low").length;
  const open = alerts.filter(
    (a) => a.status === "open" || a.status === "investigating"
  ).length;
  const resolved = alerts.filter((a) => a.status === "resolved").length;
  const hosts = topHostsSummary(alerts, 5);
  const techniques = topMitreSummary(alerts, 5);

  const hostRows =
    hosts.length > 0
      ? hosts.map(
          (h) =>
            `| \`${escapeTableCell(h.host)}\` | ${h.total} | ${h.open} | ${h.critical} crit / ${h.high} high |`
        )
      : ["| _No affected hosts in current queue_ | 0 | 0 | — |"];

  const techniqueRows =
    techniques.length > 0
      ? techniques.map(
          (t) =>
            `| \`${escapeTableCell(t.technique)}\` | ${escapeTableCell(t.tactic)} | ${t.count} | ${escapeTableCell(t.ruleTitle)} |`
        )
      : ["| — | Unmapped | 0 | No Sigma MITRE mappings recorded |"];

  return [
    `# ${report.title}`,
    "",
    "| Field | Value |",
    "| --- | --- |",
    `| **Report Key** | \`${report.reportKey}\` |`,
    `| **Source** | Backend Sync (\`/api/mobile/reports\`) |`,
    `| **Reporting Window** | ${escapeTableCell(report.range)} |`,
    `| **Reported Alerts** | ${report.alerts} |`,
    `| **Review Status** | ${report.isChecked ? `Reviewed${report.checkedBy ? ` by ${escapeTableCell(report.checkedBy)}` : ""}` : "Pending analyst review"} |`,
    report.checkedAt
      ? `| **Reviewed At** | ${formatTimestamp(report.checkedAt)} |`
      : "| **Reviewed At** | Not yet signed off |",
    "",
    "## Executive Summary",
    "",
    `Scheduled Cyroxen SOC digest covering **${report.range}** with **${report.alerts}** correlated ${report.alerts === 1 ? "alert" : "alerts"}. Across the active detection queue, **${critical}** critical and **${high}** high severity alerts are currently tracked${summary ? ` out of **${summary.total.toLocaleString()}** total ingested events` : ""}.`,
    "",
    "## Key Findings",
    "",
    `- **Severity Distribution**: ${critical} Critical, ${high} High, ${medium} Medium, ${low} Low`,
    `- **Triage Posture**: ${open} open/investigating vs. ${resolved} resolved alerts`,
    `- **Monitored Endpoints Impacted**: ${hosts.length} active ${hosts.length === 1 ? "host" : "hosts"} in top queue`,
    `- **Sign-Off State**: ${report.isChecked ? "Verified and signed off by SOC analyst" : "Awaiting analyst verification"}`,
    "",
    "## Top Affected Hosts",
    "",
    "| Host | Total Alerts | Open | Critical / High |",
    "| --- | ---: | ---: | --- |",
    ...hostRows,
    "",
    "## Top MITRE ATT&CK Techniques",
    "",
    "| Technique | Tactic | Detections | Detection Rule |",
    "| --- | --- | ---: | --- |",
    ...techniqueRows,
    "",
    "## Recommended Actions",
    "",
    `- [${report.isChecked ? "x" : " "}] Complete SOC analyst sign-off for \`${report.reportKey}\``,
    `- [${critical === 0 ? "x" : " "}] Triage and contain all ${critical} critical severity detections`,
    "- [ ] Review recurring host anomalies and tune noisy detection rules",
    "- [ ] Export and archive Markdown digest for compliance retention",
    "",
  ].join("\n");
}

export function buildLiveSocReports({
  alerts,
  summary,
  resources,
}: {
  alerts: Alert[];
  summary?: LogSummary | null;
  resources?: ResourcesSnapshot | null;
}): LiveSocReport[] {
  const generatedAt = new Date().toISOString();
  const formattedNow = formatTimestamp(generatedAt);

  const totalAlerts = summary?.alerts ?? alerts.length;
  const openAlerts =
    summary?.openAlerts ??
    alerts.filter((a) => a.status === "open" || a.status === "investigating")
      .length;
  const resolvedAlerts = alerts.filter(
    (a) => a.status === "resolved" || a.status === "false_positive"
  ).length;
  const resolutionRate =
    alerts.length > 0 ? Math.round((resolvedAlerts / alerts.length) * 100) : 0;

  const criticalAlerts = alerts.filter((a) => a.severity === "critical");
  const highAlerts = alerts.filter((a) => a.severity === "high");
  const critHighAlerts = [...criticalAlerts, ...highAlerts];
  const openCritHigh = critHighAlerts.filter(
    (a) => a.status === "open" || a.status === "investigating"
  );

  const hosts = topHostsSummary(alerts, 6);
  const uniqueHostsCount = new Set(alerts.map((a) => eventHost(a))).size;
  const mitreRows = topMitreSummary(alerts, 8);
  const uniqueTacticsCount = new Set(mitreRows.map((m) => m.tactic)).size;

  // 1. Executive Threat Posture Brief
  const postureMarkdown = [
    "# Executive Threat Posture Brief",
    "",
    "| Field | Value |",
    "| --- | --- |",
    "| **Report Key** | `LIVE-POSTURE` |",
    "| **Source** | Live Report (`/api/logs/summary`, `/api/logs/alerts`) |",
    `| **Generated** | ${formattedNow} |`,
    `| **Total Ingested Events** | ${(summary?.total ?? 0).toLocaleString()} |`,
    `| **Events Today** | ${(summary?.today ?? 0).toLocaleString()} |`,
    `| **Open vs. Resolved** | ${openAlerts} open / ${resolvedAlerts} resolved (${resolutionRate}% closure) |`,
    "",
    "## Executive Summary",
    "",
    `Cyroxen telemetry has ingested **${(summary?.total ?? 0).toLocaleString()}** events (**${(summary?.today ?? 0).toLocaleString()}** today) with **${totalAlerts}** security alerts correlated across **${uniqueHostsCount}** endpoints. Currently **${openAlerts}** alerts remain open for triage, with an overall resolution rate of **${resolutionRate}%**.`,
    "",
    "## Key Findings",
    "",
    `- **Critical & High Exposure**: ${criticalAlerts.length} critical and ${highAlerts.length} high severity detections in the active queue`,
    `- **Queue Closure Ratio**: ${resolvedAlerts} resolved or cleared out of ${alerts.length} loaded alerts (${resolutionRate}%)`,
    `- **Endpoint Footprint**: ${uniqueHostsCount} distinct hosts generated alert telemetry`,
    `- **Top Targeted Host**: ${hosts[0] ? `\`${hosts[0].host}\` (${hosts[0].total} alerts, ${hosts[0].open} open)` : "No active host alerts"}`,
    "",
    "## Top Affected Hosts",
    "",
    "| Host | Total Alerts | Open | Critical / High |",
    "| --- | ---: | ---: | --- |",
    ...(hosts.length > 0
      ? hosts.map(
          (h) =>
            `| \`${escapeTableCell(h.host)}\` | ${h.total} | ${h.open} | ${h.critical} crit / ${h.high} high |`
        )
      : ["| _No hosts currently reporting alerts_ | 0 | 0 | — |"]),
    "",
    "## Recommended Actions",
    "",
    `- [${openCritHigh.length === 0 ? "x" : " "}] Prioritize containment for ${openCritHigh.length} open critical/high detections`,
    "- [ ] Review hosts with repeated alerts for potential persistence mechanisms",
    "- [ ] Share executive closure metrics with SOC leadership during shift handoff",
    "",
  ].join("\n");

  // 2. Critical & High Severity Triage Digest
  const severityMarkdown = [
    "# Critical & High Severity Triage Digest",
    "",
    "| Field | Value |",
    "| --- | --- |",
    "| **Report Key** | `LIVE-SEVERITY` |",
    "| **Source** | Live Report (`/api/logs/alerts`) |",
    `| **Generated** | ${formattedNow} |`,
    `| **Critical Alerts** | ${criticalAlerts.length} |`,
    `| **High Alerts** | ${highAlerts.length} |`,
    `| **Open Priority Queue** | ${openCritHigh.length} |`,
    "",
    "## Executive Summary",
    "",
    `There are **${critHighAlerts.length}** Critical and High severity detections in the current alert feed (**${criticalAlerts.length}** Critical, **${highAlerts.length}** High), of which **${openCritHigh.length}** remain open or under active investigation.`,
    "",
    "## Key Findings",
    "",
    `- **Immediate Escalation Required**: ${criticalAlerts.filter((a) => a.status === "open").length} unacknowledged critical alerts`,
    `- **Active Investigations**: ${critHighAlerts.filter((a) => a.status === "investigating").length} priority alerts currently being investigated`,
    `- **Average Anomaly Score (Crit/High)**: ${critHighAlerts.length > 0 ? Math.round(critHighAlerts.reduce((acc, a) => acc + a.score, 0) / critHighAlerts.length) : 0}%`,
    `- **Primary Impacted Host**: ${topHostsSummary(critHighAlerts, 1)[0]?.host ? `\`${topHostsSummary(critHighAlerts, 1)[0].host}\`` : "None"}`,
    "",
    "## Priority Detections Queue",
    "",
    "| Alert ID | Severity | Title | Host | Status |",
    "| --- | --- | --- | --- | --- |",
    ...(critHighAlerts.length > 0
      ? critHighAlerts
          .slice(0, 12)
          .map(
            (a) =>
              `| \`ALT-${a.id ?? a.alertId}\` | **${(a.severity ?? "high").toUpperCase()}** | ${escapeTableCell(a.title)} | \`${escapeTableCell(eventHost(a))}\` | \`${a.status}\` |`
          )
      : ["| — | — | No critical or high alerts in queue | — | — |"]),
    "",
    "## Recommended Actions",
    "",
    `- [${criticalAlerts.filter((a) => a.status === "open").length === 0 ? "x" : " "}] Assign Tier-2 analysts to all open critical detections`,
    "- [ ] Quarantine confirmed malicious processes via Threat Containment",
    "- [ ] Verify AI incident narratives and attach remediation notes before closing",
    "",
  ].join("\n");

  // 3. MITRE ATT&CK Coverage & Tactics Matrix
  const mappedAlertCount = alerts.filter(
    (a) => a.technique && a.technique !== "—"
  ).length;
  const mitreCoveragePct =
    alerts.length > 0 ? Math.round((mappedAlertCount / alerts.length) * 100) : 0;

  const mitreMarkdown = [
    "# MITRE ATT&CK Coverage & Tactics Matrix",
    "",
    "| Field | Value |",
    "| --- | --- |",
    "| **Report Key** | `LIVE-MITRE` |",
    "| **Source** | Live Report (`/api/logs/alerts` Sigma tags) |",
    `| **Generated** | ${formattedNow} |`,
    `| **Observed Tactics** | ${uniqueTacticsCount} |`,
    `| **Observed Techniques** | ${mitreRows.length} |`,
    `| **MITRE Mapping Coverage** | ${mitreCoveragePct}% (${mappedAlertCount}/${alerts.length} alerts) |`,
    "",
    "## Executive Summary",
    "",
    `Live Sigma correlation mapped **${mappedAlertCount}** detections (**${mitreCoveragePct}%** of the alert queue) across **${uniqueTacticsCount}** MITRE ATT&CK tactics and **${mitreRows.length}** distinct techniques.`,
    "",
    "## Key Findings",
    "",
    `- **Most Frequent Technique**: ${mitreRows[0] ? `\`${mitreRows[0].technique}\` (${mitreRows[0].tactic}) with ${mitreRows[0].count} detections` : "No mapped techniques yet"}`,
    `- **Unmapped Model Alerts**: ${alerts.length - mappedAlertCount} detections without explicit MITRE rule tags`,
    `- **Coverage Breadth**: ${uniqueTacticsCount} adversary kill-chain stages currently represented`,
    "",
    "## Observed Tactics & Techniques",
    "",
    "| Technique | Tactic | Detections | Representative Rule |",
    "| --- | --- | ---: | --- |",
    ...(mitreRows.length > 0
      ? mitreRows.map(
          (m) =>
            `| \`${escapeTableCell(m.technique)}\` | ${escapeTableCell(m.tactic)} | ${m.count} | ${escapeTableCell(m.ruleTitle)} |`
        )
      : ["| — | Unmapped | 0 | No MITRE ATT&CK mappings detected |"]),
    "",
    "## Recommended Actions",
    "",
    "- [ ] Review top adversary techniques and validate endpoint prevention controls",
    "- [ ] Author or enrich Sigma tags for high-scoring unmapped anomaly alerts",
    "- [ ] Run tabletop purple-team validation against top observed tactics",
    "",
  ].join("\n");

  // 4. Endpoint & SIEM Infrastructure Health
  const metrics = resources?.metrics ?? [];
  const highUtilMetrics = metrics.filter((m) => m.ratio >= 0.8);
  const infraMarkdown = [
    "# Endpoint & SIEM Infrastructure Health",
    "",
    "| Field | Value |",
    "| --- | --- |",
    "| **Report Key** | `LIVE-INFRA` |",
    "| **Source** | Live Report (`/api/mobile/resources`) |",
    `| **Generated** | ${formattedNow} |`,
    `| **Operational Services** | ${resources?.operationalServices ?? 0} |`,
    `| **Monitored Resources** | ${resources?.monitoredResources ?? metrics.length} |`,
    `| **Active Reporting Hosts** | ${uniqueHostsCount} |`,
    "",
    "## Executive Summary",
    "",
    `SIEM telemetry reports **${resources?.operationalServices ?? 0}** operational services across **${resources?.monitoredResources ?? metrics.length}** monitored resource pools, alongside **${uniqueHostsCount}** active endpoints emitting security alerts.${highUtilMetrics.length > 0 ? ` **${highUtilMetrics.length}** resource metric(s) are currently above 80% utilization.` : " All infrastructure utilization metrics are within healthy operating thresholds."}`,
    "",
    "## Key Findings",
    "",
    `- **Service Availability**: ${resources?.operationalServices ?? 0} core SIEM services operational`,
    `- **Capacity Warnings (>= 80%)**: ${highUtilMetrics.length > 0 ? highUtilMetrics.map((m) => `${m.title} (${m.value})`).join(", ") : "None"}`,
    `- **Active Alerting Endpoints**: ${uniqueHostsCount} distinct hosts observed in recent alerts`,
    "",
    "## Infrastructure Telemetry Metrics",
    "",
    "| Resource | Current Value | Utilization | Detail |",
    "| --- | --- | ---: | --- |",
    ...(metrics.length > 0
      ? metrics.map(
          (m) =>
            `| **${escapeTableCell(m.title)}** | \`${escapeTableCell(m.value)}\` | ${Math.round(m.ratio * 100)}% | ${escapeTableCell(m.detail)} |`
        )
      : ["| _Telemetry pending_ | — | 0% | Waiting for `/api/mobile/resources` snapshot |"]),
    "",
    "## Recommended Actions",
    "",
    `- [${highUtilMetrics.length === 0 ? "x" : " "}] Investigate and relieve resource pools exceeding 80% utilization`,
    "- [ ] Verify Tracee agent heartbeats on all monitored Linux endpoints",
    "- [ ] Confirm ingestion pipeline latency stays below SLA during peak load",
    "",
  ].join("\n");

  // 5. Anomaly Detection & Sigma Rule Efficacy
  let ruleBackedCount = 0;
  let modelOnlyCount = 0;
  let falsePositiveCount = 0;
  let scoreSum = 0;
  const ruleCounter = new Map<
    string,
    { title: string; count: number; severity: string; technique: string }
  >();

  for (const alert of alerts) {
    const parsed = parseAiResult(alert);
    const hasRule =
      parsed?.assessment?.kind === "rule_alert" ||
      (parsed?.rule_matches?.length ?? 0) > 0;
    if (hasRule) {
      ruleBackedCount += 1;
      const ruleTitle = parsed?.rule_matches?.[0]?.title ?? alert.title;
      const entry = ruleCounter.get(ruleTitle) ?? {
        title: ruleTitle,
        count: 0,
        severity: (alert.severity ?? "info").toUpperCase(),
        technique: alert.technique,
      };
      entry.count += 1;
      ruleCounter.set(ruleTitle, entry);
    } else {
      modelOnlyCount += 1;
    }
    if (alert.status === "false_positive") falsePositiveCount += 1;
    scoreSum += alert.score;
  }

  const ruleBackedPct =
    alerts.length > 0 ? Math.round((ruleBackedCount / alerts.length) * 100) : 0;
  const modelOnlyPct =
    alerts.length > 0 ? Math.round((modelOnlyCount / alerts.length) * 100) : 0;
  const fpRate =
    alerts.length > 0
      ? Math.round((falsePositiveCount / alerts.length) * 100)
      : 0;
  const avgScore =
    alerts.length > 0 ? Math.round(scoreSum / alerts.length) : 0;
  const topRules = [...ruleCounter.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const efficacyMarkdown = [
    "# Anomaly Detection & Sigma Rule Efficacy",
    "",
    "| Field | Value |",
    "| --- | --- |",
    "| **Report Key** | `LIVE-EFFICACY` |",
    "| **Source** | Live Report (`/api/logs/alerts` AI & Sigma engine) |",
    `| **Generated** | ${formattedNow} |`,
    `| **Rule-Backed Alerts** | ${ruleBackedCount} (${ruleBackedPct}%) |`,
    `| **Model-Only Alerts** | ${modelOnlyCount} (${modelOnlyPct}%) |`,
    `| **False Positive Rate** | ${fpRate}% (${falsePositiveCount}/${alerts.length}) |`,
    `| **Mean Anomaly Score** | ${avgScore}% |`,
    "",
    "## Executive Summary",
    "",
    `Across **${alerts.length}** analyzed alerts, **${ruleBackedCount}** (**${ruleBackedPct}%**) matched deterministic Sigma rules while **${modelOnlyCount}** (**${modelOnlyPct}%**) were surfaced solely by the AI anomaly detection model. The current false positive rate stands at **${fpRate}%** with a mean anomaly confidence score of **${avgScore}%**.`,
    "",
    "## Key Findings",
    "",
    `- **Detection Split**: ${ruleBackedPct}% Sigma rule-backed vs. ${modelOnlyPct}% anomaly-model-only`,
    `- **Signal-to-Noise Quality**: ${falsePositiveCount} false positives recorded (${fpRate}% FP rate)`,
    `- **Top Firing Rule**: ${topRules[0] ? `**${topRules[0].title}** (${topRules[0].count} hits)` : "No Sigma rule matches recorded"}`,
    "",
    "## Top Firing Sigma Detection Rules",
    "",
    "| Rule Title | Hits | Severity | Technique |",
    "| --- | ---: | --- | --- |",
    ...(topRules.length > 0
      ? topRules.map(
          (r) =>
            `| ${escapeTableCell(r.title)} | ${r.count} | **${r.severity}** | \`${escapeTableCell(r.technique)}\` |`
        )
      : ["| _No Sigma rules fired in current window_ | 0 | — | — |"]),
    "",
    "## Recommended Actions",
    "",
    "- [ ] Promote recurring high-confidence model-only anomalies into deterministic Sigma rules",
    `- [${fpRate <= 10 ? "x" : " "}] Keep false positive rate below 10% by tuning noisy process exclusions`,
    "- [ ] Audit top firing rules weekly against confirmed incident outcomes",
    "",
  ].join("\n");

  return [
    {
      id: "live-posture",
      reportKey: "LIVE-POSTURE",
      title: "Executive Threat Posture Brief",
      category: "Executive",
      timeframe: "Live snapshot",
      metricBadge: `${openAlerts} open · ${resolutionRate}% resolved`,
      summary: `${(summary?.total ?? 0).toLocaleString()} ingested events, ${totalAlerts} total alerts, and ${resolutionRate}% closure ratio across ${uniqueHostsCount} hosts.`,
      generatedAt,
      markdown: postureMarkdown,
      jsonPayload: {
        reportKey: "LIVE-POSTURE",
        generatedAt,
        summary,
        openAlerts,
        resolvedAlerts,
        resolutionRate,
        uniqueHostsCount,
        topHosts: hosts,
      },
    },
    {
      id: "live-severity",
      reportKey: "LIVE-SEVERITY",
      title: "Critical & High Severity Triage Digest",
      category: "Triage",
      timeframe: "Active queue",
      metricBadge: `${criticalAlerts.length} crit · ${highAlerts.length} high`,
      summary: `${critHighAlerts.length} priority detections (${openCritHigh.length} awaiting containment) ranked by severity and host exposure.`,
      generatedAt,
      markdown: severityMarkdown,
      jsonPayload: {
        reportKey: "LIVE-SEVERITY",
        generatedAt,
        critical: criticalAlerts.length,
        high: highAlerts.length,
        openPriority: openCritHigh.length,
        topAlerts: critHighAlerts.slice(0, 25).map((a) => ({
          id: a.id ?? a.alertId,
          title: a.title,
          severity: a.severity,
          host: eventHost(a),
          status: a.status,
        })),
      },
    },
    {
      id: "live-mitre",
      reportKey: "LIVE-MITRE",
      title: "MITRE ATT&CK Coverage & Tactics Matrix",
      category: "Threat Intel",
      timeframe: "Live mapping",
      metricBadge: `${uniqueTacticsCount} tactics · ${mitreRows.length} techniques`,
      summary: `${mitreCoveragePct}% of alerts mapped to MITRE ATT&CK kill-chain tactics${mitreRows[0] ? `, led by ${mitreRows[0].technique} (${mitreRows[0].tactic})` : ""}.`,
      generatedAt,
      markdown: mitreMarkdown,
      jsonPayload: {
        reportKey: "LIVE-MITRE",
        generatedAt,
        uniqueTacticsCount,
        mappedAlertCount,
        mitreCoveragePct,
        techniques: mitreRows,
      },
    },
    {
      id: "live-infra",
      reportKey: "LIVE-INFRA",
      title: "Endpoint & SIEM Infrastructure Health",
      category: "Infrastructure",
      timeframe: "Real-time",
      metricBadge: `${resources?.operationalServices ?? 0} services · ${uniqueHostsCount} hosts`,
      summary: `Live CPU, memory, storage, and network utilization across ${resources?.monitoredResources ?? metrics.length} SIEM resource pools and ${uniqueHostsCount} endpoints.`,
      generatedAt,
      markdown: infraMarkdown,
      jsonPayload: {
        reportKey: "LIVE-INFRA",
        generatedAt,
        resources: resources ?? null,
        activeReportingHosts: uniqueHostsCount,
      },
    },
    {
      id: "live-efficacy",
      reportKey: "LIVE-EFFICACY",
      title: "Anomaly Detection & Sigma Rule Efficacy",
      category: "Detection Eng",
      timeframe: "Live engine",
      metricBadge: `${ruleBackedPct}% rule · ${modelOnlyPct}% model`,
      summary: `${ruleBackedCount} Sigma rule-backed alerts vs. ${modelOnlyCount} anomaly-model-only alerts with ${avgScore}% mean score and ${fpRate}% FP rate.`,
      generatedAt,
      markdown: efficacyMarkdown,
      jsonPayload: {
        reportKey: "LIVE-EFFICACY",
        generatedAt,
        ruleBackedCount,
        modelOnlyCount,
        falsePositiveCount,
        fpRate,
        avgScore,
        topRules,
      },
    },
  ];
}

function buildCustomReportPayload({
  title,
  timeframe,
  severityScope,
  notes,
  scopedAlerts,
}: {
  title: string;
  timeframe: TimeframeOption;
  severityScope: SeverityScope;
  notes: string;
  scopedAlerts: Alert[];
}): CustomReport {
  const cleanTitle = title.trim() || "SOC Executive Security Summary";
  const createdAt = new Date().toISOString();
  const id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const reportKey = `CUST-${String(Date.now()).slice(-4)}`;

  const critical = scopedAlerts.filter((a) => a.severity === "critical").length;
  const high = scopedAlerts.filter((a) => a.severity === "high").length;
  const medium = scopedAlerts.filter((a) => a.severity === "medium").length;
  const low = scopedAlerts.filter((a) => a.severity === "low").length;
  const open = scopedAlerts.filter(
    (a) => a.status === "open" || a.status === "investigating"
  ).length;
  const hosts = topHostsSummary(scopedAlerts, 6);
  const techniques = topMitreSummary(scopedAlerts, 6);

  const scopeLabel =
    severityScope === "critical"
      ? "Critical only"
      : severityScope === "critical_high"
        ? "Critical & High"
        : "All severities";
  const timeframeLabel =
    timeframe === "24h"
      ? "Last 24 hours"
      : timeframe === "7d"
        ? "Last 7 days"
        : timeframe === "30d"
          ? "Last 30 days"
          : "All available alerts";

  const markdown = [
    `# ${cleanTitle}`,
    "",
    "| Field | Value |",
    "| --- | --- |",
    `| **Report Key** | \`${reportKey}\` |`,
    "| **Source** | Custom Analyst Report |",
    `| **Generated** | ${formatTimestamp(createdAt)} |`,
    `| **Timeframe** | ${timeframeLabel} |`,
    `| **Severity Scope** | ${scopeLabel} |`,
    `| **Matched Alerts** | ${scopedAlerts.length} |`,
    `| **Affected Hosts** | ${hosts.length} |`,
    "",
    "## Executive Summary",
    "",
    `Custom SOC brief compiled for **${timeframeLabel}** (${scopeLabel}), capturing **${scopedAlerts.length}** matching ${scopedAlerts.length === 1 ? "detection" : "detections"} (**${critical}** critical, **${high}** high, **${open}** open).`,
    ...(notes.trim() ? ["", "### Analyst Notes", "", notes.trim()] : []),
    "",
    "## Key Findings",
    "",
    `- **Severity Breakdown**: ${critical} Critical, ${high} High, ${medium} Medium, ${low} Low`,
    `- **Open Detections**: ${open} alerts requiring ongoing triage`,
    `- **Observed MITRE Techniques**: ${techniques.length > 0 ? techniques.map((t) => `\`${t.technique}\``).join(", ") : "None mapped"}`,
    "",
    "## Top Affected Hosts & Detections",
    "",
    "| Alert ID | Severity | Title | Host | Technique | Status |",
    "| --- | --- | --- | --- | --- | --- |",
    ...(scopedAlerts.length > 0
      ? scopedAlerts
          .slice(0, 25)
          .map(
            (a) =>
              `| \`ALT-${a.id ?? a.alertId}\` | **${(a.severity ?? "info").toUpperCase()}** | ${escapeTableCell(a.title)} | \`${escapeTableCell(eventHost(a))}\` | \`${escapeTableCell(a.technique)}\` | \`${a.status}\` |`
          )
      : ["| — | — | No alerts matched the selected filters | — | — | — |"]),
    "",
    "## Recommended Actions",
    "",
    `- [${open === 0 ? "x" : " "}] Review and resolve all ${open} open detections in this brief`,
    "- [ ] Cross-check affected hosts for lateral movement indicators",
    "- [ ] Distribute finalized brief to incident response stakeholders",
    "",
  ].join("\n");

  const jsonPayload: Record<string, unknown> = {
    id,
    reportKey,
    title: cleanTitle,
    generatedAt: createdAt,
    timeframe,
    severityScope,
    analystNotes: notes.trim() || null,
    summary: {
      matchedAlerts: scopedAlerts.length,
      critical,
      high,
      medium,
      low,
      open,
    },
    alerts: scopedAlerts.slice(0, 200).map((a) => ({
      id: a.id ?? a.alertId,
      title: a.title,
      severity: a.severity,
      status: a.status,
      host: eventHost(a),
      technique: a.technique,
      tactic: a.tactic,
      timestamp: formatTimestamp(a.timestamp),
    })),
  };

  return {
    id,
    reportKey,
    title: cleanTitle,
    timeframe,
    severityScope,
    notes: notes.trim(),
    matchedAlerts: scopedAlerts.length,
    summary: `${scopedAlerts.length} ${scopedAlerts.length === 1 ? "alert" : "alerts"} (${critical} crit, ${high} high) · ${timeframeLabel} · ${scopeLabel}`,
    createdAt,
    markdown,
    jsonPayload,
  };
}

export function ReportModal({
  state,
  alerts,
  summary,
  onClose,
  onTogglePeriodChecked,
  isTogglingChecked = false,
  onCreateCustomReport,
  onDeleteCustomReport,
}: ReportModalProps) {
  const [title, setTitle] = useState("SOC Executive Security Summary");
  const [timeframe, setTimeframe] = useState<TimeframeOption>("24h");
  const [severityScope, setSeverityScope] =
    useState<SeverityScope>("critical_high");
  const [notes, setNotes] = useState("");
  const [viewMode, setViewMode] = useState<"formatted" | "raw">("formatted");
  const [createTab, setCreateTab] = useState<"form" | "preview">("form");
  const [referenceNow] = useState(() => Date.now());

  const scopedAlerts = useMemo(() => {
    const cutoffMs =
      timeframe === "24h"
        ? referenceNow - 24 * 60 * 60 * 1000
        : timeframe === "7d"
          ? referenceNow - 7 * 24 * 60 * 60 * 1000
          : timeframe === "30d"
            ? referenceNow - 30 * 24 * 60 * 60 * 1000
            : 0;

    return alerts.filter((alert) => {
      const ts = timestampMs(alert.timestamp);
      if (cutoffMs > 0 && ts !== null && ts < cutoffMs) {
        return false;
      }
      if (severityScope === "critical") {
        return alert.severity === "critical";
      }
      if (severityScope === "critical_high") {
        return alert.severity === "critical" || alert.severity === "high";
      }
      return true;
    });
  }, [alerts, timeframe, severityScope, referenceNow]);

  const previewCustomReport = useMemo(
    () =>
      buildCustomReportPayload({
        title,
        timeframe,
        severityScope,
        notes,
        scopedAlerts,
      }),
    [title, timeframe, severityScope, notes, scopedAlerts]
  );

  const activeDocument = useMemo(() => {
    if (!state || state.mode === "create") return null;

    if (state.mode === "period") {
      const md = buildPeriodMarkdown(state.report, alerts, summary);
      return {
        filenameBase: slugify(state.report.reportKey, "period-report"),
        markdown: md,
        json: {
          source: "backend",
          report: state.report,
          queueSnapshot: {
            totalLoadedAlerts: alerts.length,
            critical: alerts.filter((a) => a.severity === "critical").length,
            high: alerts.filter((a) => a.severity === "high").length,
            open: alerts.filter(
              (a) => a.status === "open" || a.status === "investigating"
            ).length,
          },
        },
      };
    }

    if (state.mode === "live") {
      return {
        filenameBase: slugify(state.report.reportKey, "live-soc-report"),
        markdown: state.report.markdown,
        json: state.report.jsonPayload,
      };
    }

    if (state.mode === "custom") {
      return {
        filenameBase: slugify(state.report.title, state.report.reportKey),
        markdown: state.report.markdown,
        json: state.report.jsonPayload,
      };
    }

    const md = buildIncidentMarkdown(state.alert);
    const parsed = parseAiResult(state.alert);
    return {
      filenameBase: `RPT-${state.alert.id ?? state.alert.alertId}`,
      markdown: md,
      json: {
        reportId: `RPT-${state.alert.id ?? state.alert.alertId}`,
        alertId: state.alert.id ?? state.alert.alertId,
        title: state.alert.title,
        severity: state.alert.severity,
        status: state.alert.status,
        host: eventHost(state.alert),
        timestamp: formatTimestamp(state.alert.timestamp),
        mitre: getMitreMappings(parsed),
        incidentReport: parsed?.incident_report ?? null,
      },
    };
  }, [state, alerts, summary]);

  const handleSaveCustom = (exportFormat?: "md" | "json") => {
    const created = buildCustomReportPayload({
      title,
      timeframe,
      severityScope,
      notes,
      scopedAlerts,
    });

    onCreateCustomReport?.(created);

    const cleanSlug = slugify(created.title, created.reportKey.toLowerCase());
    if (exportFormat === "json") {
      downloadTextFile(
        `${cleanSlug}.json`,
        JSON.stringify(created.jsonPayload, null, 2),
        "application/json;charset=utf-8"
      );
      toast.success(`Saved report & downloaded ${cleanSlug}.json`);
    } else if (exportFormat === "md") {
      downloadTextFile(`${cleanSlug}.md`, created.markdown);
      toast.success(`Saved report & downloaded ${cleanSlug}.md`);
    } else {
      toast.success(`Created "${created.title}" in Custom Reports`);
    }

    setCreateTab("form");
    onClose();
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied Markdown to clipboard");
    } catch {
      toast.error("Unable to access clipboard");
    }
  };

  return (
    <ModalBackdrop isOpen={state !== null} onClose={onClose}>
      {state && (
        <div
          className="w-[min(94vw,800px)] max-h-[88vh] bg-[var(--surface)] border border-[var(--border)] rounded-[12px] flex flex-col overflow-hidden shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Modal Header */}
          <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between gap-3">
            <div className="min-w-0">
              {state.mode === "create" && (
                <>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[var(--primary)]/15 text-[var(--primary)] border border-[var(--primary)]/30">
                      Custom Report
                    </span>
                  </div>
                  <h3 className="text-[18px] leading-[26px] font-bold text-[var(--text-primary)] mt-1">
                    Create SOC Executive Report
                  </h3>
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    Compile live detections into a saved report card with Markdown &amp; JSON export.
                  </p>
                </>
              )}

              {state.mode === "period" && (
                <>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[11px] font-bold text-[var(--primary)]">
                      {state.report.reportKey}
                    </span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-sky-500/15 text-sky-400 border border-sky-500/30">
                      Backend Sync
                    </span>
                  </div>
                  <h3 className="text-[18px] leading-[26px] font-bold text-[var(--text-primary)] mt-1 truncate">
                    {state.report.title}
                  </h3>
                </>
              )}

              {state.mode === "live" && (
                <>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[11px] font-bold text-emerald-400">
                      {state.report.reportKey}
                    </span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                      Live Report
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      {state.report.timeframe}
                    </span>
                  </div>
                  <h3 className="text-[18px] leading-[26px] font-bold text-[var(--text-primary)] mt-1 truncate">
                    {state.report.title}
                  </h3>
                </>
              )}

              {state.mode === "custom" && (
                <>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[11px] font-bold text-violet-400">
                      {state.report.reportKey}
                    </span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-violet-500/15 text-violet-400 border border-violet-500/30">
                      Custom Report
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                      {formatTimestamp(state.report.createdAt)}
                    </span>
                  </div>
                  <h3 className="text-[18px] leading-[26px] font-bold text-[var(--text-primary)] mt-1 truncate">
                    {state.report.title}
                  </h3>
                </>
              )}

              {state.mode === "incident" && (
                <>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[11px] font-bold text-[var(--primary)]">
                      RPT-{state.alert.id ?? state.alert.alertId}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-amber-500/15 text-amber-400 border border-amber-500/30">
                      <Sparkles className="size-2.5" />
                      AI Incident
                    </span>
                    <SeverityBadge severity={state.alert.severity ?? "info"} />
                    <StatusPill status={state.alert.status} />
                  </div>
                  <h3 className="text-[18px] leading-[26px] font-bold text-[var(--text-primary)] mt-1 truncate">
                    {state.alert.title}
                  </h3>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="size-8 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0 transition-colors"
            >
              <X className="size-4" />
            </button>
          </div>

          {/* Modal Body */}
          <div className="p-5 overflow-y-auto flex-1 flex flex-col gap-4">
            {state.mode === "create" && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] p-0.5">
                    <button
                      type="button"
                      onClick={() => setCreateTab("form")}
                      className={`h-[30px] px-3 rounded-[6px] text-[12px] font-semibold transition-colors cursor-pointer ${
                        createTab === "form"
                          ? "bg-[var(--surface)] text-[var(--text-primary)] shadow-xs"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      Configure
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreateTab("preview")}
                      className={`h-[30px] px-3 rounded-[6px] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        createTab === "preview"
                          ? "bg-[var(--surface)] text-[var(--text-primary)] shadow-xs"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <Eye className="size-3.5" />
                      <span>Preview Markdown</span>
                    </button>
                  </div>

                  <span className="text-[12px] font-semibold text-[var(--primary)] tabular-nums">
                    {scopedAlerts.length}{" "}
                    {scopedAlerts.length === 1 ? "alert" : "alerts"} in scope
                  </span>
                </div>

                {createTab === "form" ? (
                  <>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[12px] font-semibold text-[var(--text-secondary)]">
                        Report title
                      </label>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g., Weekly Threat Containment Brief"
                        className="h-[40px] px-3 rounded-[9px] bg-[var(--input-background)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none text-[14px] text-[var(--input-text)]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1.5">
                        <label className="text-[12px] font-semibold text-[var(--text-secondary)]">
                          Timeframe
                        </label>
                        <select
                          value={timeframe}
                          onChange={(e) =>
                            setTimeframe(e.target.value as TimeframeOption)
                          }
                          className="h-[40px] px-3 rounded-[9px] bg-[var(--input-background)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none text-[13px] text-[var(--input-text)]"
                        >
                          <option value="24h">Last 24 hours</option>
                          <option value="7d">Last 7 days</option>
                          <option value="30d">Last 30 days</option>
                          <option value="all">All available alerts</option>
                        </select>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label className="text-[12px] font-semibold text-[var(--text-secondary)]">
                          Severity scope
                        </label>
                        <select
                          value={severityScope}
                          onChange={(e) =>
                            setSeverityScope(e.target.value as SeverityScope)
                          }
                          className="h-[40px] px-3 rounded-[9px] bg-[var(--input-background)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none text-[13px] text-[var(--input-text)]"
                        >
                          <option value="all">All severities</option>
                          <option value="critical_high">
                            Critical &amp; High only
                          </option>
                          <option value="critical">Critical only</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-[12px] font-semibold text-[var(--text-secondary)]">
                        Analyst notes (optional — supports Markdown)
                      </label>
                      <textarea
                        rows={4}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Include executive takeaways, containment status, or handoff notes..."
                        className="p-3 rounded-[9px] bg-[var(--input-background)] border border-[var(--border)] focus:border-[var(--primary)] focus:outline-none text-[13px] text-[var(--input-text)] placeholder:text-[var(--text-secondary)] resize-none"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="rounded-[9px] bg-[var(--surface-elevated)] border border-[var(--border)] p-3">
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          Matched alerts
                        </p>
                        <p className="text-[16px] font-bold text-[var(--primary)] tabular-nums mt-0.5">
                          {scopedAlerts.length}
                        </p>
                      </div>
                      <div className="rounded-[9px] bg-[var(--surface-elevated)] border border-[var(--border)] p-3">
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          Critical / High
                        </p>
                        <p className="text-[16px] font-bold text-[var(--text-primary)] tabular-nums mt-0.5">
                          {
                            scopedAlerts.filter(
                              (a) =>
                                a.severity === "critical" ||
                                a.severity === "high"
                            ).length
                          }
                        </p>
                      </div>
                      <div className="rounded-[9px] bg-[var(--surface-elevated)] border border-[var(--border)] p-3">
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          Affected hosts
                        </p>
                        <p className="text-[16px] font-bold text-[var(--text-primary)] tabular-nums mt-0.5">
                          {new Set(scopedAlerts.map((a) => eventHost(a))).size}
                        </p>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="rounded-[10px] bg-[var(--background)] border border-[var(--border)] p-5">
                    <MarkdownRenderer content={previewCustomReport.markdown} />
                  </div>
                )}
              </>
            )}

            {state.mode !== "create" && activeDocument && (
              <>
                {/* Period review verification banner */}
                {state.mode === "period" && state.report.isChecked && (
                  <div className="p-3 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--low)]/30 text-[12px] text-[var(--text-secondary)] flex items-center gap-2">
                    <CheckCircle2 className="size-4 text-[var(--low)] shrink-0" />
                    <span>
                      Verified
                      {state.report.checkedBy
                        ? ` by ${state.report.checkedBy}`
                        : ""}
                      {state.report.checkedAt
                        ? ` · ${formatTimestamp(state.report.checkedAt)}`
                        : ""}
                    </span>
                  </div>
                )}

                {/* Formatted / Raw Markdown View Toggle */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="inline-flex items-center rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode("formatted")}
                      className={`h-[30px] px-3 rounded-[6px] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        viewMode === "formatted"
                          ? "bg-[var(--surface)] text-[var(--text-primary)] shadow-xs"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <Eye className="size-3.5" />
                      <span>Formatted</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("raw")}
                      className={`h-[30px] px-3 rounded-[6px] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        viewMode === "raw"
                          ? "bg-[var(--surface)] text-[var(--text-primary)] shadow-xs"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <Code2 className="size-3.5" />
                      <span>Raw Markdown</span>
                    </button>
                  </div>

                  <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                    {activeDocument.filenameBase}.md
                  </span>
                </div>

                {/* Rendered Markdown or Raw Source */}
                <div className="rounded-[10px] bg-[var(--background)] border border-[var(--border)] p-5">
                  {viewMode === "formatted" ? (
                    <MarkdownRenderer content={activeDocument.markdown} />
                  ) : (
                    <pre className="whitespace-pre-wrap break-words font-mono text-[12px] leading-[20px] text-[var(--text-primary)]">
                      {activeDocument.markdown}
                    </pre>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Modal Footer */}
          <div className="px-5 py-3.5 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2 bg-[var(--surface)]">
            {state.mode === "create" ? (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="h-[38px] px-4 rounded-[8px] bg-[var(--button-secondary-background)] border border-[var(--button-secondary-border)] text-[13px] font-medium text-[var(--button-secondary-text)] cursor-pointer"
                >
                  Cancel
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSaveCustom("json")}
                    className="h-[38px] px-3.5 rounded-[8px] bg-[var(--button-secondary-background)] border border-[var(--button-secondary-border)] hover:border-[var(--primary)] text-[13px] font-medium text-[var(--button-secondary-text)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileJson className="size-4" />
                    <span>Save &amp; .json</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveCustom("md")}
                    className="h-[38px] px-3.5 rounded-[8px] bg-[var(--button-secondary-background)] border border-[var(--button-secondary-border)] hover:border-[var(--primary)] text-[13px] font-medium text-[var(--button-secondary-text)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="size-4" />
                    <span>Save &amp; .md</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveCustom()}
                    className="h-[38px] px-4 rounded-[8px] bg-[#38bdf8] hover:bg-[#38bdf8]/90 text-[#080d18] text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="size-4 stroke-[2.5]" />
                    <span>Create &amp; Save</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  {state.mode === "period" && onTogglePeriodChecked && (
                    <button
                      type="button"
                      disabled={isTogglingChecked}
                      onClick={() => onTogglePeriodChecked(state.report)}
                      className="h-[38px] px-3.5 rounded-[8px] bg-[var(--button-secondary-background)] border border-[var(--button-secondary-border)] hover:border-[var(--primary)] text-[13px] font-medium text-[var(--button-secondary-text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <CheckCircle2 className="size-4 text-[var(--low)]" />
                      <span>
                        {state.report.isChecked
                          ? "Mark unreviewed"
                          : "Mark reviewed"}
                      </span>
                    </button>
                  )}

                  {state.mode === "custom" && onDeleteCustomReport && (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteCustomReport(state.report.id);
                        onClose();
                      }}
                      className="h-[38px] px-3.5 rounded-[8px] bg-[var(--button-secondary-background)] border border-[var(--critical)]/40 hover:border-[var(--critical)] text-[13px] font-medium text-[var(--critical)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="size-4" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>

                {activeDocument && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopy(activeDocument.markdown)}
                      className="h-[38px] px-3.5 rounded-[8px] bg-[var(--button-secondary-background)] border border-[var(--button-secondary-border)] hover:border-[var(--primary)] text-[13px] font-medium text-[var(--button-secondary-text)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="size-4" />
                      <span>Copy Markdown</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        downloadTextFile(
                          `${activeDocument.filenameBase}.json`,
                          JSON.stringify(activeDocument.json, null, 2),
                          "application/json;charset=utf-8"
                        );
                        toast.success(
                          `Downloaded ${activeDocument.filenameBase}.json`
                        );
                      }}
                      className="h-[38px] px-3.5 rounded-[8px] bg-[var(--button-secondary-background)] border border-[var(--button-secondary-border)] hover:border-[var(--primary)] text-[13px] font-medium text-[var(--button-secondary-text)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileJson className="size-4" />
                      <span>Download .json</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        downloadTextFile(
                          `${activeDocument.filenameBase}.md`,
                          activeDocument.markdown
                        );
                        toast.success(
                          `Downloaded ${activeDocument.filenameBase}.md`
                        );
                      }}
                      className="h-[38px] px-4 rounded-[8px] bg-[#38bdf8] hover:bg-[#38bdf8]/90 text-[#080d18] text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="size-4" />
                      <span>Download .md</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </ModalBackdrop>
  );
}
