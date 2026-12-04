"use client";

import React, { useMemo, useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import {
  Activity,
  CheckCircle2,
  Circle,
  Cloud,
  Download,
  FileText,
  FolderPlus,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { SeverityBadge } from "@/components/ui/severity-badge";
import {
  FadeIn,
  ScaleHoverCard,
  StaggerItem,
  StaggerList,
} from "@/components/ui/motion-primitives";
import {
  buildIncidentMarkdown,
  buildLiveSocReports,
  buildPeriodMarkdown,
  downloadTextFile,
  ReportModal,
  type CustomReport,
  type LiveSocReport,
  type ReportModalState,
} from "@/components/reports/report-modal";
import {
  eventHost,
  fetchAlerts,
  fetchMobileReports,
  fetchResources,
  fetchSummary,
  formatTimestamp,
  parseAiResult,
  timestampMs,
  toAlert,
  toggleReportChecked,
} from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import type {
  Alert,
  LogSummary,
  MobileReport,
  ResourcesSnapshot,
} from "@/lib/types";

type CategoryTab = "all" | "backend" | "live" | "custom" | "incident";

const CUSTOM_REPORTS_STORAGE_KEY = "cyrexon.customReports";
const EMPTY_CUSTOM_REPORTS: CustomReport[] = [];
let cachedCustomRaw: string | null = null;
let cachedCustomParsed: CustomReport[] = EMPTY_CUSTOM_REPORTS;
const customReportListeners = new Set<() => void>();

function notifyCustomReportListeners() {
  for (const listener of customReportListeners) {
    listener();
  }
}

function subscribeCustomReports(listener: () => void) {
  customReportListeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === CUSTOM_REPORTS_STORAGE_KEY) {
      listener();
    }
  };
  window.addEventListener("storage", handleStorage);
  return () => {
    customReportListeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

function getCustomReportsSnapshot(): CustomReport[] {
  if (typeof window === "undefined") return EMPTY_CUSTOM_REPORTS;
  try {
    const raw = window.localStorage.getItem(CUSTOM_REPORTS_STORAGE_KEY);
    if (raw === cachedCustomRaw) return cachedCustomParsed;
    cachedCustomRaw = raw;
    if (!raw) {
      cachedCustomParsed = EMPTY_CUSTOM_REPORTS;
      return cachedCustomParsed;
    }
    const parsed = JSON.parse(raw) as unknown;
    cachedCustomParsed = Array.isArray(parsed)
      ? (parsed as CustomReport[])
      : EMPTY_CUSTOM_REPORTS;
    return cachedCustomParsed;
  } catch {
    return EMPTY_CUSTOM_REPORTS;
  }
}

function getCustomReportsServerSnapshot(): CustomReport[] {
  return EMPTY_CUSTOM_REPORTS;
}

function persistCustomReports(reports: CustomReport[]) {
  if (typeof window === "undefined") return;
  try {
    const raw = JSON.stringify(reports);
    window.localStorage.setItem(CUSTOM_REPORTS_STORAGE_KEY, raw);
    cachedCustomRaw = raw;
    cachedCustomParsed = reports;
    notifyCustomReportListeners();
  } catch {
    toast.error("Unable to persist custom reports in browser storage");
  }
}

function sanitizeFilename(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-|-$/g, "") || "cyrexon-report"
  );
}

function escapeMarkdownCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

function buildExpandedFrontendReports({
  alerts,
  summary,
  resources,
}: {
  alerts: Alert[];
  summary?: LogSummary | null;
  resources?: ResourcesSnapshot | null;
}): LiveSocReport[] {
  const baseReports = buildLiveSocReports({ alerts, summary, resources });
  const generatedAt = baseReports[0]?.generatedAt ?? new Date().toISOString();
  const formattedNow = formatTimestamp(generatedAt);
  const nowMs = Date.now();
  const oneDayMs = 24 * 60 * 60 * 1000;
  const sevenDaysMs = 7 * oneDayMs;

  // 1. Daily Security Summary
  const last24hAlerts = alerts.filter((a) => {
    const ms = timestampMs(a.timestamp) || a.receivedAt;
    return ms > 0 && nowMs - ms <= oneDayMs;
  });
  const dailyScope = last24hAlerts.length > 0 ? last24hAlerts : alerts;
  const dailyCritical = dailyScope.filter(
    (a) => a.severity === "critical"
  ).length;
  const dailyHigh = dailyScope.filter((a) => a.severity === "high").length;
  const dailyMedium = dailyScope.filter((a) => a.severity === "medium").length;
  const dailyLow = dailyScope.filter((a) => a.severity === "low").length;
  const dailyOpen = dailyScope.filter(
    (a) => a.status === "open" || a.status === "investigating"
  ).length;
  const dailyResolved = dailyScope.filter(
    (a) => a.status === "resolved" || a.status === "false_positive"
  ).length;
  const dailyHosts = new Map<string, number>();
  for (const alert of dailyScope) {
    const host = eventHost(alert);
    dailyHosts.set(host, (dailyHosts.get(host) ?? 0) + 1);
  }
  const topDailyHosts = [...dailyHosts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const dailyMarkdown = [
    "# Daily Security Summary",
    "",
    "| Field | Value |",
    "| --- | --- |",
    "| **Report Key** | `LIVE-DAILY` |",
    "| **Source** | Live Report (`/api/logs/summary`, `/api/logs/alerts`) |",
    `| **Generated** | ${formattedNow} |`,
    `| **Events Ingested Today** | ${(summary?.today ?? 0).toLocaleString()} |`,
    `| **24h Correlated Alerts** | ${last24hAlerts.length} (${dailyScope.length} active queue) |`,
    `| **Open / Resolved** | ${dailyOpen} open / ${dailyResolved} resolved |`,
    "",
    "## Executive Summary",
    "",
    `Over the last 24 hours, Cyroxen ingested **${(summary?.today ?? 0).toLocaleString()}** telemetry events and surfaced **${last24hAlerts.length}** detections (**${dailyCritical}** critical, **${dailyHigh}** high, **${dailyMedium}** medium, **${dailyLow}** low). Currently **${dailyOpen}** alerts require active analyst attention across **${dailyHosts.size}** reporting hosts.`,
    "",
    "## Key Findings",
    "",
    `- **Daily Telemetry Volume**: ${(summary?.today ?? 0).toLocaleString()} events processed today out of ${(summary?.total ?? 0).toLocaleString()} total`,
    `- **Priority Backlog**: ${dailyCritical} critical and ${dailyHigh} high severity alerts in the daily window`,
    `- **Shift Triage Progress**: ${dailyResolved} alerts resolved or cleared as false positive`,
    `- **Most Active Endpoint**: ${topDailyHosts[0] ? `\`${topDailyHosts[0][0]}\` (${topDailyHosts[0][1]} detections)` : "No active endpoints"}`,
    "",
    "## Most Active Hosts (24h)",
    "",
    "| Host | Alerts | Share |",
    "| --- | ---: | ---: |",
    ...(topDailyHosts.length > 0
      ? topDailyHosts.map(
          ([host, count]) =>
            `| \`${escapeMarkdownCell(host)}\` | ${count} | ${dailyScope.length > 0 ? Math.round((count / dailyScope.length) * 100) : 0}% |`
        )
      : ["| _No hosts reported alerts in the last 24 hours_ | 0 | 0% |"]),
    "",
    "## Recommended Actions",
    "",
    `- [${dailyCritical === 0 ? "x" : " "}] Triage all ${dailyCritical} critical detections before shift handoff`,
    "- [ ] Validate AI investigation narratives on newly opened high-severity alerts",
    "- [ ] Export daily digest for SOC shift handover notes",
    "",
  ].join("\n");

  const dailyReport: LiveSocReport = {
    id: "live-daily",
    reportKey: "LIVE-DAILY",
    title: "Daily Security Summary",
    category: "Daily Digest",
    timeframe: "Last 24h",
    metricBadge: `${(summary?.today ?? 0).toLocaleString()} events · ${dailyOpen} open`,
    summary: `24-hour SOC shift digest covering ${(summary?.today ?? 0).toLocaleString()} events, ${dailyCritical} critical and ${dailyHigh} high detections across ${dailyHosts.size} hosts.`,
    generatedAt,
    markdown: dailyMarkdown,
    jsonPayload: {
      reportKey: "LIVE-DAILY",
      generatedAt,
      eventsToday: summary?.today ?? 0,
      alerts24h: last24hAlerts.length,
      dailyCritical,
      dailyHigh,
      dailyOpen,
      dailyResolved,
      topHosts: topDailyHosts,
    },
  };

  // 7. Authentication & Access Audit
  const authPattern =
    /auth|ssh|sudo|su\b|pam|login|cred|priv|setuid|passwd|shadow|token|credential|escalat/i;
  const authAlerts = alerts.filter(
    (a) =>
      a.userId === 0 ||
      authPattern.test(
        `${a.title} ${a.tactic} ${a.eventName ?? ""} ${a.comm ?? ""}`
      )
  );
  const rootContextAlerts = alerts.filter((a) => a.userId === 0);
  const uniqueUids = new Set(alerts.map((a) => a.userId));
  const openAuthAlerts = authAlerts.filter(
    (a) => a.status === "open" || a.status === "investigating"
  );

  const authMarkdown = [
    "# Authentication & Access Audit",
    "",
    "| Field | Value |",
    "| --- | --- |",
    "| **Report Key** | `LIVE-AUTH` |",
    "| **Source** | Live Report (`/api/logs/alerts` identity & privilege telemetry) |",
    `| **Generated** | ${formattedNow} |`,
    `| **Identity / Privilege Alerts** | ${authAlerts.length} |`,
    `| **Root Context (UID 0) Events** | ${rootContextAlerts.length} |`,
    `| **Distinct User IDs Observed** | ${uniqueUids.size} |`,
    "",
    "## Executive Summary",
    "",
    `Identity and access monitoring identified **${authAlerts.length}** authentication or privilege-context detections (**${openAuthAlerts.length}** open), including **${rootContextAlerts.length}** events executed under \`UID 0\` (root) across **${uniqueUids.size}** distinct system UIDs.`,
    "",
    "## Key Findings",
    "",
    `- **Root Execution Exposure**: ${rootContextAlerts.length} of ${alerts.length} alerts ran in \`UID 0\` context`,
    `- **Open Access Detections**: ${openAuthAlerts.length} privilege or credential alerts still require analyst verification`,
    `- **Observed Identity Footprint**: ${uniqueUids.size} unique Linux user IDs present in alert telemetry`,
    "",
    "## Priority Identity & Privilege Detections",
    "",
    "| Alert ID | Severity | UID | Process | Host | Title |",
    "| --- | --- | ---: | --- | --- | --- |",
    ...(authAlerts.length > 0
      ? authAlerts
          .slice(0, 10)
          .map(
            (a) =>
              `| \`ALT-${a.id ?? a.alertId}\` | **${(a.severity ?? "info").toUpperCase()}** | \`${a.userId}\` | \`${escapeMarkdownCell(a.comm ?? a.eventName ?? "unknown")}\` | \`${escapeMarkdownCell(eventHost(a))}\` | ${escapeMarkdownCell(a.title)} |`
          )
      : ["| — | — | — | — | — | No identity or privilege alerts recorded |"]),
    "",
    "## Recommended Actions",
    "",
    `- [${openAuthAlerts.length === 0 ? "x" : " "}] Audit all ${openAuthAlerts.length} open privilege-escalation and credential access detections`,
    "- [ ] Enforce least-privilege sudoers policies on hosts with repeated UID 0 alerts",
    "- [ ] Rotate credentials and verify MFA compliance for affected administrative accounts",
    "",
  ].join("\n");

  const authReport: LiveSocReport = {
    id: "live-auth",
    reportKey: "LIVE-AUTH",
    title: "Authentication & Access Audit",
    category: "Identity & Access",
    timeframe: "Live audit",
    metricBadge: `${authAlerts.length} auth · ${rootContextAlerts.length} UID 0`,
    summary: `${authAlerts.length} identity and privilege detections (${rootContextAlerts.length} in root UID 0 context) across ${uniqueUids.size} distinct system accounts.`,
    generatedAt,
    markdown: authMarkdown,
    jsonPayload: {
      reportKey: "LIVE-AUTH",
      generatedAt,
      authAlertCount: authAlerts.length,
      rootContextCount: rootContextAlerts.length,
      openAuthCount: openAuthAlerts.length,
      uniqueUids: uniqueUids.size,
    },
  };

  // 8. Lateral Movement & Network Telemetry Brief
  const networkPattern =
    /net|socket|connect|ssh|nc\b|ncat|curl|wget|http|dns|lateral|command|c2|exfil|recon|discovery|bind|accept|sendto|recv|port|scan/i;
  const networkAlerts = alerts.filter((a) =>
    networkPattern.test(
      `${a.title} ${a.tactic} ${a.eventName ?? ""} ${a.comm ?? ""}`
    )
  );
  const hostAlertCounts = new Map<string, number>();
  for (const alert of alerts) {
    const h = eventHost(alert);
    hostAlertCounts.set(h, (hostAlertCounts.get(h) ?? 0) + 1);
  }
  const multiAlertHosts = [...hostAlertCounts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1]);
  const distinctNamespaces = new Set(alerts.map((a) => a.mountNamespace)).size;
  const networkMetric = (resources?.metrics ?? []).find((m) =>
    /net|band|traffic|io/i.test(m.title)
  );

  const networkMarkdown = [
    "# Lateral Movement & Network Telemetry Brief",
    "",
    "| Field | Value |",
    "| --- | --- |",
    "| **Report Key** | `LIVE-NETWORK` |",
    "| **Source** | Live Report (`/api/logs/alerts`, `/api/mobile/resources`) |",
    `| **Generated** | ${formattedNow} |`,
    `| **Network / Lateral Alerts** | ${networkAlerts.length} |`,
    `| **Multi-Alert Hosts (>= 2)** | ${multiAlertHosts.length} |`,
    `| **Distinct Mount Namespaces** | ${distinctNamespaces} |`,
    `| **Network Telemetry** | ${networkMetric ? `${networkMetric.value} (${Math.round(networkMetric.ratio * 100)}%)` : "Nominal"} |`,
    "",
    "## Executive Summary",
    "",
    `Cross-host telemetry flagged **${networkAlerts.length}** network, command-and-control, or lateral-movement indicators across **${multiAlertHosts.length}** multi-alert hosts and **${distinctNamespaces}** distinct container/host mount namespaces.`,
    "",
    "## Key Findings",
    "",
    `- **Network & C2 Indicators**: ${networkAlerts.length} detections matched network socket, transfer, or lateral-movement signatures`,
    `- **Cross-Host Spread Risk**: ${multiAlertHosts.length} endpoints generated multiple correlated alerts`,
    `- **Container / Namespace Footprint**: ${distinctNamespaces} distinct mount namespaces observed in active detections`,
    "",
    "## Network & Lateral Movement Detections",
    "",
    "| Alert ID | Severity | Tactic | Process | Host | Status |",
    "| --- | --- | --- | --- | --- | --- |",
    ...(networkAlerts.length > 0
      ? networkAlerts
          .slice(0, 10)
          .map(
            (a) =>
              `| \`ALT-${a.id ?? a.alertId}\` | **${(a.severity ?? "info").toUpperCase()}** | ${escapeMarkdownCell(a.tactic || "Network")} | \`${escapeMarkdownCell(a.comm ?? a.eventName ?? "unknown")}\` | \`${escapeMarkdownCell(eventHost(a))}\` | \`${a.status}\` |`
          )
      : [
          "| — | — | — | — | — | No network or lateral-movement alerts detected |",
        ]),
    "",
    "## Recommended Actions",
    "",
    `- [${networkAlerts.filter((a) => a.status === "open").length === 0 ? "x" : " "}] Inspect open outbound connection and lateral-movement alerts for C2 beacons`,
    "- [ ] Isolate hosts showing repeated multi-stage detections across namespaces",
    "- [ ] Correlate egress traffic spikes with firewall and DNS resolver logs",
    "",
  ].join("\n");

  const networkReport: LiveSocReport = {
    id: "live-network",
    reportKey: "LIVE-NETWORK",
    title: "Lateral Movement & Network Telemetry Brief",
    category: "Network",
    timeframe: "Live telemetry",
    metricBadge: `${networkAlerts.length} net alerts · ${multiAlertHosts.length} multi-host`,
    summary: `${networkAlerts.length} network and lateral-movement detections across ${multiAlertHosts.length} multi-alert hosts and ${distinctNamespaces} mount namespaces.`,
    generatedAt,
    markdown: networkMarkdown,
    jsonPayload: {
      reportKey: "LIVE-NETWORK",
      generatedAt,
      networkAlerts: networkAlerts.length,
      multiAlertHosts: multiAlertHosts.length,
      distinctNamespaces,
      networkMetric: networkMetric ?? null,
    },
  };

  // 9. Weekly Compliance & Incident SLA Summary
  const last7dAlerts = alerts.filter((a) => {
    const ms = timestampMs(a.timestamp) || a.receivedAt;
    return ms > 0 && nowMs - ms <= sevenDaysMs;
  });
  const weeklyScope = last7dAlerts.length > 0 ? last7dAlerts : alerts;
  const weeklyResolved = weeklyScope.filter(
    (a) => a.status === "resolved" || a.status === "false_positive"
  ).length;
  const weeklySlaPct =
    weeklyScope.length > 0
      ? Math.round((weeklyResolved / weeklyScope.length) * 100)
      : 100;
  const aiCompletedCount = weeklyScope.filter(
    (a) => a.aiStatus === "completed"
  ).length;
  const aiCoveragePct =
    weeklyScope.length > 0
      ? Math.round((aiCompletedCount / weeklyScope.length) * 100)
      : 0;
  const narrativeCount = weeklyScope.filter((a) =>
    Boolean(parseAiResult(a)?.incident_report?.trim())
  ).length;
  const openCriticalWeekly = weeklyScope.filter(
    (a) =>
      a.severity === "critical" &&
      (a.status === "open" || a.status === "investigating")
  ).length;

  const complianceMarkdown = [
    "# Weekly Compliance & Incident SLA Summary",
    "",
    "| Field | Value |",
    "| --- | --- |",
    "| **Report Key** | `LIVE-COMPLIANCE` |",
    "| **Source** | Live Report (`/api/logs/alerts`, `/api/logs/summary`) |",
    `| **Generated** | ${formattedNow} |`,
    `| **7-Day Alert Volume** | ${weeklyScope.length} |`,
    `| **Triage Closure SLA** | ${weeklySlaPct}% (${weeklyResolved}/${weeklyScope.length}) |`,
    `| **AI Investigation Coverage** | ${aiCoveragePct}% (${aiCompletedCount}/${weeklyScope.length}) |`,
    `| **Documented Incident Narratives** | ${narrativeCount} |`,
    "",
    "## Executive Summary",
    "",
    `For the rolling 7-day compliance window, Cyroxen SOC tracked **${weeklyScope.length}** detections with a **${weeklySlaPct}%** triage closure rate, **${aiCoveragePct}%** automated AI investigation completion, and **${narrativeCount}** audit-ready incident narratives.`,
    "",
    "## Control & SLA Alignment",
    "",
    "| Control Domain | Target | Current Status | Compliance State |",
    "| --- | --- | --- | --- |",
    `| **SOC 2 CC7.2 — Continuous Monitoring** | 100% ingestion active | ${(summary?.total ?? 0).toLocaleString()} events logged | Pass |`,
    `| **NIST CSF RS.AN — AI Triage Coverage** | >= 80% analyzed | ${aiCoveragePct}% completed | ${aiCoveragePct >= 80 ? "Pass" : "Monitor"} |`,
    `| **Incident Closure SLA** | >= 75% closed | ${weeklySlaPct}% closed | ${weeklySlaPct >= 75 ? "Pass" : "Action Needed"} |`,
    `| **Critical Backlog Ceiling** | 0 open critical | ${openCriticalWeekly} open critical | ${openCriticalWeekly === 0 ? "Pass" : "Escalated"} |`,
    "",
    "## Recommended Actions",
    "",
    `- [${openCriticalWeekly === 0 ? "x" : " "}] Resolve remaining ${openCriticalWeekly} open critical alerts to satisfy incident response SLA`,
    "- [ ] Archive exported Markdown incident narratives for SOC 2 / ISO 27001 evidence",
    "- [ ] Review weekly closure trend with security leadership",
    "",
  ].join("\n");

  const complianceReport: LiveSocReport = {
    id: "live-compliance",
    reportKey: "LIVE-COMPLIANCE",
    title: "Weekly Compliance & Incident SLA Summary",
    category: "Compliance",
    timeframe: "Last 7d",
    metricBadge: `${weeklySlaPct}% SLA · ${narrativeCount} narratives`,
    summary: `7-day SOC 2 & NIST alignment brief: ${weeklySlaPct}% closure SLA, ${aiCoveragePct}% AI triage coverage, and ${narrativeCount} audit-ready incident narratives.`,
    generatedAt,
    markdown: complianceMarkdown,
    jsonPayload: {
      reportKey: "LIVE-COMPLIANCE",
      generatedAt,
      weeklyAlerts: weeklyScope.length,
      weeklyResolved,
      weeklySlaPct,
      aiCompletedCount,
      aiCoveragePct,
      narrativeCount,
      openCriticalWeekly,
    },
  };

  return [
    dailyReport,
    ...baseReports,
    authReport,
    networkReport,
    complianceReport,
  ];
}

export default function ReportsPage() {
  const queryClient = useQueryClient();
  const prefersReducedMotion = useReducedMotion();
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<CategoryTab>("all");
  const [modalState, setModalState] = useState<ReportModalState>(null);

  const customReports = useSyncExternalStore(
    subscribeCustomReports,
    getCustomReportsSnapshot,
    getCustomReportsServerSnapshot
  );

  const reportsQuery = useQuery({
    queryKey: queryKeys.mobile.reports,
    queryFn: fetchMobileReports,
  });

  const alertsQuery = useQuery({
    queryKey: queryKeys.logs.alerts(2000),
    queryFn: () => fetchAlerts(2000),
  });

  const summaryQuery = useQuery({
    queryKey: queryKeys.logs.summary,
    queryFn: fetchSummary,
  });

  const resourcesQuery = useQuery({
    queryKey: queryKeys.mobile.resources,
    queryFn: fetchResources,
  });

  const alerts = useMemo<Alert[]>(
    () => (alertsQuery.data ?? []).map(toAlert),
    [alertsQuery.data]
  );

  const backendReports = useMemo<MobileReport[]>(
    () => reportsQuery.data ?? [],
    [reportsQuery.data]
  );

  // Rule: if backend reports exist, DO NOT inject frontend live SOC reports;
  // only when backend returns 0 reports do we expand frontend reports to 9 cards.
  const hasBackendReports = backendReports.length > 0;
  const shouldShowFrontendLiveReports =
    !reportsQuery.isLoading && !hasBackendReports;

  const liveReports = useMemo<LiveSocReport[]>(() => {
    if (!shouldShowFrontendLiveReports) return [];
    return buildExpandedFrontendReports({
      alerts,
      summary: summaryQuery.data,
      resources: resourcesQuery.data,
    });
  }, [
    shouldShowFrontendLiveReports,
    alerts,
    summaryQuery.data,
    resourcesQuery.data,
  ]);

  const checkMutation = useMutation({
    mutationFn: ({
      reportKey,
      checked,
    }: {
      reportKey: string;
      checked: boolean;
    }) => toggleReportChecked(reportKey, checked),
    onMutate: async ({ reportKey, checked }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.mobile.reports });
      const previous = queryClient.getQueryData<MobileReport[]>(
        queryKeys.mobile.reports
      );

      queryClient.setQueryData<MobileReport[]>(
        queryKeys.mobile.reports,
        (current) =>
          current?.map((r) =>
            r.reportKey === reportKey
              ? {
                  ...r,
                  isChecked: checked,
                  checkedAt: checked ? new Date().toISOString() : null,
                }
              : r
          )
      );

      setModalState((prev) =>
        prev?.mode === "period" && prev.report.reportKey === reportKey
          ? {
              mode: "period",
              report: {
                ...prev.report,
                isChecked: checked,
                checkedAt: checked ? new Date().toISOString() : null,
              },
            }
          : prev
      );

      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(queryKeys.mobile.reports, ctx.previous);
      }
      toast.error(
        err instanceof Error ? err.message : "Failed to update report status"
      );
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<MobileReport[]>(
        queryKeys.mobile.reports,
        (current) =>
          current?.map((r) =>
            r.reportKey === updated.reportKey
              ? {
                  ...r,
                  isChecked: updated.isChecked,
                  checkedAt: updated.checkedAt,
                  checkedBy: updated.checkedBy,
                }
              : r
          )
      );
      toast.success(
        updated.isChecked
          ? `Marked ${updated.reportKey} as reviewed`
          : `Marked ${updated.reportKey} as pending review`
      );
    },
  });

  const handleToggleChecked = (report: MobileReport) => {
    checkMutation.mutate({
      reportKey: report.reportKey,
      checked: !report.isChecked,
    });
  };

  const handleCreateCustomReport = (report: CustomReport) => {
    persistCustomReports([report, ...customReports]);
  };

  const handleDeleteCustomReport = (id: string) => {
    const target = customReports.find((r) => r.id === id);
    persistCustomReports(customReports.filter((r) => r.id !== id));
    if (target) {
      toast.success(`Deleted "${target.title}"`);
    }
  };

  const normalizedQuery = search.trim().toLowerCase();

  const filteredPeriodReports = useMemo(() => {
    if (!normalizedQuery) return backendReports;
    return backendReports.filter(
      (r) =>
        r.reportKey.toLowerCase().includes(normalizedQuery) ||
        r.title.toLowerCase().includes(normalizedQuery) ||
        r.range.toLowerCase().includes(normalizedQuery)
    );
  }, [backendReports, normalizedQuery]);

  const filteredLiveReports = useMemo(() => {
    if (!shouldShowFrontendLiveReports) return [];
    if (!normalizedQuery) return liveReports;
    return liveReports.filter(
      (r) =>
        r.reportKey.toLowerCase().includes(normalizedQuery) ||
        r.title.toLowerCase().includes(normalizedQuery) ||
        r.category.toLowerCase().includes(normalizedQuery) ||
        r.summary.toLowerCase().includes(normalizedQuery)
    );
  }, [shouldShowFrontendLiveReports, liveReports, normalizedQuery]);

  const filteredCustomReports = useMemo(() => {
    if (!normalizedQuery) return customReports;
    return customReports.filter(
      (r) =>
        r.reportKey.toLowerCase().includes(normalizedQuery) ||
        r.title.toLowerCase().includes(normalizedQuery) ||
        r.summary.toLowerCase().includes(normalizedQuery) ||
        r.notes.toLowerCase().includes(normalizedQuery)
    );
  }, [customReports, normalizedQuery]);

  const incidentReportAlerts = useMemo(() => {
    return alerts.filter((alert) => {
      const parsed = parseAiResult(alert);
      const hasNarrative = Boolean(parsed?.incident_report?.trim());
      if (!hasNarrative) return false;
      if (!normalizedQuery) return true;
      return (
        `rpt-${alert.id ?? ""}`.includes(normalizedQuery) ||
        `alt-${alert.id ?? ""}`.includes(normalizedQuery) ||
        alert.title.toLowerCase().includes(normalizedQuery) ||
        eventHost(alert).toLowerCase().includes(normalizedQuery) ||
        (parsed?.incident_report ?? "").toLowerCase().includes(normalizedQuery)
      );
    });
  }, [alerts, normalizedQuery]);

  const totalExecutiveReports =
    filteredPeriodReports.length +
    filteredLiveReports.length +
    filteredCustomReports.length;

  const effectiveTab: CategoryTab =
    hasBackendReports && activeTab === "live" ? "all" : activeTab;

  const tabs: { id: CategoryTab; label: string; count: number }[] = [
    {
      id: "all",
      label: "All reports",
      count: totalExecutiveReports + incidentReportAlerts.length,
    },
    {
      id: "backend",
      label: "Scheduled (Backend)",
      count: filteredPeriodReports.length,
    },
    ...(!hasBackendReports
      ? [
          {
            id: "live" as const,
            label: "Live SOC Reports",
            count: filteredLiveReports.length,
          },
        ]
      : []),
    {
      id: "custom",
      label: "Custom",
      count: filteredCustomReports.length,
    },
    {
      id: "incident",
      label: "AI Incident Reports",
      count: incidentReportAlerts.length,
    },
  ];

  const showExecutiveGrid = effectiveTab !== "incident";
  const showBackendCards = effectiveTab === "all" || effectiveTab === "backend";
  const showLiveCards =
    shouldShowFrontendLiveReports &&
    (effectiveTab === "all" || effectiveTab === "live");
  const showCustomCards = effectiveTab === "all" || effectiveTab === "custom";
  const showIncidentSection =
    effectiveTab === "all" || effectiveTab === "incident";

  const visibleExecutiveCount =
    (showBackendCards ? filteredPeriodReports.length : 0) +
    (showLiveCards ? filteredLiveReports.length : 0) +
    (showCustomCards ? filteredCustomReports.length : 0);

  return (
    <AppShell globalSearch={search} onGlobalSearchChange={setSearch}>
      <div className="flex flex-col gap-[22px]">
        <FadeIn>
          <PageHeader
            title="Reports"
            subtitle={
              hasBackendReports
                ? "Scheduled backend digests, custom executive reports, and AI incident narratives."
                : "Live SOC intelligence briefs, custom executive reports, and AI incident narratives."
            }
            actions={
              <button
                type="button"
                onClick={() => setModalState({ mode: "create" })}
                className="h-[42px] px-4 rounded-[9px] bg-[#38bdf8] hover:bg-[#38bdf8]/90 text-[#080d18] text-[15px] leading-[22px] font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Plus className="size-4 stroke-[2.5]" />
                <span>Create report</span>
              </button>
            }
          />
        </FadeIn>

        {/* Category Filter Tabs */}
        <FadeIn delay={0.04}>
          <div
            role="tablist"
            aria-label="Report categories"
            className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-[11px] bg-[var(--surface)] border border-[var(--border)]"
          >
            {tabs.map((tab) => {
              const isActive = effectiveTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative h-[36px] px-3.5 rounded-[8px] text-[13px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                    isActive
                      ? "text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="reports-active-tab-pill"
                      transition={{
                        duration: prefersReducedMotion ? 0.01 : 0.22,
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      className="absolute inset-0 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--primary)]/40 shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                  <span
                    className={`relative z-10 px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                      isActive
                        ? "bg-[var(--primary)]/15 text-[var(--primary)]"
                        : "bg-[var(--background)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </FadeIn>

        {/* Main 3-Column Executive SOC Reports Grid (Backend OR Live Frontend + Custom) */}
        {showExecutiveGrid && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <FileText className="size-4 text-[var(--primary)]" />
                <h2 className="text-[14px] font-bold uppercase tracking-wide text-[var(--text-secondary)]">
                  {effectiveTab === "all"
                    ? hasBackendReports
                      ? `Scheduled Backend Reports (${visibleExecutiveCount})`
                      : `Live SOC Intelligence Reports (${visibleExecutiveCount})`
                    : effectiveTab === "backend"
                      ? `Scheduled Backend Reports (${filteredPeriodReports.length})`
                      : effectiveTab === "live"
                        ? `Live SOC Reports (${filteredLiveReports.length})`
                        : `Custom Analyst Reports (${filteredCustomReports.length})`}
                </h2>
              </div>

              {reportsQuery.isError && showBackendCards && (
                <span className="text-[11px] font-medium text-[var(--critical)]">
                  Backend sync unavailable — showing live frontend reports
                </span>
              )}
            </div>

            {reportsQuery.isLoading &&
            (effectiveTab === "backend" ||
              effectiveTab === "all" ||
              effectiveTab === "live") ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-[12px]">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="min-h-[186px] rounded-[10px] bg-[var(--surface)] border border-[var(--border)] animate-pulse"
                  />
                ))}
              </div>
            ) : visibleExecutiveCount === 0 ? (
              <FadeIn>
                <div className="rounded-[10px] bg-[var(--surface)] border border-[var(--border)] p-8 text-center flex flex-col items-center gap-2">
                  {effectiveTab === "custom" ? (
                    <>
                      <FolderPlus className="size-7 text-[var(--text-secondary)] opacity-60" />
                      <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                        No custom reports saved yet
                      </p>
                      <p className="text-[12px] text-[var(--text-secondary)] max-w-md">
                        Compile live detections into a custom executive brief.
                        Saved reports persist locally and appear right here with
                        formatted Markdown preview and export.
                      </p>
                      <button
                        type="button"
                        onClick={() => setModalState({ mode: "create" })}
                        className="mt-2 h-[36px] px-4 rounded-[8px] bg-[#38bdf8] hover:bg-[#38bdf8]/90 text-[#080d18] text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="size-4 stroke-[2.5]" />
                        <span>Create custom report</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <FileText className="size-7 text-[var(--text-secondary)] opacity-60" />
                      <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                        No matching reports found
                      </p>
                      <p className="text-[12px] text-[var(--text-secondary)]">
                        Try clearing your search filter or generate a new report
                        above.
                      </p>
                    </>
                  )}
                </div>
              </FadeIn>
            ) : (
              <StaggerList
                key={`exec-grid-${effectiveTab}-${normalizedQuery}`}
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-[12px]"
                staggerDelay={0.035}
              >
                {/* 1. Backend Scheduled Reports */}
                {showBackendCards &&
                  filteredPeriodReports.map((report) => (
                    <StaggerItem key={`backend-${report.reportKey}`}>
                      <ScaleHoverCard
                        onClick={() =>
                          setModalState({ mode: "period", report })
                        }
                        className="h-full bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--primary)] rounded-[10px] p-[14px] min-h-[186px] flex flex-col justify-between transition-colors"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 pb-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-sky-500/15 text-sky-400 border border-sky-500/30 shrink-0">
                                <Cloud className="size-2.5" />
                                Backend Sync
                              </span>
                              <span className="font-mono text-[10px] leading-[14px] text-[var(--text-secondary)] uppercase truncate">
                                {report.reportKey}
                              </span>
                            </div>
                            <span className="text-[10px] leading-[14px] text-[var(--text-secondary)] tabular-nums shrink-0">
                              {report.range}
                            </span>
                          </div>

                          <h3 className="text-[16px] leading-[23px] font-bold text-[var(--text-primary)] line-clamp-1">
                            {report.title}
                          </h3>

                          <p className="py-2.5 text-[13px] leading-[20px] text-[var(--text-secondary)] line-clamp-2">
                            <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                              {report.alerts}{" "}
                              {report.alerts === 1 ? "alert" : "alerts"}
                            </span>{" "}
                            • Scheduled period digest covering response posture,
                            affected hosts, and analyst sign-off.
                          </p>
                        </div>

                        <div className="pt-2.5 border-t border-[var(--border)] flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[var(--primary)] truncate">
                            {report.isChecked && report.checkedBy
                              ? `Reviewed by ${report.checkedBy}`
                              : "Read report →"}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleChecked(report);
                              }}
                              className={`h-[28px] px-2.5 rounded-[7px] text-[11px] font-semibold inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                                report.isChecked
                                  ? "bg-[var(--surface-elevated)] border-[var(--low)]/50 text-[var(--low)]"
                                  : "bg-[var(--surface-elevated)] border-[var(--border)] text-[var(--text-primary)] hover:border-[var(--primary)]"
                              }`}
                            >
                              {report.isChecked ? (
                                <>
                                  <CheckCircle2 className="size-3.5" />
                                  <span>Reviewed</span>
                                </>
                              ) : (
                                <>
                                  <Circle className="size-3.5 text-[var(--secondary)]" />
                                  <span>Mark reviewed</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              aria-label={`Download ${report.title} as Markdown`}
                              onClick={(e) => {
                                e.stopPropagation();
                                const md = buildPeriodMarkdown(
                                  report,
                                  alerts,
                                  summaryQuery.data
                                );
                                downloadTextFile(
                                  `${sanitizeFilename(report.reportKey)}.md`,
                                  md
                                );
                                toast.success(
                                  `Downloaded ${sanitizeFilename(report.reportKey)}.md`
                                );
                              }}
                              className="h-[28px] px-2 rounded-[7px] bg-[var(--surface-elevated)] border border-[var(--border)] hover:border-[var(--primary)] text-[11px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Download className="size-3" />
                              <span>.md</span>
                            </button>
                          </div>
                        </div>
                      </ScaleHoverCard>
                    </StaggerItem>
                  ))}

                {/* 2. Live Frontend SOC Reports */}
                {showLiveCards &&
                  filteredLiveReports.map((report) => (
                    <StaggerItem key={report.id}>
                      <ScaleHoverCard
                        onClick={() => setModalState({ mode: "live", report })}
                        className="h-full bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--primary)] rounded-[10px] p-[14px] min-h-[186px] flex flex-col justify-between transition-colors"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 pb-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
                                <Activity className="size-2.5" />
                                Live Report
                              </span>
                              <span className="font-mono text-[10px] leading-[14px] text-[var(--text-secondary)] uppercase truncate">
                                {report.reportKey}
                              </span>
                            </div>
                            <span className="text-[10px] leading-[14px] text-[var(--text-secondary)] shrink-0">
                              {report.timeframe}
                            </span>
                          </div>

                          <h3 className="text-[16px] leading-[23px] font-bold text-[var(--text-primary)] line-clamp-1">
                            {report.title}
                          </h3>

                          <p className="py-2.5 text-[13px] leading-[20px] text-[var(--text-secondary)] line-clamp-2">
                            {report.summary}
                          </p>
                        </div>

                        <div className="pt-2.5 border-t border-[var(--border)] flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums truncate">
                            {report.metricBadge}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] font-semibold text-[var(--primary)] mr-1">
                              Read report →
                            </span>
                            <button
                              type="button"
                              aria-label={`Download ${report.title} as Markdown`}
                              onClick={(e) => {
                                e.stopPropagation();
                                downloadTextFile(
                                  `${sanitizeFilename(report.reportKey)}.md`,
                                  report.markdown
                                );
                                toast.success(
                                  `Downloaded ${sanitizeFilename(report.reportKey)}.md`
                                );
                              }}
                              className="h-[28px] px-2 rounded-[7px] bg-[var(--surface-elevated)] border border-[var(--border)] hover:border-[var(--primary)] text-[11px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Download className="size-3" />
                              <span>.md</span>
                            </button>
                          </div>
                        </div>
                      </ScaleHoverCard>
                    </StaggerItem>
                  ))}

                {/* 3. Custom Persisted Analyst Reports */}
                {showCustomCards &&
                  filteredCustomReports.map((report) => (
                    <StaggerItem key={report.id}>
                      <ScaleHoverCard
                        onClick={() =>
                          setModalState({ mode: "custom", report })
                        }
                        className="h-full bg-[var(--surface)] border border-[var(--border)] hover:border-violet-400/70 rounded-[10px] p-[14px] min-h-[186px] flex flex-col justify-between transition-colors"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 pb-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-violet-500/15 text-violet-400 border border-violet-500/30 shrink-0">
                                Custom Report
                              </span>
                              <span className="font-mono text-[10px] leading-[14px] text-[var(--text-secondary)] uppercase truncate">
                                {report.reportKey}
                              </span>
                            </div>
                            <span className="text-[10px] leading-[14px] text-[var(--text-secondary)] tabular-nums shrink-0">
                              {formatTimestamp(report.createdAt)}
                            </span>
                          </div>

                          <h3 className="text-[16px] leading-[23px] font-bold text-[var(--text-primary)] line-clamp-1">
                            {report.title}
                          </h3>

                          <p className="py-2.5 text-[13px] leading-[20px] text-[var(--text-secondary)] line-clamp-2">
                            {report.summary}
                          </p>
                        </div>

                        <div className="pt-2.5 border-t border-[var(--border)] flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[var(--primary)]">
                            Read report →
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              aria-label={`Delete ${report.title}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteCustomReport(report.id);
                              }}
                              className="h-[28px] px-2 rounded-[7px] bg-[var(--surface-elevated)] border border-[var(--border)] hover:border-[var(--critical)] text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--critical)] inline-flex items-center cursor-pointer transition-colors"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Download ${report.title} as Markdown`}
                              onClick={(e) => {
                                e.stopPropagation();
                                const file = `${sanitizeFilename(report.title)}.md`;
                                downloadTextFile(file, report.markdown);
                                toast.success(`Downloaded ${file}`);
                              }}
                              className="h-[28px] px-2 rounded-[7px] bg-[var(--surface-elevated)] border border-[var(--border)] hover:border-[var(--primary)] text-[11px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Download className="size-3" />
                              <span>.md</span>
                            </button>
                          </div>
                        </div>
                      </ScaleHoverCard>
                    </StaggerItem>
                  ))}
              </StaggerList>
            )}
          </section>
        )}

        {/* AI Incident Reports Section */}
        {showIncidentSection && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 text-[var(--primary)]" />
                <h2 className="text-[14px] font-bold uppercase tracking-wide text-[var(--text-secondary)]">
                  AI Incident Reports ({incidentReportAlerts.length})
                </h2>
              </div>
            </div>

            {alertsQuery.isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-[12px]">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="min-h-[168px] rounded-[10px] bg-[var(--surface)] border border-[var(--border)] animate-pulse"
                  />
                ))}
              </div>
            ) : incidentReportAlerts.length === 0 ? (
              <FadeIn>
                <div className="rounded-[10px] bg-[var(--surface)] border border-[var(--border)] p-8 text-center flex flex-col items-center gap-2">
                  <Sparkles className="size-7 text-[var(--text-secondary)] opacity-60" />
                  <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                    No AI incident narratives yet
                  </p>
                  <p className="text-[12px] text-[var(--text-secondary)] max-w-md">
                    Completed AI investigation narratives from analyzed alerts
                    will appear here automatically with formatted Markdown
                    preview and one-click export.
                  </p>
                </div>
              </FadeIn>
            ) : (
              <StaggerList
                key={`ai-grid-${effectiveTab}-${normalizedQuery}`}
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-[12px]"
                staggerDelay={0.035}
              >
                {incidentReportAlerts.map((alert) => {
                  const parsed = parseAiResult(alert);
                  const snippet = (parsed?.incident_report ?? "")
                    .replace(/[#*_`>-]/g, "")
                    .replace(/\s+/g, " ")
                    .trim()
                    .slice(0, 110);

                  return (
                    <StaggerItem key={alert.id ?? alert.alertId}>
                      <ScaleHoverCard
                        onClick={() =>
                          setModalState({ mode: "incident", alert })
                        }
                        className="h-full bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--primary)] rounded-[10px] p-[14px] min-h-[168px] flex flex-col justify-between transition-colors"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 pb-2">
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-amber-500/15 text-amber-400 border border-amber-500/30">
                                <Sparkles className="size-2.5" />
                                AI Incident
                              </span>
                              <span className="font-mono text-[10px] leading-[14px] text-[var(--primary)] font-bold">
                                RPT-{alert.id ?? alert.alertId}
                              </span>
                            </div>
                            <span className="text-[10px] leading-[14px] text-[var(--text-secondary)] tabular-nums">
                              {formatTimestamp(alert.timestamp)}
                            </span>
                          </div>

                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-[16px] leading-[23px] font-bold text-[var(--text-primary)] line-clamp-1">
                              {alert.title}
                            </h3>
                            <SeverityBadge severity={alert.severity ?? "info"} />
                          </div>

                          <p className="py-2.5 text-[13px] leading-[20px] text-[var(--text-secondary)] line-clamp-2">
                            ALT-{alert.id ?? alert.alertId} • {eventHost(alert)}{" "}
                            • {snippet}
                            {snippet.length >= 110 ? "…" : ""}
                          </p>
                        </div>

                        <div className="pt-2.5 border-t border-[var(--border)] flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[var(--primary)]">
                            Read report →
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              downloadTextFile(
                                `RPT-${alert.id ?? alert.alertId}.md`,
                                buildIncidentMarkdown(alert)
                              );
                              toast.success(
                                `Downloaded RPT-${alert.id ?? alert.alertId}.md`
                              );
                            }}
                            className="h-[28px] px-2.5 rounded-[7px] bg-[var(--surface-elevated)] border border-[var(--border)] hover:border-[var(--primary)] text-[11px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Download className="size-3" />
                            <span>.md</span>
                          </button>
                        </div>
                      </ScaleHoverCard>
                    </StaggerItem>
                  );
                })}
              </StaggerList>
            )}
          </section>
        )}
      </div>

      <ReportModal
        state={modalState}
        alerts={alerts}
        summary={summaryQuery.data}
        onClose={() => setModalState(null)}
        onTogglePeriodChecked={handleToggleChecked}
        isTogglingChecked={checkMutation.isPending}
        onCreateCustomReport={handleCreateCustomReport}
        onDeleteCustomReport={handleDeleteCustomReport}
      />
    </AppShell>
  );
}
