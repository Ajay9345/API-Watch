import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockFetch, monitorFixture } from "./helpers";
import { MonitorForm } from "@/components/monitor-form";
import type { Monitor } from "@/lib/types";

describe("MonitorForm", () => {
  it("validates required fields and URL format before submitting", async () => {
    const { calls } = mockFetch({ "/api/notifications": [] });
    const onSaved = vi.fn();
    render(<MonitorForm onSaved={onSaved} />);
    await userEvent.click(screen.getByRole("button", { name: "Create monitor" }));
    expect(await screen.findByText("Name is required")).toBeInTheDocument();
    expect(screen.getByText("URL is required")).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Name"), "API");
    await userEvent.type(screen.getByLabelText("URL"), "ftp://example.com");
    await userEvent.click(screen.getByRole("button", { name: "Create monitor" }));
    expect(await screen.findByText("Enter a full http:// or https:// URL")).toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText("URL"));
    await userEvent.type(screen.getByLabelText("URL"), "https://user:pw@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Create monitor" }));
    expect(await screen.findByText(/Don't put credentials in the URL/)).toBeInTheDocument();

    const codes = screen.getByLabelText("Expected status codes");
    await userEvent.clear(codes);
    await userEvent.type(codes, "ok");
    await userEvent.click(screen.getByRole("button", { name: "Create monitor" }));
    expect(await screen.findByText(/Use codes like 200/)).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("creates a monitor with the expected payload", async () => {
    const { calls } = mockFetch({
      "/api/notifications": [],
      "POST /api/monitors": { status: 201, body: monitorFixture },
    });
    const onSaved = vi.fn();
    render(<MonitorForm onSaved={onSaved} />);
    await userEvent.type(screen.getByLabelText("Name"), "Payments API");
    await userEvent.type(screen.getByLabelText("URL"), "https://api.example.com/health");
    await userEvent.selectOptions(screen.getByLabelText("Check interval"), "60");
    await userEvent.type(screen.getByLabelText(/Tags/), "prod, billing");
    await userEvent.click(screen.getByRole("button", { name: "Create monitor" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const post = calls.find((c) => c.method === "POST")!;
    expect(post.body).toMatchObject({
      name: "Payments API",
      url: "https://api.example.com/health",
      method: "GET",
      interval_seconds: 60,
      timeout_seconds: 10,
      expected_status_codes: "200",
      tags: ["prod", "billing"],
      auth_secret: null,
    });
  });

  it("maps server validation errors to fields", async () => {
    mockFetch({
      "/api/notifications": [],
      "POST /api/monitors": {
        status: 422,
        body: { error: { code: "validation_error", message: "x", details: [{ field: "url", message: "localhost targets are not allowed" }] } },
      },
    });
    render(<MonitorForm onSaved={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Name"), "Local");
    await userEvent.type(screen.getByLabelText("URL"), "http://localhost:8000");
    await userEvent.click(screen.getByRole("button", { name: "Create monitor" }));
    expect(await screen.findByText("localhost targets are not allowed")).toBeInTheDocument();
  });

  it("edits an existing monitor and keeps masked secrets", async () => {
    const { calls } = mockFetch({
      "/api/notifications": [],
      "PUT /api/monitors/1": { body: monitorFixture },
    });
    const onSaved = vi.fn();
    render(<MonitorForm monitor={monitorFixture as unknown as Monitor} onSaved={onSaved} />);
    expect(screen.getByLabelText("Name")).toHaveValue("Payments API");
    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.type(screen.getByLabelText("Name"), "Payments v2");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const put = calls.find((c) => c.method === "PUT")!;
    expect(put.body).toMatchObject({ name: "Payments v2", headers: [{ name: "X-Api-Key", value: "********" }] });
  });
});
