import * as signalR from "@microsoft/signalr";
import { getBackendUrl, getSignalrTicket } from "./auth";
import type {
  LogEvent,
  MitigationCreatedData,
  ReportUpdatedData,
  ResourcesSnapshot,
  SignalREnvelope,
} from "./types";

// ============================================================================
// Cyroxen SignalR Hub Manager
// Connects to `${backendUrl}/logs?ticket=...` via GET /api/auth/signalr-ticket,
// auto-cycles 60s before `accessExpiresAt`, sends periodic `ping` heartbeats,
// and deduplicates incoming envelopes.
// ============================================================================

export type SignalRConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting";

export interface SignalRHandlers {
  onEventCreated?: (envelope: SignalREnvelope<LogEvent>) => void;
  onEventUpdated?: (envelope: SignalREnvelope<LogEvent>) => void;
  onEventAnalyzed?: (envelope: SignalREnvelope<LogEvent>) => void;
  onResourceUpdated?: (envelope: SignalREnvelope<ResourcesSnapshot>) => void;
  onMitigationCreated?: (
    envelope: SignalREnvelope<MitigationCreatedData>
  ) => void;
  onReportUpdated?: (envelope: SignalREnvelope<ReportUpdatedData>) => void;
  onStateChange?: (state: SignalRConnectionState) => void;
  onReconnected?: () => void;
}

const MAX_SEEN_IDS = 500;
const PING_INTERVAL_MS = 45_000;
const RETRY_TICKET_DELAY_MS = 10_000;

export class CyrexonSignalRManager {
  private hub: signalR.HubConnection | null = null;
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private disposed = false;
  private state: SignalRConnectionState = "disconnected";
  private seenKeys: string[] = [];
  private seenSet = new Set<string>();
  private handlers: SignalRHandlers;

  constructor(handlers: SignalRHandlers) {
    this.handlers = handlers;
  }

  public updateHandlers(handlers: SignalRHandlers): void {
    this.handlers = handlers;
  }

  public getState(): SignalRConnectionState {
    return this.state;
  }

  private setState(next: SignalRConnectionState): void {
    if (this.state === next) return;
    this.state = next;
    this.handlers.onStateChange?.(next);
  }

  private isDuplicate(envelope: SignalREnvelope<unknown>): boolean {
    const key = `${envelope.type}:${String(envelope.id)}:${envelope.ts ?? ""}`;
    if (this.seenSet.has(key)) return true;
    this.seenSet.add(key);
    this.seenKeys.push(key);
    if (this.seenKeys.length > MAX_SEEN_IDS) {
      const evicted = this.seenKeys.shift();
      if (evicted) this.seenSet.delete(evicted);
    }
    return false;
  }

  private clearTimers(): void {
    if (this.expiryTimer) {
      clearTimeout(this.expiryTimer);
      this.expiryTimer = null;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public async start(): Promise<void> {
    this.disposed = false;
    await this.connectWithFreshTicket();
  }

  public async reconnect(): Promise<void> {
    if (this.disposed) return;
    await this.stopConnectionOnly();
    await this.connectWithFreshTicket();
  }

  public async stop(): Promise<void> {
    this.disposed = true;
    await this.stopConnectionOnly();
    this.setState("disconnected");
  }

  private async stopConnectionOnly(): Promise<void> {
    this.clearTimers();
    const current = this.hub;
    this.hub = null;
    if (current) {
      try {
        await current.stop();
      } catch {
        // ignore stop errors on already-closed connections
      }
    }
  }

  private async connectWithFreshTicket(): Promise<void> {
    if (this.disposed) return;
    this.clearTimers();
    this.setState("connecting");

    const ticketResponse = await getSignalrTicket().catch(() => null);
    if (this.disposed) return;

    if (!ticketResponse?.ticket) {
      this.setState("disconnected");
      this.retryTimer = setTimeout(() => {
        if (!this.disposed) void this.connectWithFreshTicket();
      }, RETRY_TICKET_DELAY_MS);
      return;
    }

    const hubUrl = `${getBackendUrl()}/logs?ticket=${encodeURIComponent(ticketResponse.ticket)}`;

    const connection = new signalR.HubConnectionBuilder()
      .withUrl(hubUrl)
      .withAutomaticReconnect([0, 2000, 5000, 10_000, 30_000])
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    this.bindEvents(connection);
    this.hub = connection;

    try {
      await connection.start();
      if (this.disposed) {
        await connection.stop().catch(() => undefined);
        return;
      }
      this.setState("connected");
      this.startPingHeartbeat(connection);
      this.scheduleExpiryCycle(ticketResponse.accessExpiresAt);
    } catch {
      if (this.disposed) return;
      this.setState("disconnected");
      this.retryTimer = setTimeout(() => {
        if (!this.disposed) void this.connectWithFreshTicket();
      }, RETRY_TICKET_DELAY_MS);
    }
  }

  private bindEvents(connection: signalR.HubConnection): void {
    connection.on("event.created", (envelope: SignalREnvelope<LogEvent>) => {
      if (!envelope?.data || this.isDuplicate(envelope)) return;
      this.handlers.onEventCreated?.(envelope);
    });

    connection.on("event.updated", (envelope: SignalREnvelope<LogEvent>) => {
      if (!envelope?.data || this.isDuplicate(envelope)) return;
      this.handlers.onEventUpdated?.(envelope);
    });

    connection.on("event.analyzed", (envelope: SignalREnvelope<LogEvent>) => {
      if (!envelope?.data || this.isDuplicate(envelope)) return;
      this.handlers.onEventAnalyzed?.(envelope);
    });

    connection.on(
      "resource.updated",
      (envelope: SignalREnvelope<ResourcesSnapshot>) => {
        if (!envelope?.data || this.isDuplicate(envelope)) return;
        this.handlers.onResourceUpdated?.(envelope);
      }
    );

    connection.on(
      "mitigation.created",
      (envelope: SignalREnvelope<MitigationCreatedData>) => {
        if (!envelope?.data || this.isDuplicate(envelope)) return;
        this.handlers.onMitigationCreated?.(envelope);
      }
    );

    connection.on(
      "report.updated",
      (envelope: SignalREnvelope<ReportUpdatedData>) => {
        if (!envelope?.data || this.isDuplicate(envelope)) return;
        this.handlers.onReportUpdated?.(envelope);
      }
    );

    connection.onreconnecting(() => {
      if (!this.disposed) this.setState("reconnecting");
    });

    connection.onreconnected(() => {
      if (this.disposed) return;
      this.setState("connected");
      this.handlers.onReconnected?.();
    });

    connection.onclose(() => {
      if (this.disposed) return;
      if (this.hub === connection) {
        this.setState("disconnected");
        this.retryTimer = setTimeout(() => {
          if (!this.disposed) void this.connectWithFreshTicket();
        }, RETRY_TICKET_DELAY_MS);
      }
    });
  }

  private startPingHeartbeat(connection: signalR.HubConnection): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if (
        this.disposed ||
        this.hub !== connection ||
        connection.state !== signalR.HubConnectionState.Connected
      ) {
        return;
      }
      void connection.invoke("ping").catch(() => {
        // Server aborts expired connections on ping; onclose/reconnect handles recovery
      });
    }, PING_INTERVAL_MS);
  }

  private scheduleExpiryCycle(accessExpiresAt: string): void {
    const expiresAtMs = Date.parse(accessExpiresAt);
    if (!Number.isFinite(expiresAtMs)) return;

    // Reconnect with a fresh ticket ~60s before accessExpiresAt (minimum 30s)
    const waitMs = Math.max(30_000, expiresAtMs - Date.now() - 60_000);
    this.expiryTimer = setTimeout(() => {
      if (!this.disposed) {
        void this.reconnect();
      }
    }, waitMs);
  }
}
