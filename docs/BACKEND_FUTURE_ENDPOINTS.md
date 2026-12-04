# Cyroxen — Future & Optional Backend Endpoints Specification

> **Audience**: Cyroxen Backend Team (`.NET` Controllers & SignalR `LogHub`)  
> **Baseline**: Extends `Cyrexon_API_Reference.json` (v2026-11-29)  
> **Purpose**: Every core web endpoint in `Cyrexon_API_Reference.json` is already wired in the frontend. This specification documents the **optional next-phase endpoints** that move currently client-side/UI-only capabilities (Custom Reports, Host-Level Topology Actions, Investigation Notes, and Audit Logs) into persistent backend storage, plus the production hardening checklist.

---

## 1. Shared Conventions (Match Existing API)

All new endpoints **MUST** follow the `/api/auth/*` envelope convention already established in `Cyrexon_API_Reference.json`:

```json
{
  "success": true,
  "message": "Human-readable status message safe for toast notifications.",
  "data": {},
  "code": "optional_machine_code_on_error_only"
}
```

- **Auth**: `Authorization: Bearer <accessToken>` (JWT, 15 min). The Cyroxen frontend (`src/lib/auth.ts` → `apiFetch`) already attaches this header and performs single-flight silent refresh on `401`.
- **Roles**: `analyst` (standard SOC operations) | `super_admin` (destructive/org-wide admin actions).
- **Timestamps**: ISO-8601 UTC (`2026-11-30T15:30:00Z`).
- **Real-Time Broadcasts**: SignalR `/logs` hub envelope:
  ```json
  {
    "type": "<event_name>",
    "id": "string | number",
    "ts": "2026-11-30T15:30:00Z",
    "data": {}
  }
  ```

---

## 2. Priority 1 — Custom SOC Reports API (`/api/reports`)

Currently, the **Reports** page (`/reports`) persists scheduled period reports via `GET /api/mobile/reports` & `POST /api/mobile/reports/{key}/checked`, while custom reports created via **`Create report`** are stored in browser `localStorage` (`cyrexon.customReports`). Adding these endpoints syncs custom reports across devices and analysts.

### 2.1 List Custom Reports
- **Method & Path**: `GET /api/reports?limit=50`
- **Auth**: `jwt` (`analyst` | `super_admin`)
- **Response `200`**:
  ```json
  {
    "success": true,
    "message": "Reports loaded.",
    "data": [
      {
        "id": "rep_01J...",
        "reportKey": "custom:20261130-01",
        "title": "Q4 Critical Triage Executive Brief",
        "timeframe": "Last 24 hours",
        "severityScope": "critical_high",
        "summary": "19 critical and 34 high alerts across 5 monitored hosts.",
        "markdown": "# Q4 Critical Triage Executive Brief\n\n...",
        "alertCount": 53,
        "createdBy": {
          "id": 1,
          "email": "analyst@cyrexon.ai",
          "displayName": "Osama Hamada"
        },
        "createdAt": "2026-11-30T14:20:00Z"
      }
    ]
  }
  ```

### 2.2 Create Custom Report
- **Method & Path**: `POST /api/reports`
- **Auth**: `jwt` (`analyst` | `super_admin`)
- **Request Body**:
  ```json
  {
    "title": "Q4 Critical Triage Executive Brief",
    "timeframe": "Last 24 hours",
    "severityScope": "all | critical_high | critical_only",
    "summary": "Optional short summary for the card preview",
    "markdown": "# Q4 Critical Triage Executive Brief\n\n...",
    "alertCount": 53
  }
  ```
- **Response `201`**: Returns the created report object inside `{ success, message, data }`.
- **Errors**: `400 validation_error` (missing `title` or `markdown`).
- **Side Effects**: Broadcasts `report.created` on SignalR `/logs`.

### 2.3 Get Single Custom Report
- **Method & Path**: `GET /api/reports/{id}`
- **Auth**: `jwt` (`analyst` | `super_admin`)
- **Response `200`**: Single report object.
- **Errors**: `404 not_found`.

### 2.4 Delete Custom Report
- **Method & Path**: `DELETE /api/reports/{id}`
- **Auth**: `jwt` (creator or `super_admin`)
- **Response `200`**: `{ "success": true, "message": "Report deleted.", "data": null }`
- **Errors**: `403 forbidden`, `404 not_found`.
- **Side Effects**: Broadcasts `report.deleted` with `{ "id": "rep_01J..." }`.

---

## 3. Priority 1 — Host & Network Topology Response API (`/api/hosts`)

Currently, the **Network Topology** page (`/topology`) derives hosts from `/api/logs` + `/api/logs/alerts` and wires `Investigate`, `Quarantine`, and `Unblock` to per-alert endpoints (`PUT /api/logs/{id}/status` and `POST /api/mobile/threats/{logId}/quarantine`), while `Monitor` and `Suspend 30m` are UI-only actions. These endpoints elevate response actions to the **host/asset level**.

### 3.1 List Monitored Hosts & States
- **Method & Path**: `GET /api/hosts`
- **Auth**: `jwt` (`analyst` | `super_admin`)
- **Response `200`**:
  ```json
  {
    "success": true,
    "message": "Hosts loaded.",
    "data": [
      {
        "hostName": "prod-api-01",
        "zone": "priority_asset | core_gateway | user_endpoint",
        "ipAddress": "10.0.14.22",
        "os": "Ubuntu 24.04 LTS",
        "status": "healthy | monitored | suspended | quarantined",
        "monitored": true,
        "suspendedUntil": null,
        "quarantined": false,
        "openAlerts": 4,
        "criticalAlerts": 2,
        "lastSeenAt": "2026-11-30T15:25:00Z"
      }
    ]
  }
  ```

### 3.2 Toggle Enhanced Monitoring (`Monitor` button)
- **Method & Path**: `POST /api/hosts/{hostName}/monitor`
- **Auth**: `jwt` (`analyst` | `super_admin`)
- **Request Body**:
  ```json
  {
    "enabled": true,
    "reason": "Elevated outbound DNS beacons observed"
  }
  ```
- **Response `200`**: Updated host object (`status: "monitored"`, `monitored: true`).
- **Side Effects**: Broadcasts `host.status_updated` on SignalR `/logs`.

### 3.3 Temporary Host Suspension (`Suspend 30m` button)
- **Method & Path**: `POST /api/hosts/{hostName}/suspend`
- **Auth**: `jwt` (`analyst` | `super_admin`)
- **Request Body**:
  ```json
  {
    "durationMinutes": 30,
    "reason": "Containment during lateral movement investigation"
  }
  ```
- **Response `200`**:
  ```json
  {
    "success": true,
    "message": "Host prod-api-01 suspended for 30 minutes.",
    "data": {
      "hostName": "prod-api-01",
      "status": "suspended",
      "suspendedUntil": "2026-11-30T15:55:00Z"
    }
  }
  ```
- **Errors**: `400 invalid_duration` (must be `5..1440`), `404 host_not_found`.
- **Side Effects**: Broadcasts `host.status_updated` + `mitigation.created`.

### 3.4 Host-Level Quarantine & Unblock
- **Method & Path**:
  - `POST /api/hosts/{hostName}/quarantine` — Request: `{ "reason": "Confirmed C2 beacon" }`
  - `POST /api/hosts/{hostName}/unblock` — Request: `{ "reason": "False positive verified" }`
- **Auth**: `jwt` (`analyst` | `super_admin`)
- **Response `200`**: Updated host object (`quarantined: true | false`, `suspendedUntil: null`, `status: "quarantined" | "healthy"`).
- **Side Effects**: Broadcasts `host.status_updated` + `mitigation.created`.

### 3.5 Persist Custom Topology Graph Layout *(Optional)*
- **Method & Path**: `GET /api/hosts/topology-layout` and `PUT /api/hosts/topology-layout`
- **Auth**: `jwt`
- **Request Body (`PUT`)**:
  ```json
  {
    "positions": {
      "prod-api-01": { "xRatio": 0.18, "yRatio": 0.32 },
      "core-gateway": { "xRatio": 0.50, "yRatio": 0.50 }
    }
  }
  ```
- **Notes**: Storing normalized `0..1` ratios ensures the saved layout works cleanly across any screen width without horizontal overflow.

---

## 4. Priority 2 — Investigation Notes / Comments (`/api/logs/{id}/notes`)

Allows analysts to leave shift-handoff notes inside the **Alert Investigation Drawer** (`src/components/alerts/alert-drawer.tsx`).

### 4.1 List Notes for a Log/Alert
- **Method & Path**: `GET /api/logs/{id}/notes`
- **Auth**: `jwt`
- **Response `200`**:
  ```json
  {
    "success": true,
    "data": [
      {
        "id": 104,
        "logId": 2931,
        "body": "Confirmed legitimate CI deployment runner; marking false positive.",
        "author": {
          "id": 1,
          "email": "analyst@cyrexon.ai",
          "displayName": "Osama Hamada"
        },
        "createdAt": "2026-11-30T15:10:00Z"
      }
    ]
  }
  ```

### 4.2 Add Investigation Note
- **Method & Path**: `POST /api/logs/{id}/notes`
- **Auth**: `jwt`
- **Request Body**: `{ "body": "Escalated to infrastructure team for host isolation." }`
- **Response `201`**: Created note object.
- **Errors**: `400 empty_note`, `404 log_not_found`.

---

## 5. Priority 3 — Super Admin Audit Trail (`/api/audit`)

Provides a compliance-ready log of security-sensitive actions (triage status changes, quarantines, host suspensions, session revocations, MFA changes, report reviews).

- **Method & Path**: `GET /api/audit?limit=100&actor=&action=&from=&to=`
- **Auth**: `jwt` + **`super_admin`** (`403 forbidden` for non-super-admins)
- **Response `200`**:
  ```json
  {
    "success": true,
    "data": [
      {
        "id": 8841,
        "actorEmail": "hmsosama773@gmail.com",
        "actorRole": "super_admin",
        "action": "host.quarantine | alert.status_updated | session.revoked | mfa.disabled | report.checked",
        "targetType": "host | log | session | user | report",
        "targetId": "prod-api-01",
        "metadata": { "previousStatus": "open", "newStatus": "resolved" },
        "ipAddress": "197.54.12.88",
        "createdAt": "2026-11-30T15:12:44Z"
      }
    ]
  }
  ```

---

## 6. Suggested Database Schema (EF Core / PostgreSQL)

```sql
-- 1. Custom Reports
CREATE TABLE custom_reports (
  id              TEXT PRIMARY KEY,
  report_key      TEXT NOT NULL UNIQUE,
  title           TEXT NOT NULL,
  timeframe       TEXT NOT NULL,
  severity_scope  TEXT NOT NULL,
  summary         TEXT NOT NULL,
  markdown        TEXT NOT NULL,
  alert_count     INTEGER NOT NULL DEFAULT 0,
  created_by_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Host Response States
CREATE TABLE host_states (
  host_name       TEXT PRIMARY KEY,
  zone            TEXT NOT NULL DEFAULT 'user_endpoint',
  ip_address      TEXT,
  os              TEXT,
  status          TEXT NOT NULL DEFAULT 'healthy',
  monitored       BOOLEAN NOT NULL DEFAULT FALSE,
  quarantined     BOOLEAN NOT NULL DEFAULT FALSE,
  suspended_until TIMESTAMPTZ,
  updated_by_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Investigation Notes
CREATE TABLE alert_notes (
  id              BIGSERIAL PRIMARY KEY,
  log_id          BIGINT NOT NULL,
  author_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  body            TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_alert_notes_log_id ON alert_notes(log_id);

-- 4. Security Audit Trail
CREATE TABLE audit_logs (
  id              BIGSERIAL PRIMARY KEY,
  actor_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_email     TEXT NOT NULL,
  actor_role      TEXT NOT NULL,
  action          TEXT NOT NULL,
  target_type     TEXT NOT NULL,
  target_id       TEXT NOT NULL,
  metadata_json   JSONB,
  ip_address      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at DESC);
```

---

## 7. Existing Production Hardening Checklist (From `Cyrexon_API_Reference.json`)

Before publishing to production, complete these 4 deferred items from `openHardeningItems`:

1. **Enable `[Authorize]` on `/api/logs/*` and `/api/mobile/*` GET endpoints**:
   - The Cyroxen Next.js frontend already sends `Authorization: Bearer <accessToken>` on every request via `apiFetch`, so turning `[Authorize]` on will work immediately with zero frontend changes.
2. **Add Production Google OAuth Redirect URIs (`cyrexon-soc` project)**:
   - Authorized redirect URI: `https://<backend-domain>/api/auth/google/callback`
   - Backend allowed web origin: `https://<frontend-domain>`
3. **Move AWS SES out of Sandbox Mode & Wire Cyroxen Email Templates**:
   - Drop in `email-templates/reset-password.html` for `/api/auth/forgot-password` and `email-templates/general-template.html` for security/MFA/alert notifications (see `email-templates/README.md`).
4. **CORS & WebSockets**:
   - Allow `https://<frontend-domain>` with credentials/headers (`Authorization`, `Content-Type`) and ensure reverse proxy (Render/AWS ALB/Nginx) forwards WebSocket upgrade headers for `/logs`.
