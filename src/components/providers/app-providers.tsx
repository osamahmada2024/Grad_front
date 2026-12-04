"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from "@tanstack/react-query";
import { Toaster } from "sonner";
import {
  SESSION_EVENT,
  fetchMe,
  getSession,
  setSession,
  signOut as authSignOut,
  signOutAll as authSignOutAll,
} from "@/lib/auth";
import { parseAiResult } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import {
  CyrexonSignalRManager,
  type SignalRConnectionState,
} from "@/lib/signalr";
import type {
  LogEvent,
  MobileReport,
  ResourcesSnapshot,
  Session,
  SessionUser,
} from "@/lib/types";

// ============================================================================
// Theme Context (dark/light persisted to localStorage + data-theme + .dark)
// ============================================================================

export type ThemeMode = "dark" | "light";

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
}

const THEME_STORAGE_KEY = "cyrexon.theme";
const THEME_EVENT = "cyrexon:theme-change";
const ThemeContext = createContext<ThemeContextValue | null>(null);

function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  if (theme === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
}

function getThemeSnapshot(): ThemeMode {
  if (typeof window === "undefined") return "dark";
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

function getServerThemeSnapshot(): ThemeMode {
  return "dark";
}

function subscribeTheme(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === THEME_STORAGE_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener(THEME_EVENT, onStoreChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(THEME_EVENT, onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    applyThemeToDocument(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage quota errors
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  }, []);

  const toggleTheme = useCallback(() => {
    const current = getThemeSnapshot();
    const next: ThemeMode = current === "dark" ? "light" : "dark";
    setTheme(next);
  }, [setTheme]);

  const value = useMemo(
    () => ({ theme, setTheme, toggleTheme }),
    [theme, setTheme, toggleTheme]
  );

  return (
    <ThemeContext.Provider value={value}>
      {children}
      <Toaster theme={theme} position="bottom-right" richColors closeButton />
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside <AppProviders>.");
  }
  return ctx;
}

// ============================================================================
// Auth Context (session state, /api/auth/me hydration, cross-tab sync)
// ============================================================================

interface AuthContextValue {
  session: Session | null;
  user: SessionUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSuperAdmin: boolean;
  syncSession: () => void;
  refreshUser: () => Promise<SessionUser | null>;
  signOut: () => Promise<void>;
  signOutAll: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSessionState] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const syncSession = useCallback(() => {
    setSessionState(getSession());
  }, []);

  const refreshUser = useCallback(async (): Promise<SessionUser | null> => {
    const current = getSession();
    if (!current) {
      setSessionState(null);
      return null;
    }
    const me = await fetchMe();
    if (!me) {
      setSessionState(getSession());
      return null;
    }
    const latest = getSession();
    if (latest) {
      setSession(
        latest.accessToken,
        latest.refreshToken,
        me,
        latest.accessTokenExpiresAt
      );
    }
    setSessionState(getSession());
    return me;
  }, []);

  // Initial hydration on mount
  useEffect(() => {
    let active = true;

    async function hydrate() {
      await Promise.resolve();
      if (!active) return;

      const initial = getSession();
      setSessionState(initial);

      if (!initial) {
        setIsLoading(false);
        return;
      }

      try {
        const me = await fetchMe();
        if (!active) return;
        const latest = getSession();
        if (me && latest) {
          setSession(
            latest.accessToken,
            latest.refreshToken,
            me,
            latest.accessTokenExpiresAt
          );
        }
        setSessionState(getSession());
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void hydrate();

    return () => {
      active = false;
    };
  }, []);

  // Same-tab session updates (e.g. silent refresh / 401 clear) & cross-tab sync
  useEffect(() => {
    const handleSessionChange = () => {
      setSessionState(getSession());
    };
    const handleStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key.startsWith("cyrexon.")
      ) {
        setSessionState(getSession());
      }
    };

    window.addEventListener(SESSION_EVENT, handleSessionChange);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(SESSION_EVENT, handleSessionChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const signOut = useCallback(async () => {
    await authSignOut();
    setSessionState(null);
    queryClient.clear();
  }, [queryClient]);

  const signOutAll = useCallback(async () => {
    await authSignOutAll();
    setSessionState(null);
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      isAuthenticated: Boolean(session?.accessToken),
      isLoading,
      isSuperAdmin: session?.user?.role === "super_admin",
      syncSession,
      refreshUser,
      signOut,
      signOutAll,
    }),
    [session, isLoading, syncSession, refreshUser, signOut, signOutAll]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AppProviders>.");
  }
  return ctx;
}

// ============================================================================
// Telemetry Context (SignalR live hub + React Query cache synchronization)
// ============================================================================

interface TelemetryContextValue {
  connected: boolean;
  connectionState: SignalRConnectionState;
  liveEnabled: boolean;
  lastEventAt: number | null;
  setLiveEnabled: (enabled: boolean) => void;
  toggleLive: () => void;
  reconnect: () => void;
}

const TelemetryContext = createContext<TelemetryContextValue | null>(null);

function upsertLogInList(
  list: LogEvent[] | undefined,
  incoming: LogEvent,
  maxItems = 1000
): LogEvent[] {
  if (!list) return [incoming];
  if (incoming.id === undefined) {
    return [incoming, ...list].slice(0, maxItems);
  }
  const index = list.findIndex((item) => item.id === incoming.id);
  if (index < 0) {
    return [incoming, ...list].slice(0, maxItems);
  }
  const next = [...list];
  next[index] = { ...next[index], ...incoming };
  return next;
}

export function TelemetryProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { isAuthenticated } = useAuth();
  const [connectionState, setConnectionState] =
    useState<SignalRConnectionState>("disconnected");
  const [liveEnabled, setLiveEnabledState] = useState(true);
  const [lastEventAt, setLastEventAt] = useState<number | null>(null);

  const liveRef = useRef(true);
  const managerRef = useRef<CyrexonSignalRManager | null>(null);
  const summaryRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  const scheduleSummaryAndTimelineRefresh = useCallback(() => {
    if (summaryRefreshTimerRef.current) {
      clearTimeout(summaryRefreshTimerRef.current);
    }
    summaryRefreshTimerRef.current = setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.logs.summary });
      void queryClient.invalidateQueries({ queryKey: ["events", "timeline"] });
      void queryClient.invalidateQueries({
        queryKey: ["logs", "legacy-timeline"],
      });
    }, 1200);
  }, [queryClient]);

  const syncLogIntoCache = useCallback(
    (log: LogEvent, refreshAggregates: boolean) => {
      if (!liveRef.current) return;
      setLastEventAt(Date.now());

      // Update any active logs list queries
      queryClient.setQueriesData<LogEvent[]>(
        { queryKey: ["logs", "list"] },
        (current) => upsertLogInList(current, log, 1000)
      );

      // Update alerts list if this log is an AI alert (or already in the alerts cache)
      const parsed = parseAiResult(log);
      queryClient.setQueriesData<LogEvent[]>(
        { queryKey: ["logs", "alerts"] },
        (current) => {
          if (!current) return current;
          const exists =
            log.id !== undefined && current.some((item) => item.id === log.id);
          if (parsed?.is_alert === true || exists) {
            return upsertLogInList(current, log, 2000);
          }
          return current;
        }
      );

      // Update detail cache if open
      if (log.id !== undefined) {
        queryClient.setQueryData<LogEvent>(
          queryKeys.logs.detail(log.id),
          (current) => (current ? { ...current, ...log } : current)
        );
      }

      if (refreshAggregates) {
        scheduleSummaryAndTimelineRefresh();
      }
    },
    [queryClient, scheduleSummaryAndTimelineRefresh]
  );

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    const manager = new CyrexonSignalRManager({
      onStateChange: (state) => setConnectionState(state),
      onEventCreated: (envelope) => syncLogIntoCache(envelope.data, true),
      onEventUpdated: (envelope) => syncLogIntoCache(envelope.data, true),
      onEventAnalyzed: (envelope) => syncLogIntoCache(envelope.data, true),
      onResourceUpdated: (envelope) => {
        if (!liveRef.current) return;
        setLastEventAt(Date.now());
        queryClient.setQueryData<ResourcesSnapshot>(
          queryKeys.mobile.resources,
          envelope.data
        );
      },
      onMitigationCreated: () => {
        if (!liveRef.current) return;
        setLastEventAt(Date.now());
        void queryClient.invalidateQueries({
          queryKey: queryKeys.mobile.dashboard,
        });
        void queryClient.invalidateQueries({
          queryKey: ["mobile", "threats"],
        });
      },
      onReportUpdated: (envelope) => {
        if (!liveRef.current) return;
        setLastEventAt(Date.now());
        const updated = envelope.data;
        queryClient.setQueryData<MobileReport[]>(
          queryKeys.mobile.reports,
          (current) => {
            if (!current) return current;
            return current.map((report) =>
              report.reportKey === updated.reportKey
                ? {
                    ...report,
                    isChecked: updated.isChecked,
                    checkedAt: updated.checkedAt,
                    checkedBy: updated.checkedBy,
                  }
                : report
            );
          }
        );
      },
      onReconnected: () => {
        if (!liveRef.current) return;
        void queryClient.invalidateQueries({ queryKey: queryKeys.logs.all });
        void queryClient.invalidateQueries({
          queryKey: ["events", "timeline"],
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.mobile.resources,
        });
      },
    });

    managerRef.current = manager;
    void manager.start();

    return () => {
      if (summaryRefreshTimerRef.current) {
        clearTimeout(summaryRefreshTimerRef.current);
        summaryRefreshTimerRef.current = null;
      }
      managerRef.current = null;
      void manager.stop();
    };
  }, [isAuthenticated, queryClient, syncLogIntoCache]);

  const setLiveEnabled = useCallback(
    (enabled: boolean) => {
      liveRef.current = enabled;
      setLiveEnabledState(enabled);
      if (enabled) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.logs.all });
        void queryClient.invalidateQueries({
          queryKey: ["events", "timeline"],
        });
      }
    },
    [queryClient]
  );

  const toggleLive = useCallback(() => {
    setLiveEnabled(!liveRef.current);
  }, [setLiveEnabled]);

  const reconnect = useCallback(() => {
    void managerRef.current?.reconnect();
  }, []);

  const effectiveConnectionState: SignalRConnectionState = isAuthenticated
    ? connectionState
    : "disconnected";

  const value = useMemo<TelemetryContextValue>(
    () => ({
      connected: effectiveConnectionState === "connected",
      connectionState: effectiveConnectionState,
      liveEnabled,
      lastEventAt,
      setLiveEnabled,
      toggleLive,
      reconnect,
    }),
    [
      effectiveConnectionState,
      liveEnabled,
      lastEventAt,
      setLiveEnabled,
      toggleLive,
      reconnect,
    ]
  );

  return (
    <TelemetryContext.Provider value={value}>
      {children}
    </TelemetryContext.Provider>
  );
}

export function useTelemetry(): TelemetryContextValue {
  const ctx = useContext(TelemetryContext);
  if (!ctx) {
    throw new Error("useTelemetry must be used inside <AppProviders>.");
  }
  return ctx;
}

// ============================================================================
// Root AppProviders Wrapper
// ============================================================================

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <TelemetryProvider>{children}</TelemetryProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
