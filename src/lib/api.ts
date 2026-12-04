import { apiFetch, isDemoMode } from "./auth";
import {
  DEMO_ALERTS,
  DEMO_RESOURCES,
  DEMO_SUMMARY,
  DEMO_TIMELINE,
} from "./demo-data";
import type {
  AiResultParsed,
  Alert,
  AnalystStatus,
  EventAssessment,
  EventsTimeline,
  LegacyTimeline,
  LogEvent,
  LogSummary,
  MitreMapping,
  MobileDashboard,
  MobileReport,
  MobileThreat,
  QuarantineResponse,
  ReportCheckedResponse,
  ResourcesSnapshot,
  Severity,
} from "./types";

// ============================================================================
// Pure Transform & Parsing Helpers
// ============================================================================

export const SEVERITY_ORDER: readonly Severity[] = [
  "critical",
  "high",
  "medium",
  "low",
] as const;

export const ANALYST_STATUSES: readonly AnalystStatus[] = [
  "open",
  "investigating",
  "resolved",
  "false_positive",
] as const;

const TACTIC_NAMES: Record<string, string> = {
  command_and_control: "Command and Control",
  credential_access: "Credential Access",
  defense_evasion: "Defense Evasion",
  discovery: "Discovery",
  execution: "Execution",
  exfiltration: "Exfiltration",
  impact: "Impact",
  initial_access: "Initial Access",
  lateral_movement: "Lateral Movement",
  persistence: "Persistence",
  privilege_escalation: "Privilege Escalation",
  reconnaissance: "Reconnaissance",
  resource_development: "Resource Development",
  collection: "Collection",
};

const AI_STATUS_RANK: Record<string, number> = {
  legacy: 0,
  pending: 1,
  processing: 2,
  failed: 2,
  report_pending: 3,
  completed: 4,
};

/**
 * Safely parses `log.aiResult` (stringified JSON) into `AiResultParsed`.
 * Accepts either a `LogEvent` or a raw JSON string.
 */
export function parseAiResult(
  input: LogEvent | string | null | undefined
): AiResultParsed | null {
  const raw = typeof input === "string" ? input : input?.aiResult;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as AiResultParsed)
      : null;
  } catch {
    return null;
  }
}

/**
 * Derives the analyst-facing assessment badge, hint, and triage requirement
 * from an Alert and its parsed AI analysis.
 */
export function getEventAssessment(
  log: Alert,
  analysis?: AiResultParsed | null
): EventAssessment {
  const parsed = analysis === undefined ? parseAiResult(log) : analysis;
  const hasAlertResult = parsed?.is_alert === true;

  if (log.aiStatus !== "completed" && !hasAlertResult) {
    return {
      label: `AI ${log.aiStatus ?? "pending"}`,
      hint: "The analysis workflow has not completed yet.",
      badgeClass: "neutral",
      requiresTriage: false,
    };
  }

  const reportRetryHint =
    log.aiStatus === "report_pending"
      ? " The alert remains visible while incident report generation retries automatically."
      : "";

  if (!parsed) {
    return {
      label: "Result unavailable",
      hint: "The backend returned no readable analysis result.",
      badgeClass: "neutral",
      requiresTriage: false,
    };
  }

  if (!parsed.is_alert) {
    return {
      label: parsed.assessment?.label ?? "No anomaly",
      hint:
        parsed.assessment?.reason ??
        "The anomaly model classified this event as benign.",
      badgeClass: "neutral",
      requiresTriage: false,
    };
  }

  if (log.severity) {
    return {
      label: log.severity,
      hint: `Sigma assigned ${log.severity} severity to the matched alert.${reportRetryHint}`,
      badgeClass: log.severity,
      requiresTriage: true,
    };
  }

  if (parsed.assessment?.kind === "rule_alert") {
    return {
      label: parsed.assessment.label ?? "Rule-backed alert",
      hint:
        parsed.assessment.reason ??
        "A Sigma rule matched, but it did not provide a supported severity level.",
      badgeClass: "model-alert",
      requiresTriage: true,
    };
  }

  return {
    label: parsed.assessment?.label ?? "AI alert",
    hint: `${
      parsed.assessment?.reason ??
      "The anomaly model raised an alert, but no configured Sigma rule matched the investigation evidence."
    }${reportRetryHint}`,
    badgeClass: "model-alert",
    requiresTriage: true,
  };
}

/**
 * Extracts deduplicated MITRE ATT&CK tactic/technique mappings from Sigma rule tags.
 */
export function getMitreMappings(
  analysis: AiResultParsed | null
): MitreMapping[] {
  const mappings: MitreMapping[] = [];
  for (const rule of analysis?.rule_matches ?? []) {
    const tags = rule.evidence?.tags ?? [];
    const tacticTag = tags.find(
      (tag) => /^attack\.[a-z_]+$/i.test(tag) && !/^attack\.t\d/i.test(tag)
    );
    const techniqueTag = tags.find((tag) => /^attack\.t\d/i.test(tag));
    if (!tacticTag && !techniqueTag) continue;

    const tacticKey = tacticTag?.slice("attack.".length).toLowerCase() ?? "";
    const technique =
      techniqueTag?.slice("attack.".length).toUpperCase() ??
      "Unmapped technique";

    mappings.push({
      tactic:
        TACTIC_NAMES[tacticKey] ??
        (tacticKey
          ? tacticKey
              .replaceAll("_", " ")
              .replace(/\b\w/g, (letter) => letter.toUpperCase())
          : "Unmapped tactic"),
      technique,
      ruleTitle: rule.title ?? "Detection rule",
      ruleId: rule.rule_id ?? "unknown",
    });
  }

  return mappings.filter(
    (item, index) =>
      mappings.findIndex(
        (other) =>
          other.tactic === item.tactic && other.technique === item.technique
      ) === index
  );
}

/**
 * Enriches a raw `LogEvent` into an `Alert` view model with severity, score,
 * MITRE tactic/technique, and display title.
 */
export function toAlert(log: LogEvent): Alert {
  const analysis = parseAiResult(log);
  const rawScore = analysis?.alert?.anomaly_score;
  const score =
    typeof rawScore === "number" && Number.isFinite(rawScore)
      ? Math.round(rawScore * 100)
      : 0;

  const level = analysis?.rule_matches
    ?.map((rule) => rule.evidence?.level?.toLowerCase())
    .find((value): value is Severity =>
      ["critical", "high", "medium", "low"].includes(value ?? "")
    );

  const severity: Severity | null = level ?? null;
  const mapping = getMitreMappings(analysis)[0];
  const firstRule = analysis?.rule_matches?.[0];

  return {
    ...log,
    alertId: `EVT-${log.id ?? `${log.processid}-${log.timestamp ?? Date.now()}`}`,
    score,
    severity,
    title:
      firstRule?.title ??
      (log.eventName ? `${log.eventName} process event` : "Linux process event"),
    tactic: mapping?.tactic ?? "Unmapped",
    technique: mapping?.technique ?? "—",
    status: log.analystStatus ?? "open",
    receivedAt: Date.now(),
  };
}

/**
 * Normalizes Tracee UNIX timestamps (nanoseconds, microseconds, milliseconds,
 * or seconds) into epoch milliseconds.
 */
export function timestampMs(
  timestamp?: number | string | null
): number | null {
  if (timestamp === null || timestamp === undefined || timestamp === "") {
    return null;
  }
  const numeric = Number(timestamp);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;

  const ms =
    numeric >= 1e17
      ? numeric / 1e6
      : numeric >= 1e14
        ? numeric / 1e3
        : numeric >= 1e11
          ? numeric
          : numeric * 1000;

  return Number.isFinite(ms) && Math.abs(ms) <= 8.64e15 ? ms : null;
}

/**
 * Formats a Tracee timestamp (or ISO string) into a compact 24h local string.
 */
export function formatTimestamp(timestamp?: number | string | null): string {
  if (typeof timestamp === "string" && Number.isNaN(Number(timestamp))) {
    const parsed = Date.parse(timestamp);
    if (Number.isFinite(parsed)) {
      return new Intl.DateTimeFormat(undefined, {
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).format(new Date(parsed));
    }
  }

  const ms = timestampMs(timestamp);
  if (ms === null) return "time unavailable";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

/** Returns a display-safe host name for a log event. */
export function eventHost(log: Pick<LogEvent, "hostName">): string {
  return log.hostName?.trim() || "Unknown host";
}

/**
 * Merges incoming `LogEvent[]` into an existing `Alert[]` list without
 * regressing higher-ranked AI statuses (except when recovering a missing
 * incident report). Sorted newest-first and capped at `maxItems`.
 */
export function mergeHistory(
  current: Alert[],
  incoming: LogEvent[],
  maxItems = 1000
): Alert[] {
  const byId = new Map<number | string, Alert>();
  for (const item of current) {
    byId.set(item.id !== undefined ? item.id : item.alertId, item);
  }

  for (const log of incoming) {
    const mapped = toAlert(log);
    const key = log.id !== undefined ? log.id : mapped.alertId;
    const previous = byId.get(key);

    if (previous && log.id !== undefined) {
      const prevRank = previous.aiStatus
        ? (AI_STATUS_RANK[previous.aiStatus] ?? -1)
        : -1;
      const nextRank = mapped.aiStatus
        ? (AI_STATUS_RANK[mapped.aiStatus] ?? -1)
        : -1;

      const recoversMissingReport =
        previous.aiStatus === "completed" &&
        mapped.aiStatus === "report_pending" &&
        parseAiResult(previous)?.is_alert === true &&
        !parseAiResult(previous)?.incident_report;

      // Always accept status updates if analystStatus changed
      const analystStatusChanged =
        mapped.analystStatus !== undefined &&
        mapped.analystStatus !== previous.analystStatus;

      if (
        prevRank > nextRank &&
        !recoversMissingReport &&
        !analystStatusChanged
      ) {
        byId.set(key, previous);
      } else {
        byId.set(key, mapped);
      }
    } else {
      byId.set(key, mapped);
    }
  }

  return [...byId.values()]
    .sort(
      (a, b) =>
        (b.id ?? 0) - (a.id ?? 0) ||
        (timestampMs(b.timestamp) ?? 0) - (timestampMs(a.timestamp) ?? 0)
    )
    .slice(0, maxItems);
}

// ============================================================================
// Demo Preview Mode In-Memory State
// ============================================================================

const demoAlertsState: LogEvent[] = DEMO_ALERTS.map((item) => ({ ...item }));
const INITIAL_DEMO_OPEN_COUNT = DEMO_ALERTS.filter(
  (item) => (item.analystStatus ?? "open") === "open"
).length;

function cloneDemoAlerts(limit?: number): LogEvent[] {
  const slice =
    limit !== undefined ? demoAlertsState.slice(0, limit) : demoAlertsState;
  return slice.map((item) => ({ ...item }));
}

// ============================================================================
// Typed REST Fetchers
// ============================================================================

async function expectJson<T>(response: Response, label: string): Promise<T> {
  if (!response.ok) {
    let detail = `${label} returned ${response.status}`;
    try {
      const body = (await response.json()) as {
        error?: string;
        message?: string;
      };
      if (body?.error || body?.message) {
        detail = body.error || body.message || detail;
      }
    } catch {
      // keep status-based message
    }
    throw new Error(detail);
  }
  return (await response.json()) as T;
}

/** `GET /api/logs?limit=1000&hours=6` */
export async function fetchLogs(params?: {
  limit?: number;
  hours?: number;
}): Promise<LogEvent[]> {
  if (isDemoMode()) {
    return cloneDemoAlerts(params?.limit);
  }
  const search = new URLSearchParams();
  search.set("limit", String(params?.limit ?? 1000));
  if (params?.hours !== undefined) {
    search.set("hours", String(params.hours));
  } else {
    search.set("hours", "6");
  }
  const response = await apiFetch(`/api/logs?${search.toString()}`);
  return expectJson<LogEvent[]>(response, "GET /api/logs");
}

/** `GET /api/logs/alerts?limit=2000` */
export async function fetchAlerts(limit = 2000): Promise<LogEvent[]> {
  if (isDemoMode()) {
    return cloneDemoAlerts(limit);
  }
  const response = await apiFetch(`/api/logs/alerts?limit=${limit}`);
  return expectJson<LogEvent[]>(response, "GET /api/logs/alerts");
}

/** `GET /api/logs/{id}` (includes full `rawEvent`) */
export async function fetchLogDetail(id: number | string): Promise<LogEvent> {
  if (isDemoMode()) {
    const match = demoAlertsState.find((item) => String(item.id) === String(id));
    if (!match) {
      throw new Error(`Demo event ${id} not found.`);
    }
    return { ...match };
  }
  const response = await apiFetch(`/api/logs/${encodeURIComponent(String(id))}`);
  return expectJson<LogEvent>(response, `GET /api/logs/${id}`);
}

/** `GET /api/logs/context?processId=...&timestampNs=...` */
export async function fetchLogContext(
  processId: number,
  timestampNs: number
): Promise<LogEvent[]> {
  if (isDemoMode()) {
    const anchor = demoAlertsState.find((item) => item.processid === processId);
    const sameProcessOrHost = demoAlertsState.filter(
      (item) =>
        item.processid === processId ||
        item.parentProcessId === processId ||
        (anchor?.hostName && item.hostName === anchor.hostName)
    );
    const results =
      sameProcessOrHost.length > 0
        ? sameProcessOrHost
        : demoAlertsState.slice(0, 4);
    return results.slice(0, 6).map((item) => ({ ...item }));
  }
  const search = new URLSearchParams({
    processId: String(processId),
    timestampNs: String(timestampNs),
  });
  const response = await apiFetch(`/api/logs/context?${search.toString()}`);
  return expectJson<LogEvent[]>(response, "GET /api/logs/context");
}

/** `PUT /api/logs/{id}/status` */
export async function updateLogStatus(
  id: number | string,
  status: AnalystStatus
): Promise<LogEvent> {
  if (isDemoMode()) {
    const idx = demoAlertsState.findIndex(
      (item) => String(item.id) === String(id)
    );
    if (idx < 0) {
      throw new Error(`Demo event ${id} not found.`);
    }
    demoAlertsState[idx] = {
      ...demoAlertsState[idx],
      analystStatus: status,
    };
    return { ...demoAlertsState[idx] };
  }
  const response = await apiFetch(
    `/api/logs/${encodeURIComponent(String(id))}/status`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }
  );
  return expectJson<LogEvent>(response, `PUT /api/logs/${id}/status`);
}

/** `GET /api/logs/summary` */
export async function fetchSummary(): Promise<LogSummary> {
  if (isDemoMode()) {
    const currentOpen = demoAlertsState.filter(
      (item) => (item.analystStatus ?? "open") === "open"
    ).length;
    const openDelta = currentOpen - INITIAL_DEMO_OPEN_COUNT;
    return {
      ...DEMO_SUMMARY,
      openAlerts: Math.max(0, DEMO_SUMMARY.openAlerts + openDelta),
    };
  }
  const response = await apiFetch("/api/logs/summary");
  return expectJson<LogSummary>(response, "GET /api/logs/summary");
}

/** `GET /api/events/timeline?date=...&binMinutes=...` (server-side binning) */
export async function fetchEventsTimeline(params?: {
  date?: string;
  binMinutes?: number;
}): Promise<EventsTimeline> {
  if (isDemoMode()) {
    return {
      ...DEMO_TIMELINE,
      bins: DEMO_TIMELINE.bins.map((bin) => ({ ...bin })),
    };
  }
  const search = new URLSearchParams();
  if (params?.date) search.set("date", params.date);
  if (params?.binMinutes !== undefined) {
    search.set("binMinutes", String(params.binMinutes));
  }
  const qs = search.toString();
  const response = await apiFetch(
    qs ? `/api/events/timeline?${qs}` : "/api/events/timeline"
  );
  return expectJson<EventsTimeline>(response, "GET /api/events/timeline");
}

/** `GET /api/logs/timeline?buckets=12` (legacy timeline fallback) */
export async function fetchLegacyTimeline(
  buckets = 12
): Promise<LegacyTimeline> {
  const response = await apiFetch(`/api/logs/timeline?buckets=${buckets}`);
  return expectJson<LegacyTimeline>(response, "GET /api/logs/timeline");
}

/** `GET /api/mobile/dashboard` */
export async function fetchMobileDashboard(): Promise<MobileDashboard> {
  const response = await apiFetch("/api/mobile/dashboard");
  return expectJson<MobileDashboard>(response, "GET /api/mobile/dashboard");
}

/** `GET /api/mobile/threats?limit=20` */
export async function fetchMobileThreats(limit = 20): Promise<MobileThreat[]> {
  const response = await apiFetch(`/api/mobile/threats?limit=${limit}`);
  return expectJson<MobileThreat[]>(response, "GET /api/mobile/threats");
}

/** `POST /api/mobile/threats/{logId}/quarantine` */
export async function quarantineThreat(
  logId: number | string,
  quarantine = true
): Promise<QuarantineResponse> {
  if (isDemoMode()) {
    const nextStatus: AnalystStatus = quarantine ? "resolved" : "open";
    const idx = demoAlertsState.findIndex(
      (item) => String(item.id) === String(logId)
    );
    if (idx >= 0) {
      demoAlertsState[idx] = {
        ...demoAlertsState[idx],
        analystStatus: nextStatus,
      };
    }
    return {
      logId: Number(logId),
      handled: quarantine,
      analystStatus: nextStatus,
    };
  }
  const response = await apiFetch(
    `/api/mobile/threats/${encodeURIComponent(String(logId))}/quarantine`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quarantine }),
    }
  );
  return expectJson<QuarantineResponse>(
    response,
    `POST /api/mobile/threats/${logId}/quarantine`
  );
}

/** `GET /api/mobile/reports` */
export async function fetchMobileReports(): Promise<MobileReport[]> {
  if (isDemoMode()) {
    return [];
  }
  const response = await apiFetch("/api/mobile/reports");
  return expectJson<MobileReport[]>(response, "GET /api/mobile/reports");
}

/** `POST /api/mobile/reports/{reportKey}/checked` */
export async function toggleReportChecked(
  reportKey: string,
  checked: boolean
): Promise<ReportCheckedResponse> {
  const response = await apiFetch(
    `/api/mobile/reports/${encodeURIComponent(reportKey)}/checked`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checked }),
    }
  );
  return expectJson<ReportCheckedResponse>(
    response,
    `POST /api/mobile/reports/${reportKey}/checked`
  );
}

/** `GET /api/mobile/resources` */
export async function fetchResources(): Promise<ResourcesSnapshot> {
  if (isDemoMode()) {
    return {
      ...DEMO_RESOURCES,
      metrics: DEMO_RESOURCES.metrics.map((metric) => ({ ...metric })),
    };
  }
  const response = await apiFetch("/api/mobile/resources");
  return expectJson<ResourcesSnapshot>(response, "GET /api/mobile/resources");
}
