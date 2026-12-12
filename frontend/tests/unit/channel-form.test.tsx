import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockFetch } from "./helpers";
import { ChannelForm } from "@/components/channel-form";
import type { Channel } from "@/lib/types";

describe("ChannelForm", () => {
  it("requires provider fields", async () => {
    const { calls } = mockFetch({});
    render(<ChannelForm onSaved={vi.fn()} onCancel={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Name"), "Ops email");
    await userEvent.click(screen.getByRole("button", { name: "Add channel" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("SMTP host is required");
    expect(calls).toHaveLength(0);
  });

  it("creates an SMTP channel with parsed recipients", async () => {
    const { calls } = mockFetch({ "POST /api/notifications": { status: 201, body: { id: 1, name: "Ops email" } } });
    const onSaved = vi.fn();
    render(<ChannelForm onSaved={onSaved} onCancel={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Name"), "Ops email");
    await userEvent.type(screen.getByLabelText("SMTP host"), "smtp.example.com");
    await userEvent.type(screen.getByLabelText("Password (optional)"), "pw");
    await userEvent.type(screen.getByLabelText("From address"), "apiwatch@example.com");
    await userEvent.type(screen.getByLabelText("Recipients"), "a@example.com, b@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Add channel" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(calls[0].body).toMatchObject({
      type: "email",
      config: { host: "smtp.example.com", port: 587, security: "starttls", password: "pw", to_addresses: ["a@example.com", "b@example.com"] },
    });
  });

  it("does not resend stored secrets when editing", async () => {
    const channel: Channel = {
      id: 3, name: "TG", type: "telegram", enabled: true, config: { bot_token: null, chat_id: "42" },
      secrets_set: { bot_token: true }, events: ["monitor_down"], apply_to_all_monitors: true, created_at: "", updated_at: null,
    };
    const { calls } = mockFetch({ "PUT /api/notifications/3": { body: channel } });
    render(<ChannelForm channel={channel} onSaved={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText("Saved. Leave empty to keep the current value.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save channel" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toMatchObject({ config: { chat_id: "42" } });
    expect((calls[0].body as { config: Record<string, unknown> }).config).not.toHaveProperty("bot_token");
  });
});
