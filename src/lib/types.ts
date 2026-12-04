// ============================================================================
// Cyroxen (Cyroxen.ai) — Canonical TypeScript Types
// Single source of truth: Cyrexon_API_Reference.json
// ============================================================================

export type UserRole = "analyst" | "super_admin" | (string & {});

export interface SessionUser {
  id: number;
  email: string;
  displayName?: string | null;
  photoUrl?: string | null;
  role: UserRole;
  mfaEnabled?: boolean;
  lastLoginAt?: string | null;
}

export interface Session {
  accessToken: string;
  refreshToken: string | null;
  accessTokenExpiresAt?: string | null;
  user: SessionUser;
}

export interface TokenPair {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string | null;
  user: SessionUser;
}

export interface AuthEnvelope<T = unknown> {
  success: boolean;
  message?: string;
  data?: T | null;
  code?: string;
}

export type LoginOutcome =
  | { ok: true; user?: SessionUser }
  | { mfaTicket: string; setup?: boolean; user?: SessionUser }
  | { error: string; code?: string };

export type CallbackOutcome =
  | { ok: true }
  | { mfaTicket: string; setup?: boolean }
  | { error: string }
  | null;

export interface SessionRow {
  id: number;
  createdAt: string;
  expiresAt: string;
  isMine: boolean;
  user: SessionUser;
}

export interface SignalRTicketResponse {
  ticket: string;
  accessExpiresAt: string;
}

export interface MfaSetupInfo {
  secret: string;
  otpauthUri: string;
}

export interface ForgotPasswordResponse {
  expiresAt?: string;
  devResetToken?: string | null;
}

// ============================================================================
// Logs, AI Analysis, MITRE ATT&CK, and Alerts
// ============================================================================

export type Severity = "critical" | "high" | "medium" | "low";

export type AnalystStatus =
  | "open"
  | "investigating"
  | "resolved"
  | "false_positive";

export type AiStatus =
  | "legacy"
  | "pending"
  | "processing"
  | "report_pending"
  | "completed"
  | "failed";

export interface LogEvent {
  id?: number;
  processid: number;
  threadId: number;
  parentProcessId: number;
  userId: number;
  mountNamespace: number;
  eventId: number;
  argsNum: number;
  returnValue: number;
  sus?: number | null;
  evil?: number | null;
  timestamp?: number | null;
  eventName?: string | null;
  comm?: string | null;
  hostName?: string | null;
  analystStatus?: AnalystStatus;
  aiStatus?: AiStatus;
  aiResult?: string | null;
  rawEvent?: string | null;
}

export type AssessmentKind = "rule_alert" | "model_alert" | "benign";

export interface AiAssessment {
  kind?: AssessmentKind;
  label?: string;
  reason?: string;
  requires_triage?: boolean;
}

export interface RuleMatchEvidence {
  level?: string;
  tags?: string[];
  description?: string;
  events?: unknown[];
}

export interface RuleMatch {
  title?: string;
  rule_id?: string;
  evidence?: RuleMatchEvidence;
}

export interface RelatedEvent {
  timestamp?: string;
  process_id?: number;
  relation?: string;
  event_name?: string;
  process_name?: string;
  event_id?: number;
  return_value?: number;
}

export interface AiWorkflowStep {
  node: string;
  finished_at?: string;
}

export interface AiResultParsed {
  status?: string;
  is_alert?: boolean;
  assessment?: AiAssessment;
  alert?: {
    anomaly_score?: number;
    model?: string;
    timestamp?: string;
  };
  incident_report?: string | null;
  incident_report_error?: string | null;
  related_event_count?: number;
  related_events?: RelatedEvent[];
  rule_matches?: RuleMatch[];
  steps?: AiWorkflowStep[];
  error?: string;
}

export interface MitreMapping {
  tactic: string;
  technique: string;
  ruleTitle: string;
  ruleId: string;
}

export interface EventAssessment {
  label: string;
  hint: string;
  badgeClass: Severity | "model-alert" | "neutral";
  requiresTriage: boolean;
}

export interface Alert extends LogEvent {
  alertId: string;
  severity: Severity | null;
  score: number;
  title: string;
  tactic: string;
  technique: string;
  status: AnalystStatus;
  receivedAt: number;
}

// ============================================================================
// Dashboard Summary & Timelines
// ============================================================================

export interface LogSummary {
  total: number;
  today: number;
  alerts: number;
  openAlerts: number;
}

export interface TimelineBin {
  start: string;
  end: string;
  total: number;
  alerts: number;
}

export interface EventsTimeline {
  date: string;
  binMinutes: number;
  start: string;
  end: string;
  bins: TimelineBin[];
}

export interface LegacyTimelineBucket {
  startTimestamp: number;
  count: number;
}

export interface LegacyTimeline {
  total: number;
  timestamped: number;
  minTimestamp: number | null;
  maxTimestamp: number | null;
  buckets: LegacyTimelineBucket[];
}

// ============================================================================
// Mobile Feed & Infrastructure Resources
// ============================================================================

export interface MobileDashboardBin {
  hourLabel: string;
  alerts: number;
  actions: number;
}

export interface MobileDashboardEvent {
  time: string;
  title: string;
  status: "active" | "pending" | "resolved" | (string & {});
  detail: string;
  action: string;
}

export interface MobileDashboard {
  alertsToday: number;
  actionsToday: number;
  timelineWindow: string;
  totalAlertsInWindow: number;
  responseActionsInWindow: number;
  bins: MobileDashboardBin[];
  events: MobileDashboardEvent[];
}

export interface MobileThreat {
  logId: number;
  title: string;
  host: string;
  severity: "critical" | "high" | "medium" | (string & {});
  handled: boolean;
  detectedAt: string;
  aiLabel: string;
}

export interface QuarantineResponse {
  logId: number;
  handled: boolean;
  analystStatus: AnalystStatus;
}

export interface MobileReport {
  reportKey: string;
  title: string;
  range: string;
  alerts: number;
  isChecked: boolean;
  checkedAt: string | null;
  checkedBy: string | null;
}

export interface ReportCheckedResponse {
  reportKey: string;
  isChecked: boolean;
  checkedAt: string | null;
  checkedBy: string | null;
}

export interface ResourceMetric {
  title: string;
  value: string;
  ratio: number;
  detail: string;
}

export interface ResourcesSnapshot {
  operationalServices: number;
  monitoredResources: number;
  metrics: ResourceMetric[];
}

// ============================================================================
// SignalR Live Hub Events
// ============================================================================

export type SignalREventType =
  | "event.created"
  | "event.updated"
  | "event.analyzed"
  | "resource.updated"
  | "mitigation.created"
  | "report.updated";

export interface SignalREnvelope<T = unknown> {
  type: SignalREventType | (string & {});
  id: number | string;
  ts: string;
  data: T;
}

export interface MitigationCreatedData {
  logId: number;
  action: string;
  host: string;
  at: string;
}

export interface ReportUpdatedData {
  reportKey: string;
  isChecked: boolean;
  checkedAt: string | null;
  checkedBy: string | null;
}
