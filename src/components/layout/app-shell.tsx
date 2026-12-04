"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertOctagon,
  Bell,
  FileText,
  LayoutGrid,
  Menu,
  Moon,
  Network,
  Pause,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Sun,
  Users,
  X,
} from "lucide-react";
import {
  useAuth,
  useTelemetry,
  useTheme,
} from "@/components/providers/app-providers";
import { isDemoMode } from "@/lib/auth";
import { CyrexonLoader } from "@/components/ui/cyrexon-loader";
import {
  eventHost,
  fetchAlerts,
  fetchSummary,
  formatTimestamp,
  toAlert,
} from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { SeverityBadge } from "@/components/ui/severity-badge";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  badge?: number;
}

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name?.trim() || email?.trim() || "U").split(/[\s@._-]+/);
  if (source.length >= 2) {
    return `${source[0][0] ?? ""}${source[1][0] ?? ""}`.toUpperCase();
  }
  return (source[0]?.slice(0, 2) || "U").toUpperCase();
}

function formatRoleLabel(role?: string | null): string {
  if (!role) return "SOC Analyst";
  if (role === "super_admin") return "Super Admin";
  if (role === "analyst") return "SOC Analyst";
  return role
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

export function AppShell({
  children,
  globalSearch,
  onGlobalSearchChange,
}: {
  children: React.ReactNode;
  globalSearch?: string;
  onGlobalSearchChange?: (q: string) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const { session, user, isAuthenticated, isLoading } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { connected, connectionState, liveEnabled, toggleLive, reconnect } =
    useTelemetry();

  const [mobileMenuPath, setMobileMenuPath] = useState<string | null>(null);
  const [notificationsPath, setNotificationsPath] = useState<string | null>(
    null
  );
  const [localSearch, setLocalSearch] = useState("");
  const notifContainerRef = useRef<HTMLDivElement | null>(null);

  const mobileMenuOpen = mobileMenuPath === pathname;
  const notificationsOpen = notificationsPath === pathname;
  const setMobileMenuOpen = (open: boolean) =>
    setMobileMenuPath(open ? pathname : null);
  const setNotificationsOpen = (
    next: boolean | ((prev: boolean) => boolean)
  ) => {
    setNotificationsPath((prevPath) => {
      const currentOpen = prevPath === pathname;
      const targetOpen = typeof next === "function" ? next(currentOpen) : next;
      return targetOpen ? pathname : null;
    });
  };

  const searchValue =
    globalSearch !== undefined ? globalSearch : localSearch;

  // Auth guard: redirect unauthenticated users to /login
  useEffect(() => {
    if (!isLoading && !session) {
      router.replace("/login");
    }
  }, [isLoading, session, router]);

  // Close notifications popover on outside click or Escape
  useEffect(() => {
    if (!notificationsOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        notifContainerRef.current &&
        !notifContainerRef.current.contains(event.target as Node)
      ) {
        setNotificationsPath(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNotificationsPath(null);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [notificationsOpen]);

  const { data: summary } = useQuery({
    queryKey: queryKeys.logs.summary,
    queryFn: fetchSummary,
    enabled: isAuthenticated,
    staleTime: 20_000,
  });

  const { data: rawAlerts } = useQuery({
    queryKey: queryKeys.logs.alerts(2000),
    queryFn: () => fetchAlerts(2000),
    enabled: isAuthenticated && notificationsOpen,
    staleTime: 20_000,
  });

  const recentAlerts = useMemo(() => {
    if (!rawAlerts?.length) return [];
    return rawAlerts.slice(0, 6).map(toAlert);
  }, [rawAlerts]);

  const openAlertsCount = summary?.openAlerts ?? 0;

  const navItems: NavItem[] = useMemo(() => {
    const base: NavItem[] = [
      { label: "Overview", href: "/", icon: LayoutGrid },
      {
        label: "Alerts",
        href: "/alerts",
        icon: AlertOctagon,
        badge: openAlertsCount > 0 ? openAlertsCount : undefined,
      },
      { label: "MITRE ATT&CK", href: "/mitre", icon: ShieldAlert },
      { label: "Network Topology", href: "/topology", icon: Network },
      { label: "Reports", href: "/reports", icon: FileText },
    ];
    if (session?.user.role === "super_admin") {
      base.push({ label: "Sessions", href: "/sessions", icon: Users });
    }
    return base;
  }, [openAlertsCount, session?.user.role]);

  const streamStatus: "LIVE" | "PAUSED" | "STANDBY" = !liveEnabled
    ? "PAUSED"
    : connected
      ? "LIVE"
      : "STANDBY";

  const streamDotClass =
    streamStatus === "LIVE"
      ? "bg-[var(--low)]"
      : streamStatus === "PAUSED"
        ? "bg-[var(--medium)]"
        : "bg-[var(--text-secondary)]";

  const streamTextClass =
    streamStatus === "LIVE"
      ? "text-[var(--low)]"
      : streamStatus === "PAUSED"
        ? "text-[var(--medium)]"
        : "text-[var(--text-secondary)]";

  const handleSearchChange = (value: string) => {
    if (onGlobalSearchChange) {
      onGlobalSearchChange(value);
    } else {
      setLocalSearch(value);
    }
  };

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!onGlobalSearchChange && searchValue.trim()) {
      router.push(`/alerts?q=${encodeURIComponent(searchValue.trim())}`);
    }
  };

  // Clean hydration / redirect guard state
  if (isLoading || !session) {
    return (
      <CyrexonLoader
        fullScreen
        label="Initializing Cyroxen SOC Console"
        sublabel="Verifying session & telemetry stream"
      />
    );
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[var(--navigation-background)] px-4 py-5">
      {/* Top: Brand + Workspace Navigation */}
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between gap-2 px-2 py-1">
          <Link href="/" className="flex items-center gap-3 min-w-0">
            <div className="flex size-[40px] shrink-0 items-center justify-center rounded-[10.5px] bg-[#0f203a] drop-shadow-[0px_8.4px_9.5px_var(--shadow-color)]">
              <div className="relative h-[25px] w-[22.5px] shrink-0 overflow-hidden">
                <img
                  src="/cyrexon-logo.png"
                  alt="Cyroxen"
                  className="pointer-events-none absolute left-[0.29%] top-[-34.9%] h-[157.59%] w-[99.42%] max-w-none"
                />
              </div>
            </div>
            <div className="min-w-0">
              <div className="truncate text-[16px] font-bold leading-[24px] tracking-wide text-[var(--text-primary)]">
                CYROXEN
              </div>
              <div className="truncate text-[13px] font-normal leading-[18px] text-[var(--text-secondary)]">
                Security Operations
              </div>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
            className="inline-flex size-8 items-center justify-center rounded-[8px] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] lg:hidden"
          >
            <X className="size-4" />
          </button>
        </div>

        <nav className="flex flex-col gap-2" aria-label="Workspace navigation">
          <div className="px-3 text-[10px] font-bold uppercase leading-[14px] tracking-wider text-[var(--navigation-text)]">
            Workspace
          </div>
          <div className="flex flex-col gap-1">
            {navItems.map((item) => {
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname === item.href ||
                    pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-[8px] px-3 transition-colors",
                    isActive
                      ? "h-[42px] bg-[var(--surface-elevated)] text-[14px] font-semibold leading-[20px] text-[var(--navigation-active)]"
                      : "h-[44px] text-[14px] font-normal leading-[20px] text-[var(--navigation-text)] hover:bg-[var(--surface-elevated)]/60 hover:text-[var(--text-primary)]"
                  )}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon
                      className="size-5 shrink-0"
                      strokeWidth={isActive ? 2.25 : 1.75}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined ? (
                    <span
                      className={cn(
                        "inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-[14px] tabular-nums",
                        isActive
                          ? "bg-[var(--surface)] text-[var(--navigation-active)]"
                          : "bg-[var(--surface-elevated)] text-[var(--text-primary)]"
                      )}
                    >
                      {item.badge > 999 ? "999+" : item.badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Bottom Utility Section: Live Stream + Profile + Theme Toggle */}
      <div className="flex flex-col gap-2 pt-6">
        {/* Live Telemetry Control */}
        <div className="flex items-center justify-between gap-2 rounded-[9px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
          <button
            type="button"
            onClick={toggleLive}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
            title={
              liveEnabled
                ? "Pause live SignalR stream"
                : "Resume live SignalR stream"
            }
          >
            <span
              className={cn(
                "size-2 shrink-0 rounded-full",
                streamDotClass,
                streamStatus === "LIVE" && "animate-pulse"
              )}
            />
            <span
              className={cn(
                "text-[11px] font-bold tracking-wider",
                streamTextClass
              )}
            >
              {streamStatus}
            </span>
            <span className="truncate text-[11px] text-[var(--text-secondary)]">
              {connectionState === "reconnecting"
                ? "Reconnecting"
                : liveEnabled
                  ? "Stream"
                  : "Paused"}
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={toggleLive}
              aria-label={liveEnabled ? "Pause live stream" : "Resume live stream"}
              className="inline-flex size-7 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
            >
              {liveEnabled ? (
                <Pause className="size-3.5" />
              ) : (
                <Radio className="size-3.5" />
              )}
            </button>
            {!connected && liveEnabled ? (
              <button
                type="button"
                onClick={reconnect}
                aria-label="Reconnect SignalR stream"
                className="inline-flex size-7 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--primary)]"
              >
                <RefreshCw className="size-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {/* User Profile Chip -> /profile */}
        <Link
          href="/profile"
          className={cn(
            "flex min-h-[64px] items-center gap-2.5 rounded-[11px] border bg-[var(--surface)] p-[11px] transition-colors",
            pathname === "/profile"
              ? "border-[var(--primary)]"
              : "border-[var(--border)] hover:border-[var(--primary)]/70"
          )}
        >
          {user?.photoUrl ? (
            <img
              src={user.photoUrl}
              alt={user.displayName || user.email}
              referrerPolicy="no-referrer"
              className="size-9 shrink-0 rounded-full border border-[var(--border)] object-cover"
            />
          ) : (
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-elevated)] text-[12px] font-bold text-[var(--primary)]">
              {getInitials(user?.displayName, user?.email)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12px] font-bold leading-[18px] text-[var(--text-primary)]">
              {user?.displayName || user?.email || "Analyst"}
            </div>
            <div className="truncate text-[12px] font-normal leading-[18px] text-[var(--text-secondary)]">
              {formatRoleLabel(user?.role)}
            </div>
          </div>
        </Link>

        {/* Theme Switch Button */}
        <button
          type="button"
          onClick={toggleTheme}
          className="flex h-[44px] w-full items-center justify-center gap-2 rounded-[9px] border border-[var(--border)] bg-[var(--surface)] px-3 py-[10px] text-[15px] font-bold leading-[22px] text-[var(--text-primary)] transition-colors hover:border-[var(--primary)]/70"
        >
          {theme === "dark" ? (
            <>
              <Sun className="size-5 shrink-0" strokeWidth={2} />
              <span>Light Mode</span>
            </>
          ) : (
            <>
              <Moon className="size-5 shrink-0" strokeWidth={2} />
              <span>Dark Mode</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-[var(--background)] text-[var(--text-primary)]">
      {/* Desktop Sticky Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-[252px] shrink-0 border-r border-[var(--border)] lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      <AnimatePresence>
        {mobileMenuOpen ? (
          <div
            key="mobile-sidebar-drawer"
            className="fixed inset-0 z-50 flex lg:hidden"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: prefersReducedMotion ? 0.01 : 0.18 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: prefersReducedMotion ? 0 : "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: prefersReducedMotion ? 0 : "-100%" }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.01 }
                  : { type: "spring", stiffness: 420, damping: 38, mass: 0.9 }
              }
              className="relative z-10 h-full w-[252px] max-w-[85vw] border-r border-[var(--border)] shadow-xl"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>

      {/* Main Column */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        {/* Global Sticky Top Header */}
        <header className="sticky top-0 z-40 flex h-[72px] w-full items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 backdrop-blur-[10px] sm:px-6">
          {/* Left: Mobile Menu Toggle + Global Search */}
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="inline-flex size-[42px] shrink-0 items-center justify-center rounded-[9px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:border-[var(--primary)] lg:hidden"
            >
              <Menu className="size-5" />
            </button>

            <form
              onSubmit={handleSearchSubmit}
              className="flex h-[42px] w-full max-w-[460px] items-center gap-2 rounded-[9px] border border-[var(--focus-ring)] bg-[var(--input-background)] px-3"
            >
              <Search
                className="size-5 shrink-0 text-[var(--text-secondary)]"
                strokeWidth={1.75}
              />
              <input
                type="search"
                value={searchValue}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search alerts, hosts, IPs, users, MITRE IDs..."
                aria-label="Global search"
                className="w-full min-w-0 bg-transparent text-[12px] font-normal leading-[18px] text-[var(--input-text)] placeholder:text-[var(--text-secondary)] focus:outline-none"
              />
              {searchValue ? (
                <button
                  type="button"
                  onClick={() => handleSearchChange("")}
                  aria-label="Clear search"
                  className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </form>
          </div>

          {/* Right Action Cluster */}
          <div className="flex shrink-0 items-center gap-2">
            {/* Demo Preview Pill */}
            {isDemoMode() ? (
              <span
                title="Previewing sample telemetry — sign out to connect to a live backend"
                className="inline-flex h-[40px] items-center gap-1.5 rounded-[9px] border border-[var(--primary)]/40 bg-[var(--primary)]/10 px-3 text-[11px] font-bold tracking-wider text-[var(--primary)]"
              >
                <Sparkles className="size-3.5 shrink-0" strokeWidth={2} />
                <span>DEMO</span>
              </span>
            ) : null}

            {/* Live Connection Pill */}
            <button
              type="button"
              onClick={toggleLive}
              title={
                liveEnabled
                  ? "Live telemetry active — click to pause"
                  : "Live telemetry paused — click to resume"
              }
              className="hidden h-[40px] items-center gap-2 rounded-[9px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[11px] font-bold tracking-wider transition-colors hover:border-[var(--primary)] sm:inline-flex"
            >
              <span
                className={cn(
                  "size-2 rounded-full",
                  streamDotClass,
                  streamStatus === "LIVE" && "animate-pulse"
                )}
              />
              <span className={streamTextClass}>{streamStatus}</span>
            </button>

            {/* Quick Theme Icon Button */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              className="hidden h-[40px] items-center justify-center rounded-[9px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[var(--text-primary)] transition-colors hover:border-[var(--primary)] sm:inline-flex"
            >
              {theme === "dark" ? (
                <Sun className="size-5" strokeWidth={1.75} />
              ) : (
                <Moon className="size-5" strokeWidth={1.75} />
              )}
            </button>

            {/* Notifications Bell + Recent Alerts Popover */}
            <div className="relative" ref={notifContainerRef}>
              <button
                type="button"
                onClick={() => setNotificationsOpen((prev) => !prev)}
                aria-label="Recent alert notifications"
                aria-expanded={notificationsOpen}
                className="relative inline-flex h-[40px] items-center justify-center rounded-[9px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[var(--text-primary)] transition-colors hover:border-[var(--primary)]"
              >
                <Bell className="size-5" strokeWidth={1.75} />
                {openAlertsCount > 0 ? (
                  <span className="absolute right-2 top-2 size-2 rounded-full bg-[var(--critical)]" />
                ) : null}
              </button>

              <AnimatePresence>
                {notificationsOpen ? (
                  <motion.div
                    key="notifications-popover"
                    initial={{
                      opacity: 0,
                      y: prefersReducedMotion ? 0 : -6,
                      scale: prefersReducedMotion ? 1 : 0.97,
                    }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{
                      opacity: 0,
                      y: prefersReducedMotion ? 0 : -4,
                      scale: prefersReducedMotion ? 1 : 0.97,
                    }}
                    transition={{
                      duration: prefersReducedMotion ? 0.01 : 0.16,
                      ease: EASE_OUT_EXPO,
                    }}
                    className="absolute right-0 mt-2 w-[340px] max-w-[calc(100vw-2rem)] origin-top-right overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface)] shadow-[0_14px_36px_var(--shadow-color)]"
                  >
                    <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
                      <div>
                        <div className="text-[13px] font-bold text-[var(--text-primary)]">
                          Recent Alerts
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          {openAlertsCount} open in queue
                        </div>
                      </div>
                      <Link
                        href="/alerts"
                        onClick={() => setNotificationsOpen(false)}
                        className="text-[12px] font-semibold text-[var(--primary)] hover:underline"
                      >
                        View all
                      </Link>
                    </div>

                    <div className="max-h-[320px] divide-y divide-[var(--border)] overflow-y-auto">
                      {recentAlerts.length === 0 ? (
                        <div className="px-4 py-6 text-center text-[12px] text-[var(--text-secondary)]">
                          No recent alerts in the queue.
                        </div>
                      ) : (
                        recentAlerts.map((alert) => (
                          <button
                            key={alert.id ?? alert.alertId}
                            type="button"
                            onClick={() => {
                              setNotificationsOpen(false);
                              router.push(
                                alert.id !== undefined
                                  ? `/alerts?id=${alert.id}`
                                  : "/alerts"
                              );
                            }}
                            className="flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-elevated)]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <SeverityBadge
                                severity={alert.severity ?? "model_alert"}
                                className="border border-[var(--border)]"
                              />
                              <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                                {formatTimestamp(alert.timestamp)}
                              </span>
                            </div>
                            <div className="line-clamp-1 text-[12px] font-semibold text-[var(--text-primary)]">
                              {alert.title}
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)]">
                              {eventHost(alert)} ·{" "}
                              {alert.id !== undefined
                                ? `ALT-${alert.id}`
                                : alert.alertId}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>

            {/* Primary CTA: New Investigation */}
            <Link
              href="/alerts"
              className="hidden h-[39px] items-center justify-center rounded-[8px] bg-[var(--button-primary-background)] px-4 text-[14px] font-semibold leading-[20px] text-[var(--button-primary-text)] transition-opacity hover:opacity-90 md:inline-flex"
            >
              New Investigation
            </Link>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
