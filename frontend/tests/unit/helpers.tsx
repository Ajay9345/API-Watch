import { vi } from "vitest";

export type Handler = (init: RequestInit & { url: string }) => { status?: number; body?: unknown };

/** Mock global fetch with a map of "METHOD /api/path" (or "/api/path") -> handler/body. */
export function mockFetch(routes: Record<string, unknown | Handler>) {
  const calls: { url: string; method: string; body: unknown }[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = (init.method ?? "GET").toUpperCase();
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, method, body });
    const path = url.split("?")[0];
    const key = [`${method} ${url}`, `${method} ${path}`, url, path].find((k) => k in routes);
    if (!key) return new Response(JSON.stringify({ error: { code: "not_found", message: `No mock for ${method} ${url}` } }), { status: 404 });
    const route = routes[key];
    const isResult = (r: unknown): r is { status?: number; body?: unknown } =>
      !!r && typeof r === "object" && !Array.isArray(r) && "body" in r && Object.keys(r).every((k) => k === "status" || k === "body");
    const result = typeof route === "function" ? (route as Handler)({ ...init, url }) : isResult(route) ? route : { body: route };
    const status = result.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(result.body ?? {}), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fn);
  return { fn, calls };
}

export const navigation = {
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  pathname: "/",
  params: {} as Record<string, string>,
  search: new URLSearchParams(),
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigation.push, replace: navigation.replace, back: navigation.back, prefetch: vi.fn() }),
  usePathname: () => navigation.pathname,
  useParams: () => navigation.params,
  useSearchParams: () => navigation.search,
}));

export const monitorFixture = {
  id: 1,
  name: "Payments API",
  url: "https://api.example.com/health",
  method: "GET",
  enabled: true,
  interval_seconds: 300,
  timeout_seconds: 10,
  retries: 1,
  expected_status_codes: "200",
  follow_redirects: true,
  verify_tls: true,
  headers: [{ name: "X-Api-Key", value: "********" }],
  body: null,
  body_content_type: null,
  auth_type: "none",
  auth_username: null,
  has_auth_secret: false,
  keyword: null,
  keyword_mode: "contains",
  degraded_threshold_ms: null,
  change_detection_enabled: false,
  change_json_paths: [],
  change_ignore_fields: [],
  baseline_created_at: null,
  ssl_check_enabled: true,
  ssl: null,
  tags: ["prod"],
  notification_channel_ids: [],
  status: "up",
  next_check_at: new Date(Date.now() + 60_000).toISOString(),
  last_checked_at: new Date(Date.now() - 30_000).toISOString(),
  last_status_code: 200,
  last_response_time_ms: 123,
  last_error: null,
  last_error_category: null,
  consecutive_failures: 0,
  content_changed: false,
  uptime_24h: 99.5,
  created_at: new Date().toISOString(),
  updated_at: null,
};
