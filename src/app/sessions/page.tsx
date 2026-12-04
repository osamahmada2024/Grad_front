"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Laptop,
  Loader2,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { useAuth } from "@/components/providers/app-providers";
import { getSessions, revokeSession } from "@/lib/auth";
import { queryKeys } from "@/lib/query-keys";
import type { SessionRow } from "@/lib/types";

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRelativeExpiry(iso: string): string {
  const ms = Date.parse(iso) - Date.now();
  if (Number.isNaN(ms)) return "—";
  if (ms <= 0) return "Expired";
  const days = Math.round(ms / 86_400_000);
  if (Math.abs(days) >= 1) return `in ${days} day${Math.abs(days) === 1 ? "" : "s"}`;
  const hours = Math.round(ms / 3_600_000);
  if (Math.abs(hours) >= 1) return `in ${hours}h`;
  return `in ${Math.max(1, Math.round(ms / 60_000))} min`;
}

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

export default function SessionsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isAuthenticated, isLoading: authLoading, isSuperAdmin, signOut } = useAuth();

  const [confirmRow, setConfirmRow] = useState<SessionRow | null>(null);
  const [revokingId, setRevokingId] = useState<number | null>(null);

  const sessionsQuery = useQuery({
    queryKey: queryKeys.auth.sessions,
    queryFn: getSessions,
    enabled: isAuthenticated && isSuperAdmin,
    retry: false,
  });

  const revokeMutation = useMutation({
    mutationFn: async (row: SessionRow) => {
      setRevokingId(row.id);
      await revokeSession(row.id);
      return row;
    },
    onSuccess: async (row) => {
      setConfirmRow(null);
      if (row.isMine) {
        toast.info("Current device session revoked. Signing out…");
        await signOut();
        router.replace("/login");
        return;
      }
      toast.success("Session revoked. That device will be signed out on its next request.");
      await queryClient.invalidateQueries({ queryKey: queryKeys.auth.sessions });
    },
    onError: (err: unknown) => {
      const message =
        err instanceof Error ? err.message : "Could not revoke that session. Try again.";
      toast.error(message);
    },
    onSettled: () => {
      setRevokingId(null);
    },
  });

  function handleRevokeClick(row: SessionRow) {
    if (revokeMutation.isPending) return;
    if (row.isMine) {
      setConfirmRow(row);
      return;
    }
    revokeMutation.mutate(row);
  }

  const rows = sessionsQuery.data ?? [];
  const mfaProtectedCount = rows.filter((r) => r.user.mfaEnabled).length;

  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Active Sessions"
          subtitle="Monitor and revoke signed-in analyst and administrator devices across Cyroxen."
          actions={
            isSuperAdmin ? (
              <button
                type="button"
                onClick={() => void sessionsQuery.refetch()}
                disabled={sessionsQuery.isFetching}
                className="h-[39px] px-4 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--primary)] text-[var(--text-primary)] text-[13px] font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw
                  className={`size-4 text-[var(--primary)] ${
                    sessionsQuery.isFetching ? "animate-spin" : ""
                  }`}
                />
                Refresh
              </button>
            ) : undefined
          }
        />

        {/* Graceful 403 / Non-Super-Admin Access Denied State */}
        {!authLoading && (!isSuperAdmin || sessionsQuery.isError) && (
          <section className="rounded-[10px] bg-[var(--surface)] border border-[var(--border)] p-8 flex flex-col items-center text-center gap-4 max-w-[560px]">
            <div className="size-12 rounded-[10px] bg-[var(--critical)]/15 border border-[var(--critical)]/30 flex items-center justify-center text-[var(--critical)]">
              <ShieldAlert className="size-6" />
            </div>
            <div className="flex flex-col gap-1.5">
              <h2 className="text-[18px] font-bold text-[var(--text-primary)]">
                Super Admin Access Required (403)
              </h2>
              <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
                {sessionsQuery.error instanceof Error
                  ? sessionsQuery.error.message
                  : "Viewing and revoking active device sessions is restricted to accounts with the super admin role."}
              </p>
            </div>
            <Link
              href="/"
              className="h-[39px] px-4 rounded-[8px] bg-[var(--button-primary-background)] text-[var(--button-primary-text)] text-[13px] font-bold hover:brightness-110 inline-flex items-center justify-center"
            >
              Return to Overview
            </Link>
          </section>
        )}

        {/* Super Admin Sessions View */}
        {isSuperAdmin && !sessionsQuery.isError && (
          <>
            {/* Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-[8px] bg-[var(--surface)] border border-[var(--border)] px-4 py-3.5 flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
                  Active Devices
                </span>
                <span className="text-[24px] font-bold text-[var(--text-primary)]">
                  {sessionsQuery.isLoading ? "—" : rows.length}
                </span>
              </div>
              <div className="rounded-[8px] bg-[var(--surface)] border border-[var(--border)] px-4 py-3.5 flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
                  MFA-Protected Sessions
                </span>
                <span className="text-[24px] font-bold text-[var(--low)]">
                  {sessionsQuery.isLoading ? "—" : mfaProtectedCount}
                </span>
              </div>
              <div className="rounded-[8px] bg-[var(--surface)] border border-[var(--border)] px-4 py-3.5 flex flex-col gap-1">
                <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
                  Token Policy
                </span>
                <span className="text-[14px] font-semibold text-[var(--primary)] pt-1.5">
                  30-day rolling refresh
                </span>
              </div>
            </div>

            {/* Active Sessions Table */}
            <section className="rounded-[10px] bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
              {sessionsQuery.isLoading ? (
                <div className="p-10 flex items-center justify-center gap-2.5 text-[14px] text-[var(--text-secondary)]">
                  <Loader2 className="size-5 animate-spin text-[var(--primary)]" />
                  <span>Loading active sessions…</span>
                </div>
              ) : rows.length === 0 ? (
                <div className="p-10 flex flex-col items-center justify-center gap-2 text-center">
                  <Laptop className="size-8 text-[var(--text-secondary)]" />
                  <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                    No active sessions right now
                  </p>
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    Signed-in devices will appear here as analysts authenticate.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[var(--border)] bg-[var(--surface-elevated)]/60">
                        <th className="py-3 px-4 text-[12px] font-bold text-[var(--text-secondary)]">
                          User
                        </th>
                        <th className="py-3 px-4 text-[12px] font-bold text-[var(--text-secondary)]">
                          Role
                        </th>
                        <th className="py-3 px-4 text-[12px] font-bold text-[var(--text-secondary)]">
                          Signed in
                        </th>
                        <th className="py-3 px-4 text-[12px] font-bold text-[var(--text-secondary)]">
                          Token expiry
                        </th>
                        <th className="py-3 px-4 text-[12px] font-bold text-[var(--text-secondary)] text-right">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {rows.map((row) => {
                        const displayName = row.user.displayName || row.user.email;
                        const roleLabel = (row.user.role || "analyst").replaceAll("_", " ");
                        const isRevoking = revokingId === row.id;

                        return (
                          <tr
                            key={row.id}
                            className={`transition-colors hover:bg-[var(--surface-elevated)]/50 ${
                              row.isMine ? "bg-[var(--primary)]/[0.04]" : ""
                            }`}
                          >
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-3 min-w-[220px]">
                                <div className="size-9 rounded-full bg-[var(--surface-elevated)] border border-[var(--border)] flex items-center justify-center text-[12px] font-bold text-[var(--primary)] shrink-0">
                                  {getInitials(displayName)}
                                </div>
                                <div className="flex flex-col gap-0.5 min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                                      {displayName}
                                    </span>
                                    {row.isMine && (
                                      <span className="inline-flex items-center h-[20px] px-2 rounded-[9px] bg-[var(--primary)]/15 border border-[var(--primary)]/30 text-[10px] font-bold text-[var(--primary)]">
                                        this device
                                      </span>
                                    )}
                                    {row.user.mfaEnabled && (
                                      <span className="inline-flex items-center gap-1 h-[20px] px-2 rounded-[9px] bg-[var(--low)]/15 border border-[var(--low)]/30 text-[10px] font-bold text-[var(--low)]">
                                        <ShieldCheck className="size-3" />
                                        MFA on
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[12px] text-[var(--text-secondary)] truncate">
                                    {row.user.email}
                                  </span>
                                </div>
                              </div>
                            </td>

                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 h-[22px] px-2.5 rounded-[9px] text-[10px] font-bold uppercase tracking-[0.04em] ${
                                  row.user.role === "super_admin"
                                    ? "bg-[var(--primary)]/15 text-[var(--primary)] border border-[var(--primary)]/30"
                                    : "bg-[var(--surface-elevated)] text-[var(--text-secondary)] border border-[var(--border)]"
                                }`}
                              >
                                <Shield className="size-3" />
                                {roleLabel}
                              </span>
                            </td>

                            <td className="py-3.5 px-4 text-[13px] text-[var(--text-primary)] whitespace-nowrap">
                              {formatShortDate(row.createdAt)}
                            </td>

                            <td
                              className="py-3.5 px-4 text-[13px] text-[var(--text-secondary)] whitespace-nowrap"
                              title={`${formatShortDate(
                                row.expiresAt
                              )} — current refresh token lifetime; each silent refresh renews it`}
                            >
                              <span className="underline decoration-dotted underline-offset-4 cursor-help">
                                {formatRelativeExpiry(row.expiresAt)}
                              </span>
                            </td>

                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleRevokeClick(row)}
                                disabled={revokeMutation.isPending}
                                className="h-[34px] px-3 rounded-[8px] bg-[var(--surface)] border border-[var(--critical)]/40 hover:bg-[var(--critical)]/10 text-[var(--critical)] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                {isRevoking ? (
                                  <Loader2 className="size-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="size-3.5" />
                                )}
                                {isRevoking
                                  ? "Revoking…"
                                  : row.isMine
                                    ? "Revoke (this device)"
                                    : "Revoke"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="border-t border-[var(--border)] bg-[var(--surface-elevated)]/40 px-4 py-3 text-[12px] leading-[18px] text-[var(--text-secondary)]">
                Each row represents one signed-in device backed by an active refresh token. While active, silent token refreshes renew the 30-day window. Revoking a session locks that device out on its next request; revoking your current device signs you out immediately.
              </div>
            </section>
          </>
        )}
      </div>

      {/* Confirmation Dialog for Revoking Current Device */}
      {confirmRow && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="revoke-own-session-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
        >
          <div className="w-full max-w-[420px] rounded-[12px] bg-[var(--surface)] border border-[var(--border)] p-6 flex flex-col gap-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-[10px] bg-[var(--critical)]/15 border border-[var(--critical)]/30 flex items-center justify-center text-[var(--critical)] shrink-0">
                  <AlertTriangle className="size-5" />
                </div>
                <h3
                  id="revoke-own-session-title"
                  className="text-[16px] font-bold text-[var(--text-primary)]"
                >
                  Revoke this device?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmRow(null)}
                aria-label="Close confirmation dialog"
                className="p-1 rounded-[6px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <p className="text-[13px] leading-[20px] text-[var(--text-secondary)]">
              This is the device you are currently signed in on (
              <strong className="text-[var(--text-primary)]">
                {confirmRow.user.email}
              </strong>
              ). Revoking it will sign you out immediately and redirect you to the login screen.
            </p>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmRow(null)}
                disabled={revokeMutation.isPending}
                className="h-[38px] px-4 rounded-[8px] bg-[var(--surface-elevated)] border border-[var(--border)] text-[13px] font-semibold text-[var(--text-primary)] hover:border-[var(--primary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => revokeMutation.mutate(confirmRow)}
                disabled={revokeMutation.isPending}
                className="h-[38px] px-4 rounded-[8px] bg-[var(--critical)] text-white text-[13px] font-bold hover:brightness-110 disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
              >
                {revokeMutation.isPending && <Loader2 className="size-4 animate-spin" />}
                {revokeMutation.isPending ? "Revoking…" : "Revoke & Sign Out"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
