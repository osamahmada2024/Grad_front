// ============================================================================
// Cyroxen — Canonical TanStack Query Keys
// ============================================================================

export const queryKeys = {
  auth: {
    me: ["auth", "me"] as const,
    sessions: ["auth", "sessions"] as const,
  },
  logs: {
    all: ["logs"] as const,
    list: (params?: { limit?: number; hours?: number }) =>
      ["logs", "list", params?.limit ?? 1000, params?.hours ?? 6] as const,
    alerts: (limit = 2000) => ["logs", "alerts", limit] as const,
    detail: (id: number | string) => ["logs", "detail", id] as const,
    context: (processId: number, timestampNs: number) =>
      ["logs", "context", processId, timestampNs] as const,
    summary: ["logs", "summary"] as const,
    legacyTimeline: (buckets = 12) =>
      ["logs", "legacy-timeline", buckets] as const,
  },
  events: {
    timeline: (params?: { date?: string; binMinutes?: number }) =>
      [
        "events",
        "timeline",
        params?.date ?? "trailing-24h",
        params?.binMinutes ?? 120,
      ] as const,
  },
  mobile: {
    dashboard: ["mobile", "dashboard"] as const,
    threats: (limit = 20) => ["mobile", "threats", limit] as const,
    reports: ["mobile", "reports"] as const,
    resources: ["mobile", "resources"] as const,
  },
} as const;
