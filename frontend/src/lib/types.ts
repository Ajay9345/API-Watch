// Types mirroring the backend's Pydantic schemas (backend/app/schemas.py).

export type MonitorStatus = "pending" | "up" | "down" | "degraded" | "paused";
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
export type IncidentStatus = "open" | "acknowledged" | "resolved";
export type ChannelType = "email" | "telegram" | "discord" | "slack" | "webhook";
export type EventType = "monitor_down" | "monitor_recovered" | "slow_response" | "response_changed" | "ssl_expiry";
export type Period = "24h" | "7d" | "30d" | "90d";

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface HeaderItem {
  name: string;
  value: string;
}

export interface SSLInfo {
  valid: boolean | null;
  expires_at: string | null;
  days_remaining: number | null;
  issuer: string | null;
  subject: string | null;
  error: string | null;
  checked_at: string | null;
}

export interface Monitor {
  id: number;
  name: string;
  url: string;
  method: HttpMethod;
  enabled: boolean;
  interval_seconds: number;
  timeout_seconds: number;
  retries: number;
  expected_status_codes: string;
  follow_redirects: boolean;
  verify_tls: boolean;
  headers: HeaderItem[];
  body: string | null;
  body_content_type: string | null;
  auth_type: "none" | "basic" | "bearer";
  auth_username: string | null;
  has_auth_secret: boolean;
  keyword: string | null;
  keyword_mode: "contains" | "not_contains";
  degraded_threshold_ms: number | null;
  change_detection_enabled: boolean;
  change_json_paths: string[];
  change_ignore_fields: string[];
  baseline_created_at: string | null;
  ssl_check_enabled: boolean;
  ssl: SSLInfo | null;
  tags: string[];
  notification_channel_ids: number[];
  status: MonitorStatus;
  next_check_at: string | null;
  last_checked_at: string | null;
  last_status_code: number | null;
  last_response_time_ms: number | null;
  last_error: string | null;
  last_error_category: string | null;
  consecutive_failures: number;
  content_changed: boolean;
  uptime_24h: number | null;
  created_at: string;
  updated_at: string | null;
}

export interface Check {
  id: number;
  monitor_id: number;
  checked_at: string;
  success: boolean;
  status_code: number | null;
  response_time_ms: number | null;
  error_category: string | null;
  error_message: string | null;
  response_size: number | null;
  response_headers: Record<string, string> | null;
  assertion_passed: boolean | null;
  assertion_message: string | null;
  content_changed: boolean;
  is_manual: boolean;
  monitor_name?: string;
}

export interface UptimeStats {
  period: Period;
  uptime_percentage: number | null;
  total_checks: number;
  successful_checks: number;
  failed_checks: number;
  avg_response_time_ms: number | null;
  min_response_time_ms: number | null;
  max_response_time_ms: number | null;
}

export interface SeriesPoint {
  timestamp: string;
  avg_ms: number | null;
  min_ms: number | null;
  max_ms: number | null;
  checks: number;
  failures: number;
  uptime_percentage: number | null;
}

export interface Incident {
  id: number;
  monitor_id: number;
  monitor_name: string;
  monitor_url: string;
  type: string;
  condition: "availability" | "content";
  status: IncidentStatus;
  started_at: string;
  last_failure_at: string;
  acknowledged_at: string | null;
  resolved_at: string | null;
  resolution: string | null;
  duration_seconds: number;
  failure_count: number;
  error_category: string | null;
  error_message: string | null;
  last_status_code: number | null;
}

export interface Channel {
  id: number;
  name: string;
  type: ChannelType;
  enabled: boolean;
  config: Record<string, unknown>;
  secrets_set: Record<string, boolean>;
  events: EventType[];
  apply_to_all_monitors: boolean;
  created_at: string;
  updated_at: string | null;
}

export interface NotificationEvent {
  id: number;
  channel_id: number | null;
  channel_name: string | null;
  channel_type: ChannelType | null;
  monitor_id: number | null;
  incident_id: number | null;
  event_type: EventType | "test";
  title: string;
  status: "pending" | "sending" | "sent" | "failed" | "suppressed";
  attempts: number;
  last_error: string | null;
  created_at: string;
  sent_at: string | null;
}

export interface Settings {
  version: string;
  onboarding_completed: boolean;
  retention_days: number;
  default_interval_seconds: number;
  default_timeout_seconds: number;
  default_retries: number;
  ssl_expiry_thresholds: number[];
  allowed_intervals: number[];
  min_interval_seconds: number;
  max_timeout_seconds: number;
  auth_enabled: boolean;
  allow_private_networks: boolean;
  allowed_private_cidrs: string[];
  encryption_key_source: "environment" | "data_dir";
  worker_heartbeat_at: string | null;
  worker_max_concurrency: number;
  worker_poll_interval: number;
  environment: string;
  database: string;
}

export interface AuthStatus {
  auth_enabled: boolean;
  authenticated: boolean;
  username: string | null;
  admin_exists: boolean;
  onboarding_completed: boolean;
  csrf_token: string | null;
}

export interface Overview {
  monitors: { total: number; up: number; down: number; degraded: number; paused: number; pending: number };
  uptime_24h: UptimeStats;
  uptime_7d: UptimeStats;
  active_incidents: number;
  incidents: Incident[];
  recent_checks: Check[];
  response_times_24h: SeriesPoint[];
  uptime_series_7d: SeriesPoint[];
  worker_heartbeat_at: string | null;
  onboarding_completed: boolean;
}

export interface MonitorBreakdown {
  monitor_id: number;
  name: string;
  url: string;
  status: MonitorStatus;
  total_checks: number;
  successful_checks: number;
  failed_checks: number;
  uptime_percentage: number | null;
  avg_response_time_ms: number | null;
  min_response_time_ms: number | null;
  max_response_time_ms: number | null;
  p95_response_time_ms: number | null;
}

export interface Analytics {
  period: Period;
  summary: UptimeStats;
  series: SeriesPoint[];
  failures: { category: string; count: number }[];
  monitors: MonitorBreakdown[];
  incidents: number;
}
