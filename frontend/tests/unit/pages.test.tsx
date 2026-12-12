import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockFetch, monitorFixture, navigation } from "./helpers";
import OverviewPage from "@/app/(app)/page";
import MonitorsPage from "@/app/(app)/monitors/page";
import IncidentsPage from "@/app/(app)/incidents/page";
import { AppShell } from "@/components/app-shell";

const emptyStats = {
  period: "24h",
  uptime_percentage: null,
  total_checks: 0,
  successful_checks: 0,
  failed_checks: 0,
  avg_response_time_ms: null,
  min_response_time_ms: null,
  max_response_time_ms: null,
};

function overview(total: number) {
  return {
    monitors: { total, up: total, down: 0, degraded: 0, paused: 0, pending: 0 },
    uptime_24h: { ...emptyStats, uptime_percentage: total ? 99.9 : null, total_checks: total ? 1000 : 0, avg_response_time_ms: total ? 142 : null },
    uptime_7d: emptyStats,
    active_incidents: 0,
    incidents: [],
    recent_checks: [],
    response_times_24h: [],
    uptime_series_7d: [],
    worker_heartbeat_at: new Date().toISOString(),
    onboarding_completed: true,
  };
}

const page = (items: unknown[]) => ({ items, total: items.length, page: 1, page_size: 25 });

beforeEach(() => {
  navigation.replace.mockReset();
  navigation.search = new URLSearchParams();
});

describe("Overview dashboard", () => {
  it("shows the empty state when no monitors exist", async () => {
    mockFetch({ "/api/overview": overview(0), "/api/monitors": page([]) });
    render(<OverviewPage />);
    expect(await screen.findByText("No monitors yet")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Add monitor/ }).length).toBeGreaterThan(0);
  });

  it("renders real metrics and the monitor table", async () => {
    mockFetch({ "/api/overview": overview(1), "/api/monitors": page([monitorFixture]) });
    render(<OverviewPage />);
    expect(await screen.findByText("99.90%")).toBeInTheDocument();
    expect(screen.getByText("142 ms")).toBeInTheDocument();
    expect(screen.getByText("Worker running")).toBeInTheDocument();
    const row = await screen.findByTestId("monitor-row-1");
    expect(within(row).getByText("Payments API")).toBeInTheDocument();
    expect(within(row).getByText("Up")).toBeInTheDocument();
    expect(within(row).getByText("123 ms")).toBeInTheDocument();
  });
});

describe("Monitors list", () => {
  it("sends search and status filters to the API", async () => {
    const { calls } = mockFetch({ "/api/monitors": page([monitorFixture]) });
    render(<MonitorsPage />);
    await screen.findByTestId("monitor-row-1");
    await userEvent.selectOptions(screen.getByLabelText("Filter by status"), "down");
    await waitFor(() => expect(calls.some((c) => c.url.includes("status=down"))).toBe(true));
    await userEvent.type(screen.getByLabelText("Search monitors"), "pay");
    await waitFor(() => expect(calls.some((c) => c.url.includes("q=pay"))).toBe(true));
  });

  it("shows a no-results state when filters match nothing", async () => {
    mockFetch({ "/api/monitors": page([]) });
    render(<MonitorsPage />);
    expect(await screen.findByText("No monitors yet")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Filter by status"), "paused");
    expect(await screen.findByText("No matching monitors")).toBeInTheDocument();
  });
});

describe("Incidents page", () => {
  it("lists incidents and filters by status", async () => {
    const incident = {
      id: 7, monitor_id: 1, monitor_name: "Payments API", monitor_url: "https://x", type: "timeout", condition: "availability",
      status: "open", started_at: new Date().toISOString(), last_failure_at: new Date().toISOString(), acknowledged_at: null,
      resolved_at: null, resolution: null, duration_seconds: 125, failure_count: 3, error_category: "timeout", error_message: "Request timed out", last_status_code: null,
    };
    mockFetch({ "/api/incidents": page([incident]) });
    render(<IncidentsPage />);
    expect(await screen.findByText("Payments API")).toBeInTheDocument();
    expect(screen.getByText("Timeout", { selector: "td" })).toBeInTheDocument();
    expect(screen.getByText("2m 5s")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Resolved" }));
    expect(navigation.replace).toHaveBeenCalledWith("/incidents?status=resolved");
  });
});

describe("Authentication states", () => {
  it("redirects to login when auth is enabled and the user is signed out", async () => {
    mockFetch({ "/api/auth/status": { auth_enabled: true, authenticated: false, username: null, admin_exists: true, onboarding_completed: true, csrf_token: null } });
    navigation.pathname = "/monitors";
    render(<AppShell><p>secret content</p></AppShell>);
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/login?next=%2Fmonitors"));
    expect(screen.queryByText("secret content")).not.toBeInTheDocument();
  });

  it("redirects to onboarding before setup is complete", async () => {
    mockFetch({ "/api/auth/status": { auth_enabled: false, authenticated: true, username: null, admin_exists: false, onboarding_completed: false, csrf_token: null } });
    render(<AppShell><p>content</p></AppShell>);
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/setup"));
  });

  it("renders the app and sign-out for authenticated users", async () => {
    mockFetch({ "/api/auth/status": { auth_enabled: true, authenticated: true, username: "admin", admin_exists: true, onboarding_completed: true, csrf_token: "t" } });
    render(<AppShell><p>dashboard content</p></AppShell>);
    expect(await screen.findByText("dashboard content")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sign out/ })).toBeInTheDocument();
    expect(navigation.replace).not.toHaveBeenCalled();
  });
});
