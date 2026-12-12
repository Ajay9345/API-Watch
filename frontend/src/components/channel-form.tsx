"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Channel, ChannelType, EventType } from "@/lib/types";
import { EVENT_LABEL } from "@/lib/format";
import { Button } from "./ui/button";
import { Field, Input, Select, Switch } from "./ui/inputs";

interface FieldDef {
  key: string;
  label: string;
  type?: "text" | "password" | "number" | "select" | "list";
  placeholder?: string;
  hint?: string;
  secret?: boolean;
  optional?: boolean;
  options?: { value: string; label: string }[];
}

export const PROVIDERS: Record<ChannelType, { label: string; description: string; fields: FieldDef[] }> = {
  email: {
    label: "Email (SMTP)",
    description: "Send alerts through your own SMTP server or provider.",
    fields: [
      { key: "host", label: "SMTP host", placeholder: "smtp.example.com" },
      { key: "port", label: "Port", type: "number", placeholder: "587" },
      {
        key: "security",
        label: "Security",
        type: "select",
        options: [
          { value: "starttls", label: "STARTTLS (port 587)" },
          { value: "ssl", label: "SSL/TLS (port 465)" },
          { value: "none", label: "None (trusted networks only)" },
        ],
      },
      { key: "username", label: "Username", optional: true },
      { key: "password", label: "Password", type: "password", secret: true, optional: true },
      { key: "from_address", label: "From address", placeholder: "apiwatch@example.com" },
      { key: "to_addresses", label: "Recipients", type: "list", placeholder: "ops@example.com, oncall@example.com" },
    ],
  },
  telegram: {
    label: "Telegram",
    description: "Message a chat through your own Telegram bot.",
    fields: [
      { key: "bot_token", label: "Bot token", type: "password", secret: true, placeholder: "123456:ABC-DEF…", hint: "Create a bot with @BotFather" },
      { key: "chat_id", label: "Chat ID", placeholder: "-1001234567890" },
    ],
  },
  discord: {
    label: "Discord",
    description: "Post to a channel through a Discord webhook.",
    fields: [{ key: "webhook_url", label: "Webhook URL", type: "password", secret: true, placeholder: "https://discord.com/api/webhooks/…" }],
  },
  slack: {
    label: "Slack",
    description: "Post to a channel through a Slack incoming webhook.",
    fields: [{ key: "webhook_url", label: "Webhook URL", type: "password", secret: true, placeholder: "https://hooks.slack.com/services/…" }],
  },
  webhook: {
    label: "Generic webhook",
    description: "POST a JSON payload to any HTTP endpoint.",
    fields: [
      { key: "url", label: "Endpoint URL", placeholder: "https://example.com/apiwatch-hook" },
      {
        key: "secret",
        label: "Signing secret",
        type: "password",
        secret: true,
        optional: true,
        hint: "If set, requests include X-APIWatch-Signature: sha256=HMAC(body)",
      },
    ],
  },
};

const ALL_EVENTS: EventType[] = ["monitor_down", "monitor_recovered", "slow_response", "response_changed", "ssl_expiry"];

export function ChannelForm({ channel, onSaved, onCancel }: { channel?: Channel; onSaved: (c: Channel) => void; onCancel: () => void }) {
  const [type, setType] = useState<ChannelType>(channel?.type ?? "email");
  const [name, setName] = useState(channel?.name ?? "");
  const [enabled, setEnabled] = useState(channel?.enabled ?? true);
  const [allMonitors, setAllMonitors] = useState(channel?.apply_to_all_monitors ?? true);
  const [events, setEvents] = useState<EventType[]>(channel?.events ?? ["monitor_down", "monitor_recovered", "response_changed", "ssl_expiry"]);
  const [values, setValues] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(channel?.config ?? {})) {
      if (v === null || v === undefined) continue;
      if (PROVIDERS[channel!.type].fields.find((f) => f.key === k)?.secret) continue;
      out[k] = Array.isArray(v) ? v.join(", ") : String(v);
    }
    if (!channel) Object.assign(out, { port: "587", security: "starttls" });
    return out;
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const provider = PROVIDERS[type];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError("Name is required");
    const config: Record<string, unknown> = {};
    for (const f of provider.fields) {
      const raw = (values[f.key] ?? "").trim();
      if (f.secret && raw === "" && channel?.secrets_set[f.key]) continue; // keep stored secret
      if (raw === "") {
        if (!f.optional) return setError(`${f.label} is required`);
        continue;
      }
      config[f.key] = f.type === "number" ? Number(raw) : f.type === "list" ? raw.split(/[,\s]+/).filter(Boolean) : raw;
    }
    if (!events.length) return setError("Select at least one event");
    setSaving(true);
    try {
      const body = { name: name.trim(), type, enabled, config, events, apply_to_all_monitors: allMonitors };
      const saved = channel
        ? await api<Channel>(`/notifications/${channel.id}`, { method: "PUT", body })
        : await api<Channel>("/notifications", { method: "POST", body });
      onSaved(saved);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4" aria-label="Notification channel">
      {!channel ? (
        <Field label="Provider" htmlFor="ch-type">
          <Select id="ch-type" value={type} onChange={(e) => setType(e.target.value as ChannelType)}>
            {Object.entries(PROVIDERS).map(([k, p]) => (
              <option key={k} value={k}>{p.label}</option>
            ))}
          </Select>
        </Field>
      ) : null}
      <p className="-mt-2 text-xs text-muted-foreground">{provider.description}</p>
      <Field label="Name" htmlFor="ch-name">
        <Input id="ch-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={`${provider.label} alerts`} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {provider.fields.map((f) => {
          const fid = `ch-${f.key}`;
          const stored = channel?.secrets_set[f.key];
          return (
            <Field
              key={f.key}
              label={f.label + (f.optional ? " (optional)" : "")}
              htmlFor={fid}
              hint={f.secret && stored ? "Saved. Leave empty to keep the current value." : f.hint}
              className={f.type === "list" || f.key.includes("url") ? "sm:col-span-2" : undefined}
            >
              {f.type === "select" ? (
                <Select id={fid} value={values[f.key] ?? f.options![0].value} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}>
                  {f.options!.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </Select>
              ) : (
                <Input
                  id={fid}
                  type={f.type === "password" ? "password" : "text"}
                  inputMode={f.type === "number" ? "numeric" : undefined}
                  autoComplete={f.secret ? "new-password" : "off"}
                  placeholder={f.secret && stored ? "••••••••" : f.placeholder}
                  value={values[f.key] ?? ""}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                />
              )}
            </Field>
          );
        })}
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">Send notifications when</legend>
        {ALL_EVENTS.map((ev) => (
          <label key={ev} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[var(--brand)]"
              checked={events.includes(ev)}
              onChange={(e) => setEvents(e.target.checked ? [...events, ev] : events.filter((x) => x !== ev))}
            />
            {EVENT_LABEL[ev]}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <Switch id="ch-all" checked={allMonitors} onCheckedChange={setAllMonitors} label="Apply to all monitors" />
          <label htmlFor="ch-all" className="text-sm">Apply to all monitors (otherwise select it per monitor)</label>
        </div>
        <div className="flex items-center gap-3">
          <Switch id="ch-enabled" checked={enabled} onCheckedChange={setEnabled} label="Enabled" />
          <label htmlFor="ch-enabled" className="text-sm">Enabled</label>
        </div>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : channel ? "Save channel" : "Add channel"}</Button>
      </div>
    </form>
  );
}
