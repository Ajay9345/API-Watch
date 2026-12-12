import type { MonitorStatus } from "./types";

export function timeAgo(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return "Never";
  const diff = Math.round((now - new Date(iso).getTime()) / 1000);
  if (diff < -5) return `in ${formatDuration(-diff)}`;
  if (diff < 5) return "just now";
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
  return `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h`;
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms >= 10_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.round(ms)} ms`;
}

export function formatPct(p: number | null | undefined, digits = 2): string {
  if (p === null || p === undefined) return "—";
  if (p === 100) return "100%";
  return `${p.toFixed(digits)}%`;
}

export function formatBytes(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function intervalLabel(seconds: number): string {
  if (seconds < 3600) return `${seconds / 60} min`;
  return `${seconds / 3600} h`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export const STATUS_LABEL: Record<MonitorStatus, string> = {
  up: "Up",
  down: "Down",
  degraded: "Degraded",
  paused: "Paused",
  pending: "Pending",
};

export const INCIDENT_TYPE_LABEL: Record<string, string> = {
  unavailable: "Endpoint unavailable",
  timeout: "Timeout",
  dns_failure: "DNS failure",
  ssl_failure: "SSL/TLS failure",
  unexpected_status: "Unexpected status code",
  assertion_failure: "Assertion failed",
  content_changed: "Response changed",
};

export const ERROR_CATEGORY_LABEL: Record<string, string> = {
  timeout: "Timeout",
  dns: "DNS failure",
  connection_refused: "Connection refused",
  connection_error: "Connection error",
  ssl: "SSL/TLS error",
  http_status: "Unexpected status",
  invalid_response: "Invalid response",
  assertion: "Assertion failed",
  blocked: "Blocked destination",
  too_many_redirects: "Too many redirects",
  unexpected: "Unexpected error",
};

export const EVENT_LABEL: Record<string, string> = {
  monitor_down: "Monitor goes down",
  monitor_recovered: "Monitor recovers",
  slow_response: "Slow response",
  response_changed: "Response changed",
  ssl_expiry: "SSL certificate expiring",
  test: "Test message",
};

export const INTERVALS = [60, 300, 600, 900, 1800, 3600];
export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
