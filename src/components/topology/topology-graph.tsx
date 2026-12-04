"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  Cpu,
  GripHorizontal,
  Monitor,
  Move,
  RotateCcw,
  Server,
  Shield,
  Smartphone,
  Wifi,
} from "lucide-react";
import type { Alert, Severity } from "@/lib/types";

export type TopologyZone = "priority" | "gateway" | "endpoint";

export type AssetSecurityStatus =
  | "critical"
  | "high"
  | "medium"
  | "investigating"
  | "quarantined"
  | "healthy";

export type AssetDeviceKind =
  | "server"
  | "identity"
  | "gateway"
  | "workstation"
  | "laptop"
  | "mobile";

export interface TopologyAsset {
  id: string;
  hostName: string;
  role: string;
  zone: TopologyZone;
  deviceKind: AssetDeviceKind;
  ipAddress: string;
  status: AssetSecurityStatus;
  highestSeverity: Severity | null;
  logCount: number;
  alertCount: number;
  openAlertCount: number;
  lastEventMs: number | null;
  alerts: Alert[];
  isGateway?: boolean;
  isBaseline?: boolean;
}

interface TopologyGraphProps {
  priorityAssets: TopologyAsset[];
  gatewayAsset: TopologyAsset;
  endpointAssets: TopologyAsset[];
  selectedId: string;
  onSelect: (asset: TopologyAsset) => void;
  suspendedHosts?: Record<string, number>;
  resetRef?: React.MutableRefObject<(() => void) | null>;
}

interface Point {
  x: number;
  y: number;
}

interface DragSession {
  asset: TopologyAsset;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  originCenter: Point;
  moved: boolean;
}

const NODE_HEIGHT = 116;
const NODE_GAP = 18;
const TOP_PADDING = 56;
const BOTTOM_PADDING = 68;
const CANVAS_EDGE_PAD = 14;
const DRAG_THRESHOLD_PX = 5;

function statusMeta(status: AssetSecurityStatus): {
  label: string;
  colorVar: string;
  dotClass: string;
} {
  switch (status) {
    case "critical":
      return {
        label: "Critical",
        colorVar: "var(--critical)",
        dotClass: "bg-[var(--critical)]",
      };
    case "high":
      return {
        label: "High risk",
        colorVar: "var(--high)",
        dotClass: "bg-[var(--high)]",
      };
    case "medium":
      return {
        label: "Medium risk",
        colorVar: "var(--medium)",
        dotClass: "bg-[var(--medium)]",
      };
    case "investigating":
      return {
        label: "Investigating",
        colorVar: "var(--secondary)",
        dotClass: "bg-[var(--secondary)]",
      };
    case "quarantined":
      return {
        label: "Quarantined",
        colorVar: "var(--medium)",
        dotClass: "bg-[var(--medium)]",
      };
    case "healthy":
    default:
      return {
        label: "Healthy",
        colorVar: "var(--low)",
        dotClass: "bg-[var(--low)]",
      };
  }
}

function edgeColorForAsset(asset: TopologyAsset): string {
  switch (asset.status) {
    case "critical":
      return "var(--critical)";
    case "high":
      return "var(--high)";
    case "medium":
    case "quarantined":
      return "var(--medium)";
    case "investigating":
      return "var(--secondary)";
    case "healthy":
    default:
      return "var(--primary)";
  }
}

function DeviceIcon({
  kind,
  status,
  compact,
}: {
  kind: AssetDeviceKind;
  status: AssetSecurityStatus;
  compact: boolean;
}) {
  const color = statusMeta(status).colorVar;
  const props = {
    className: compact ? "size-6 shrink-0" : "size-8 shrink-0",
    strokeWidth: 1.75,
    style: { color },
  };

  switch (kind) {
    case "gateway":
      return <Wifi {...props} />;
    case "identity":
      return <Shield {...props} />;
    case "server":
      return <Server {...props} />;
    case "mobile":
      return <Smartphone {...props} />;
    case "workstation":
      return <Monitor {...props} />;
    case "laptop":
    default:
      return <Cpu {...props} />;
  }
}

function computeBezierConnector(
  from: Point,
  to: Point,
  cardWidth: number,
  cardHeight: number
): { d: string; start: Point; end: Point } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const halfW = cardWidth / 2;
  const halfH = cardHeight / 2;

  // Use horizontal ports unless the node is positioned nearly directly above/below the gateway
  if (Math.abs(dx) >= Math.abs(dy) * 0.55) {
    const dir = dx >= 0 ? 1 : -1;
    const start: Point = { x: from.x + dir * halfW, y: from.y };
    const end: Point = { x: to.x - dir * halfW, y: to.y };
    const span = Math.abs(end.x - start.x);
    const cpOffset = Math.max(42, Math.min(160, span * 0.48));
    const d = `M ${start.x} ${start.y} C ${start.x + dir * cpOffset} ${start.y}, ${end.x - dir * cpOffset} ${end.y}, ${end.x} ${end.y}`;
    return { d, start, end };
  }

  const dirY = dy >= 0 ? 1 : -1;
  const start: Point = { x: from.x, y: from.y + dirY * halfH };
  const end: Point = { x: to.x, y: to.y - dirY * halfH };
  const spanY = Math.abs(end.y - start.y);
  const cpOffset = Math.max(36, Math.min(140, spanY * 0.48));
  const d = `M ${start.x} ${start.y} C ${start.x} ${start.y + dirY * cpOffset}, ${end.x} ${end.y - dirY * cpOffset}, ${end.x} ${end.y}`;
  return { d, start, end };
}

function AssetNodeCard({
  asset,
  selected,
  dragging,
  suspended,
  cardWidth,
  onSelect,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: {
  asset: TopologyAsset;
  selected: boolean;
  dragging: boolean;
  suspended: boolean;
  cardWidth: number;
  onSelect: (asset: TopologyAsset) => void;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>, asset: TopologyAsset) => void;
  onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => void;
}) {
  const meta = statusMeta(asset.status);
  const compact = cardWidth < 176;
  const evidenceText = asset.isGateway
    ? "Gateway"
    : asset.alertCount > 0
      ? `${asset.alertCount} ${asset.alertCount === 1 ? "alert" : "alerts"}`
      : `${asset.logCount} ${asset.logCount === 1 ? "log" : "logs"}`;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(asset);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`${asset.hostName}, ${asset.role}, ${meta.label}. Drag to reposition or click to inspect.`}
      onKeyDown={handleKeyDown}
      onPointerDown={(e) => onPointerDown(e, asset)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      style={{ width: cardWidth, height: NODE_HEIGHT }}
      className={`group relative rounded-[10px] bg-[var(--topology-node-background)] px-[12px] pt-[12px] pb-[10px] flex flex-col justify-between text-left select-none touch-none outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${
        dragging
          ? "cursor-grabbing border-2 border-[var(--primary)] shadow-[0_14px_34px_-10px_rgba(0,0,0,0.5),0_0_0_3px_color-mix(in_srgb,var(--primary)_26%,transparent)] scale-[1.025]"
          : selected
            ? "cursor-grab border-2 border-[var(--primary)] shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_18%,transparent)] transition-[border-color,box-shadow,transform] duration-150"
            : "cursor-grab border border-[var(--topology-node-border)] hover:border-[var(--primary)]/75 hover:shadow-[0_6px_18px_-8px_rgba(0,0,0,0.35)] transition-[border-color,box-shadow,transform] duration-150"
      }`}
    >
      {/* Subtle drag handle indicator on hover / drag */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 text-[var(--text-secondary)] transition-opacity ${
          dragging ? "opacity-80" : "opacity-0 group-hover:opacity-50"
        }`}
      >
        <GripHorizontal className="size-3.5" />
      </span>

      {/* Top row: Icon + Name/Role + Alert count badge */}
      <div className="flex items-start gap-[10px] min-w-0">
        <div className="relative shrink-0 mt-0.5">
          <DeviceIcon
            kind={asset.deviceKind}
            status={asset.status}
            compact={compact}
          />
          <span
            className={`absolute -top-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-[var(--topology-node-background)] ${meta.dotClass}`}
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[13px] leading-[19px] font-semibold text-[var(--topology-node-text)] truncate">
              {asset.hostName}
            </p>
            {asset.alertCount > 0 && (
              <span
                className="inline-flex items-center justify-center min-w-[20px] h-[18px] px-1.5 rounded-full text-[10px] font-bold bg-[var(--surface-elevated)] tabular-nums shrink-0"
                style={{ color: meta.colorVar }}
              >
                {asset.alertCount}
              </span>
            )}
          </div>
          <p className="text-[11px] leading-[16px] text-[var(--topology-node-meta)] truncate">
            {asset.role}
          </p>
        </div>
      </div>

      {/* Middle: IP Address */}
      <div className="flex items-center justify-between gap-1.5">
        <span className="font-mono text-[11px] leading-[16px] text-[var(--topology-node-meta)] tabular-nums truncate">
          {asset.ipAddress}
        </span>
        {suspended && (
          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[var(--surface-elevated)] text-[var(--medium)] shrink-0">
            30m hold
          </span>
        )}
      </div>

      {/* Bottom: Semantic status & evidence */}
      <div
        className="flex items-center gap-1.5 text-[11px] leading-[16px] font-semibold truncate"
        style={{ color: meta.colorVar }}
      >
        <span className={`size-1.5 rounded-full shrink-0 ${meta.dotClass}`} />
        <span className="truncate">
          {asset.isGateway && asset.status === "healthy"
            ? "Healthy · Gateway"
            : `${meta.label} · ${evidenceText}`}
        </span>
      </div>
    </div>
  );
}

export function TopologyGraph({
  priorityAssets,
  gatewayAsset,
  endpointAssets,
  selectedId,
  onSelect,
  suspendedHosts = {},
  resetRef,
}: TopologyGraphProps) {
  const prefersReducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [canvasWidth, setCanvasWidth] = useState<number>(880);
  const [customPositions, setCustomPositions] = useState<Record<string, Point>>(
    {}
  );
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const dragSessionRef = useRef<DragSession | null>(null);
  const resetAnimRef = useRef<number | null>(null);
  const customPositionsRef = useRef<Record<string, Point>>(customPositions);
  const defaultCentersRef = useRef<Record<string, Point>>({});

  // Measure real canvas width with ResizeObserver (zero horizontal scroll)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = (w: number) => {
      const rounded = Math.round(w);
      if (rounded > 0) {
        setCanvasWidth((prev) => (prev === rounded ? prev : rounded));
      }
    };

    const rafId = requestAnimationFrame(() => updateWidth(el.clientWidth));

    if (typeof ResizeObserver === "undefined") {
      return () => cancelAnimationFrame(rafId);
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        updateWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  const maxRows = Math.max(priorityAssets.length, endpointAssets.length, 1);
  const stackHeight = maxRows * NODE_HEIGHT + (maxRows - 1) * NODE_GAP;
  const canvasHeight = Math.max(
    560,
    TOP_PADDING + stackHeight + BOTTOM_PADDING
  );

  // Responsive card width so all 3 zones always fit inside canvasWidth with zero horizontal overflow
  const cardWidth = useMemo(() => {
    const ideal = Math.floor((canvasWidth - 64) / 3.45);
    return Math.max(108, Math.min(228, ideal));
  }, [canvasWidth]);

  const clampCenter = useCallback(
    (pt: Point): Point => {
      const minX = CANVAS_EDGE_PAD + cardWidth / 2;
      const maxX = Math.max(minX, canvasWidth - CANVAS_EDGE_PAD - cardWidth / 2);
      const minY = TOP_PADDING - 10 + NODE_HEIGHT / 2;
      const maxY = Math.max(
        minY,
        canvasHeight - CANVAS_EDGE_PAD - NODE_HEIGHT / 2
      );
      return {
        x: Math.min(maxX, Math.max(minX, pt.x)),
        y: Math.min(maxY, Math.max(minY, pt.y)),
      };
    },
    [canvasWidth, canvasHeight, cardWidth]
  );

  // Compute proportional 3-zone default center coordinates (~16% / ~50% / ~84%)
  const { defaultCenters, zoneHeaderXs } = useMemo(() => {
    const minCenterX = CANVAS_EDGE_PAD + cardWidth / 2;
    const maxCenterX = Math.max(
      minCenterX,
      canvasWidth - CANVAS_EDGE_PAD - cardWidth / 2
    );

    const leftX = Math.max(minCenterX, Math.round(canvasWidth * 0.16));
    const midX = Math.round(canvasWidth * 0.5);
    const rightX = Math.min(maxCenterX, Math.round(canvasWidth * 0.84));

    const usableTop = TOP_PADDING;
    const usableBottom = canvasHeight - BOTTOM_PADDING;
    const centerY = (usableTop + usableBottom) / 2;

    const computeColumnYs = (count: number): number[] => {
      if (count === 0) return [];
      const colHeight = count * NODE_HEIGHT + (count - 1) * NODE_GAP;
      const startY = centerY - colHeight / 2;
      return Array.from(
        { length: count },
        (_, idx) => startY + idx * (NODE_HEIGHT + NODE_GAP) + NODE_HEIGHT / 2
      );
    };

    const centers: Record<string, Point> = {};
    const leftYs = computeColumnYs(priorityAssets.length);
    priorityAssets.forEach((asset, idx) => {
      centers[asset.id] = { x: leftX, y: leftYs[idx] ?? centerY };
    });

    centers[gatewayAsset.id] = { x: midX, y: centerY };

    const rightYs = computeColumnYs(endpointAssets.length);
    endpointAssets.forEach((asset, idx) => {
      centers[asset.id] = { x: rightX, y: rightYs[idx] ?? centerY };
    });

    return {
      defaultCenters: centers,
      zoneHeaderXs: { leftX, midX, rightX },
    };
  }, [
    canvasWidth,
    canvasHeight,
    cardWidth,
    priorityAssets,
    gatewayAsset.id,
    endpointAssets,
  ]);

  useEffect(() => {
    customPositionsRef.current = customPositions;
  }, [customPositions]);

  useEffect(() => {
    defaultCentersRef.current = defaultCenters;
  }, [defaultCenters]);

  const cancelResetAnim = useCallback(() => {
    if (resetAnimRef.current !== null) {
      cancelAnimationFrame(resetAnimRef.current);
      resetAnimRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => cancelResetAnim();
  }, [cancelResetAnim]);

  const handleResetLayout = useCallback(() => {
    cancelResetAnim();
    const currentCustom = customPositionsRef.current;
    if (prefersReducedMotion || Object.keys(currentCustom).length === 0) {
      setCustomPositions({});
      return;
    }

    const startPositions: Record<string, Point> = { ...currentCustom };
    const targetPositions = defaultCentersRef.current;
    const duration = 260;
    const startTime = performance.now();

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);

      if (t >= 1) {
        resetAnimRef.current = null;
        setCustomPositions({});
        return;
      }

      const next: Record<string, Point> = {};
      for (const [id, from] of Object.entries(startPositions)) {
        const to = targetPositions[id];
        if (!to) continue;
        next[id] = {
          x: from.x + (to.x - from.x) * eased,
          y: from.y + (to.y - from.y) * eased,
        };
      }
      setCustomPositions(next);
      resetAnimRef.current = requestAnimationFrame(tick);
    };

    resetAnimRef.current = requestAnimationFrame(tick);
  }, [cancelResetAnim, prefersReducedMotion]);

  // Expose resetLayout to parent page's "Reset view" button
  useEffect(() => {
    if (!resetRef) return;
    resetRef.current = handleResetLayout;
    return () => {
      resetRef.current = null;
    };
  }, [resetRef, handleResetLayout]);

  const getNodeCenter = useCallback(
    (id: string): Point => {
      const custom = customPositions[id];
      if (custom) return clampCenter(custom);
      return clampCenter(
        defaultCenters[id] ?? { x: canvasWidth / 2, y: canvasHeight / 2 }
      );
    },
    [customPositions, defaultCenters, clampCenter, canvasWidth, canvasHeight]
  );

  const handleNodePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, asset: TopologyAsset) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      cancelResetAnim();
      e.currentTarget.setPointerCapture(e.pointerId);
      const originCenter = getNodeCenter(asset.id);
      dragSessionRef.current = {
        asset,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originCenter,
        moved: false,
      };
    },
    [cancelResetAnim, getNodeCenter]
  );

  const handleNodePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const session = dragSessionRef.current;
      if (!session || session.pointerId !== e.pointerId) return;

      const dx = e.clientX - session.startClientX;
      const dy = e.clientY - session.startClientY;

      if (!session.moved) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        session.moved = true;
        setDraggingId(session.asset.id);
      }

      const nextCenter = clampCenter({
        x: session.originCenter.x + dx,
        y: session.originCenter.y + dy,
      });

      setCustomPositions((prev) => ({
        ...prev,
        [session.asset.id]: nextCenter,
      }));
    },
    [clampCenter]
  );

  const handleNodePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const session = dragSessionRef.current;
      if (!session || session.pointerId !== e.pointerId) return;

      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      const wasClick = !session.moved;
      const targetAsset = session.asset;
      dragSessionRef.current = null;
      setDraggingId(null);

      if (wasClick) {
        onSelect(targetAsset);
      }
    },
    [onSelect]
  );

  const handleNodePointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const session = dragSessionRef.current;
      if (!session || session.pointerId !== e.pointerId) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      dragSessionRef.current = null;
      setDraggingId(null);
    },
    []
  );

  const gatewayCenter = getNodeCenter(gatewayAsset.id);
  const spokeAssets = useMemo(
    () => [...priorityAssets, ...endpointAssets],
    [priorityAssets, endpointAssets]
  );
  const allVisibleAssets = useMemo(
    () => [...priorityAssets, gatewayAsset, ...endpointAssets],
    [priorityAssets, gatewayAsset, endpointAssets]
  );
  const hasCustomLayout = Object.keys(customPositions).length > 0;

  return (
    <div
      ref={containerRef}
      style={{
        height: canvasHeight,
        backgroundImage:
          "radial-gradient(circle, color-mix(in srgb, var(--border) 90%, transparent) 1.15px, transparent 1.15px)",
        backgroundSize: "20px 20px",
      }}
      className="relative isolate z-0 flex-1 w-full min-w-0 bg-[var(--background)] border border-[var(--border)] rounded-[10px] overflow-hidden"
    >
      {/* Pinned Zone Column Headers */}
      <div
        className="pointer-events-none absolute top-[16px] -translate-x-1/2 text-[11px] leading-[16px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] whitespace-nowrap select-none"
        style={{ left: zoneHeaderXs.leftX }}
      >
        PRIORITY ASSETS
      </div>
      <div
        className="pointer-events-none absolute top-[16px] -translate-x-1/2 text-[11px] leading-[16px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] whitespace-nowrap select-none"
        style={{ left: zoneHeaderXs.midX }}
      >
        CORE GATEWAY
      </div>
      <div
        className="pointer-events-none absolute top-[16px] -translate-x-1/2 text-[11px] leading-[16px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] whitespace-nowrap select-none"
        style={{ left: zoneHeaderXs.rightX }}
      >
        USER ENDPOINTS
      </div>

      {/* Live Dynamic SVG Bezier Connectors */}
      <svg
        width={canvasWidth}
        height={canvasHeight}
        viewBox={`0 0 ${canvasWidth} ${canvasHeight}`}
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        {spokeAssets.map((asset) => {
          const assetCenter = getNodeCenter(asset.id);
          const { d, start, end } = computeBezierConnector(
            assetCenter,
            gatewayCenter,
            cardWidth,
            NODE_HEIGHT
          );
          const isSelected =
            asset.id === selectedId || gatewayAsset.id === selectedId;
          const isDraggingLink =
            draggingId === asset.id || draggingId === gatewayAsset.id;
          const isCompromised = asset.status !== "healthy";
          const strokeColor = edgeColorForAsset(asset);
          const showTelemetryFlow =
            !prefersReducedMotion &&
            (isCompromised || isSelected || isDraggingLink || asset.logCount > 0);

          return (
            <g key={`edge-${asset.id}`}>
              {/* Base connector path */}
              <path
                d={d}
                fill="none"
                stroke={strokeColor}
                strokeWidth={isDraggingLink || isSelected ? 2.25 : 1.5}
                strokeOpacity={
                  isDraggingLink ? 0.95 : isSelected ? 0.85 : isCompromised ? 0.65 : 0.42
                }
                strokeLinecap="round"
              />

              {/* Animated telemetry flow overlay */}
              {showTelemetryFlow && (
                <motion.path
                  d={d}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isCompromised || isSelected ? 2.5 : 2}
                  strokeOpacity={isCompromised || isSelected ? 0.95 : 0.72}
                  strokeLinecap="round"
                  strokeDasharray="6 12"
                  animate={{ strokeDashoffset: [0, -36] }}
                  transition={{
                    duration: isCompromised ? 1.15 : 1.75,
                    repeat: Infinity,
                    ease: "linear",
                  }}
                />
              )}

              {/* Endpoint port indicators */}
              <circle
                cx={start.x}
                cy={start.y}
                r={isSelected || isDraggingLink ? 3.5 : 2.75}
                fill={strokeColor}
                fillOpacity={isSelected || isDraggingLink ? 1 : 0.85}
              />
              <circle
                cx={end.x}
                cy={end.y}
                r={isSelected || isDraggingLink ? 3.5 : 2.75}
                fill={strokeColor}
                fillOpacity={isSelected || isDraggingLink ? 1 : 0.85}
              />
            </g>
          );
        })}
      </svg>

      {/* Draggable Device Nodes */}
      {allVisibleAssets.map((asset) => {
        const center = getNodeCenter(asset.id);
        const isDragging = draggingId === asset.id;
        const isSelected = asset.id === selectedId;

        return (
          <div
            key={asset.id}
            className={`absolute ${
              isDragging ? "z-30" : isSelected ? "z-20" : "z-10"
            }`}
            style={{
              left: center.x - cardWidth / 2,
              top: center.y - NODE_HEIGHT / 2,
            }}
          >
            <AssetNodeCard
              asset={asset}
              selected={isSelected}
              dragging={isDragging}
              suspended={Boolean(suspendedHosts[asset.hostName])}
              cardWidth={cardWidth}
              onSelect={onSelect}
              onPointerDown={handleNodePointerDown}
              onPointerMove={handleNodePointerMove}
              onPointerUp={handleNodePointerUp}
              onPointerCancel={handleNodePointerCancel}
            />
          </div>
        );
      })}

      {/* Floating Interactive Canvas Toolbar */}
      <div className="absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-2 max-w-[calc(100%-24px)]">
        <div className="inline-flex items-center gap-1.5 h-[30px] px-2.5 rounded-full bg-[var(--surface)]/90 backdrop-blur-sm border border-[var(--border)] text-[11px] font-medium text-[var(--text-secondary)] shadow-sm select-none">
          <Move className="size-3 text-[var(--primary)] shrink-0" />
          <span>Drag devices to reposition</span>
        </div>

        <button
          type="button"
          onClick={handleResetLayout}
          disabled={!hasCustomLayout}
          className={`inline-flex items-center gap-1.5 h-[30px] px-2.5 rounded-full border text-[11px] font-semibold backdrop-blur-sm shadow-sm transition-colors ${
            hasCustomLayout
              ? "bg-[var(--surface)]/95 border-[var(--primary)]/70 text-[var(--primary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
              : "bg-[var(--surface)]/75 border-[var(--border)] text-[var(--text-secondary)] opacity-65 cursor-default"
          }`}
        >
          <RotateCcw className="size-3 shrink-0" />
          <span>Reset layout</span>
        </button>
      </div>
    </div>
  );
}
