"use client";

import { useFieldArray, useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ChevronRight, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { INTERVALS, METHODS, intervalLabel } from "@/lib/format";
import type { Channel, Monitor } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { Button } from "./ui/button";
import { Field, Input, Select, Switch, Textarea } from "./ui/inputs";

const STATUS_RE = /^\s*(([1-5]xx|\d{3}(-\d{3})?)\s*)(,\s*([1-5]xx|\d{3}(-\d{3})?)\s*)*$/i;
const HEADER_RE = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,100}$/;
const MASK = "********";

function isHttpUrl(v: string) {
  try {
    const u = new URL(v);
    return (u.protocol === "http:" || u.protocol === "https:") && !!u.hostname;
  } catch {
    return false;
  }
}

const optionalInt = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d+$/.test(v) && +v >= min && +v <= max), `Enter a number between ${min} and ${max}`);

export const monitorSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(200),
    url: z
      .string()
      .trim()
      .min(1, "URL is required")
      .refine(isHttpUrl, "Enter a full http:// or https:// URL")
      .refine((v) => {
        try {
          const u = new URL(v);
          return !u.username && !u.password;
        } catch {
          return true;
        }
      }, "Don't put credentials in the URL; use Authentication below"),
    method: z.enum(METHODS),
    interval_seconds: z.string(),
    timeout_seconds: z
      .string()
      .refine((v) => /^\d+$/.test(v) && +v >= 1 && +v <= 300, "Timeout must be between 1 and 300 seconds"),
    retries: z.string().refine((v) => /^\d+$/.test(v) && +v <= 10, "Retries must be between 0 and 10"),
    expected_status_codes: z.string().regex(STATUS_RE, "Use codes like 200, 200-299 or 2xx"),
    headers: z.array(
      z.object({
        name: z.string().trim().regex(HEADER_RE, "Invalid header name"),
        value: z.string().refine((v) => !/[\r\n]/.test(v), "No line breaks"),
      }),
    ),
    body: z.string(),
    body_content_type: z.string(),
    auth_type: z.enum(["none", "basic", "bearer"]),
    auth_username: z.string(),
    auth_secret: z.string(),
    keyword: z.string().max(500),
    keyword_mode: z.enum(["contains", "not_contains"]),
    degraded_threshold_ms: optionalInt(1, 600000),
    change_detection_enabled: z.boolean(),
    change_json_paths: z.string(),
    change_ignore_fields: z.string(),
    ssl_check_enabled: z.boolean(),
    follow_redirects: z.boolean(),
    verify_tls: z.boolean(),
    tags: z.string(),
    notification_channel_ids: z.array(z.number()),
  })
  .superRefine((v, ctx) => {
    if (v.auth_type === "basic" && !v.auth_username.trim())
      ctx.addIssue({ code: "custom", path: ["auth_username"], message: "Username is required" });
  });

export type MonitorFormValues = z.infer<typeof monitorSchema>;

const splitList = (s: string) =>
  s
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

export function defaultsFrom(m?: Monitor, defaults?: { interval?: number; timeout?: number; retries?: number }): MonitorFormValues {
  return {
    name: m?.name ?? "",
    url: m?.url ?? "",
    method: m?.method ?? "GET",
    interval_seconds: String(m?.interval_seconds ?? defaults?.interval ?? 300),
    timeout_seconds: String(m?.timeout_seconds ?? defaults?.timeout ?? 10),
    retries: String(m?.retries ?? defaults?.retries ?? 1),
    expected_status_codes: m?.expected_status_codes ?? "200",
    headers: m?.headers ?? [],
    body: m?.body ?? "",
    body_content_type: m?.body_content_type ?? "",
    auth_type: m?.auth_type ?? "none",
    auth_username: m?.auth_username ?? "",
    auth_secret: "",
    keyword: m?.keyword ?? "",
    keyword_mode: m?.keyword_mode ?? "contains",
    degraded_threshold_ms: m?.degraded_threshold_ms ? String(m.degraded_threshold_ms) : "",
    change_detection_enabled: m?.change_detection_enabled ?? false,
    change_json_paths: (m?.change_json_paths ?? []).join(", "),
    change_ignore_fields: (m?.change_ignore_fields ?? []).join(", "),
    ssl_check_enabled: m?.ssl_check_enabled ?? true,
    follow_redirects: m?.follow_redirects ?? true,
    verify_tls: m?.verify_tls ?? true,
    tags: (m?.tags ?? []).join(", "),
    notification_channel_ids: m?.notification_channel_ids ?? [],
  };
}

export function toPayload(v: MonitorFormValues) {
  return {
    name: v.name.trim(),
    url: v.url.trim(),
    method: v.method,
    interval_seconds: Number(v.interval_seconds),
    timeout_seconds: Number(v.timeout_seconds),
    retries: Number(v.retries),
    expected_status_codes: v.expected_status_codes,
    headers: v.headers.filter((h) => h.name.trim()),
    body: v.body === "" ? null : v.body,
    body_content_type: v.body_content_type || null,
    auth_type: v.auth_type,
    auth_username: v.auth_type === "basic" ? v.auth_username : null,
    // Empty secret on edit keeps the stored one.
    auth_secret: v.auth_secret === "" ? null : v.auth_secret,
    keyword: v.keyword || null,
    keyword_mode: v.keyword_mode,
    degraded_threshold_ms: v.degraded_threshold_ms ? Number(v.degraded_threshold_ms) : null,
    change_detection_enabled: v.change_detection_enabled,
    change_json_paths: splitList(v.change_json_paths),
    change_ignore_fields: splitList(v.change_ignore_fields),
    ssl_check_enabled: v.ssl_check_enabled,
    follow_redirects: v.follow_redirects,
    verify_tls: v.verify_tls,
    tags: splitList(v.tags),
    notification_channel_ids: v.notification_channel_ids,
  };
}

function Section({
  title,
  description,
  defaultOpen,
  children,
}: {
  title: string;
  description: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group rounded-lg border bg-card">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-90" />
        <span className="text-sm font-medium">{title}</span>
        <span className="hidden truncate text-xs text-muted-foreground sm:inline">— {description}</span>
      </summary>
      <div className="grid gap-4 border-t px-4 py-4">{children}</div>
    </details>
  );
}

export function MonitorForm({
  monitor,
  defaults,
  allowedIntervals = INTERVALS,
  submitLabel,
  onSaved,
  onCancel,
  compact,
}: {
  monitor?: Monitor;
  defaults?: { interval?: number; timeout?: number; retries?: number };
  allowedIntervals?: number[];
  submitLabel?: string;
  onSaved: (m: Monitor) => void;
  onCancel?: () => void;
  compact?: boolean;
}) {
  const channels = useApi<Channel[]>(compact ? null : "/notifications");
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<MonitorFormValues>({
    resolver: zodResolver(monitorSchema),
    defaultValues: defaultsFrom(monitor, defaults),
  });
  const { register, control, handleSubmit, watch, formState, setError } = form;
  const headers = useFieldArray({ control, name: "headers" });
  const errors = formState.errors;
  const method = watch("method");
  const authType = watch("auth_type");
  const changeDetection = watch("change_detection_enabled");

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const payload = toPayload(values);
      const saved = monitor
        ? await api<Monitor>(`/monitors/${monitor.id}`, { method: "PUT", body: payload })
        : await api<Monitor>("/monitors", { method: "POST", body: payload });
      onSaved(saved);
    } catch (e) {
      if (e instanceof ApiError) {
        let mapped = false;
        for (const d of e.details) {
          const field = d.field.split(".")[0] as keyof MonitorFormValues;
          if (field && field in values) {
            setError(field, { message: d.message });
            mapped = true;
          }
        }
        if (!mapped) setFormError(e.message);
      } else setFormError(String(e));
    }
  });

  const id = (n: string) => `monitor-${n}`;

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate aria-label={monitor ? "Edit monitor" : "Create monitor"}>
      <div className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2">
        <Field label="Name" htmlFor={id("name")} error={errors.name?.message}>
          <Input id={id("name")} placeholder="Payments API" aria-invalid={!!errors.name} {...register("name")} />
        </Field>
        <Field label="Tags" htmlFor={id("tags")} hint="Comma separated, e.g. production, billing">
          <Input id={id("tags")} placeholder="production" {...register("tags")} />
        </Field>
        <div className="grid gap-4 sm:col-span-2 sm:grid-cols-[120px_1fr]">
          <Field label="Method" htmlFor={id("method")}>
            <Select id={id("method")} {...register("method")}>
              {METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Select>
          </Field>
          <Field label="URL" htmlFor={id("url")} error={errors.url?.message}>
            <Input
              id={id("url")}
              placeholder="https://api.example.com/health"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!!errors.url}
              className="font-mono text-[13px]"
              {...register("url")}
            />
          </Field>
        </div>
        <Field label="Check interval" htmlFor={id("interval")} error={errors.interval_seconds?.message}>
          <Select id={id("interval")} {...register("interval_seconds")}>
            {allowedIntervals.map((s) => (
              <option key={s} value={String(s)}>
                Every {intervalLabel(s)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Timeout (seconds)" htmlFor={id("timeout")} error={errors.timeout_seconds?.message}>
          <Input id={id("timeout")} inputMode="numeric" aria-invalid={!!errors.timeout_seconds} {...register("timeout_seconds")} />
        </Field>
        <Field
          label="Expected status codes"
          htmlFor={id("codes")}
          error={errors.expected_status_codes?.message}
          hint="e.g. 200, 201-204 or 2xx"
        >
          <Input id={id("codes")} className="font-mono text-[13px]" aria-invalid={!!errors.expected_status_codes} {...register("expected_status_codes")} />
        </Field>
        <Field
          label="Retries before alerting"
          htmlFor={id("retries")}
          error={errors.retries?.message}
          hint="Failed checks are re-tried this many times before an incident opens"
        >
          <Input id={id("retries")} inputMode="numeric" {...register("retries")} />
        </Field>
      </div>

      <Section title="Request" description="Headers, body and authentication">
        <div className="grid gap-2">
          <p className="text-sm font-medium">Headers</p>
          {headers.fields.map((f, i) => (
            <div key={f.id} className="grid grid-cols-[1fr_1.4fr_auto] gap-2">
              <Input placeholder="Header name" aria-label={`Header ${i + 1} name`} aria-invalid={!!errors.headers?.[i]?.name} {...register(`headers.${i}.name`)} />
              <Input
                placeholder="Value"
                aria-label={`Header ${i + 1} value`}
                className="font-mono text-[13px]"
                {...register(`headers.${i}.value`)}
              />
              <Button variant="ghost" size="icon" aria-label={`Remove header ${i + 1}`} onClick={() => headers.remove(i)}>
                <Trash2 />
              </Button>
              {errors.headers?.[i] ? (
                <p className="col-span-3 text-xs text-destructive">
                  {errors.headers[i]?.name?.message ?? errors.headers[i]?.value?.message}
                </p>
              ) : null}
            </div>
          ))}
          {monitor && headers.fields.some((h) => h.value === MASK) ? (
            <p className="text-xs text-muted-foreground">Values shown as {MASK} are stored encrypted and kept unless you change them.</p>
          ) : null}
          <div>
            <Button variant="outline" size="sm" onClick={() => headers.append({ name: "", value: "" })}>
              <Plus /> Add header
            </Button>
          </div>
        </div>
        {method !== "GET" && method !== "HEAD" ? (
          <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
            <Field label="Request body" htmlFor={id("body")}>
              <Textarea id={id("body")} rows={4} placeholder='{"ping": true}' {...register("body")} />
            </Field>
            <Field label="Content type" htmlFor={id("ctype")}>
              <Input id={id("ctype")} placeholder="application/json" {...register("body_content_type")} />
            </Field>
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Authentication" htmlFor={id("auth")}>
            <Select id={id("auth")} {...register("auth_type")}>
              <option value="none">None</option>
              <option value="basic">Basic auth</option>
              <option value="bearer">Bearer token</option>
            </Select>
          </Field>
          {authType === "basic" ? (
            <Field label="Username" htmlFor={id("auth-user")} error={errors.auth_username?.message}>
              <Input id={id("auth-user")} autoComplete="off" {...register("auth_username")} />
            </Field>
          ) : null}
          {authType !== "none" ? (
            <Field
              label={authType === "bearer" ? "Token" : "Password"}
              htmlFor={id("auth-secret")}
              hint={monitor?.has_auth_secret ? "Leave empty to keep the saved value" : "Stored encrypted"}
            >
              <Input id={id("auth-secret")} type="password" autoComplete="new-password" {...register("auth_secret")} />
            </Field>
          ) : null}
        </div>
      </Section>

      <Section title="Assertions" description="Keyword checks and performance thresholds">
        <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
          <Field label="Keyword" htmlFor={id("keyword")} hint="Checked against the response body (first 1 MB)">
            <Input id={id("keyword")} placeholder='"status":"ok"' className="font-mono text-[13px]" {...register("keyword")} />
          </Field>
          <Field label="Rule" htmlFor={id("kwmode")}>
            <Select id={id("kwmode")} {...register("keyword_mode")}>
              <option value="contains">Must contain</option>
              <option value="not_contains">Must not contain</option>
            </Select>
          </Field>
        </div>
        <Field
          label="Slow response threshold (ms)"
          htmlFor={id("slow")}
          error={errors.degraded_threshold_ms?.message}
          hint="Responses slower than this mark the monitor as degraded. Leave empty to disable."
        >
          <Input id={id("slow")} inputMode="numeric" placeholder="e.g. 1500" className="max-w-48" {...register("degraded_threshold_ms")} />
        </Field>
      </Section>

      <Section title="Response change detection" description="Get notified when the response content changes">
        <Controller
          control={control}
          name="change_detection_enabled"
          render={({ field }) => (
            <div className="flex items-center gap-3">
              <Switch id={id("change")} checked={field.value} onCheckedChange={field.onChange} label="Enable change detection" />
              <label htmlFor={id("change")} className="text-sm">
                Detect changes against a baseline (the first successful response)
              </label>
            </div>
          )}
        />
        {changeDetection ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Compare only these JSON paths"
              htmlFor={id("paths")}
              hint="Optional. e.g. version, data.items[0].price"
            >
              <Input id={id("paths")} className="font-mono text-[13px]" {...register("change_json_paths")} />
            </Field>
            <Field label="Ignore fields" htmlFor={id("ignore")} hint="Dynamic values such as timestamp, request_id, meta.generated_at">
              <Input id={id("ignore")} className="font-mono text-[13px]" {...register("change_ignore_fields")} />
            </Field>
          </div>
        ) : null}
      </Section>

      <Section title="Advanced" description="Redirects, TLS and certificate monitoring">
        {(
          [
            ["follow_redirects", "Follow redirects (each hop is validated)"],
            ["verify_tls", "Verify TLS certificates (recommended)"],
            ["ssl_check_enabled", "Monitor SSL certificate expiry for HTTPS URLs"],
          ] as const
        ).map(([name, label]) => (
          <Controller
            key={name}
            control={control}
            name={name}
            render={({ field }) => (
              <div className="flex items-center gap-3">
                <Switch id={id(name)} checked={field.value} onCheckedChange={field.onChange} label={label} />
                <label htmlFor={id(name)} className="text-sm">
                  {label}
                </label>
              </div>
            )}
          />
        ))}
      </Section>

      {!compact ? (
        <Section title="Notifications" description="Channels that receive alerts for this monitor">
          {channels.data?.length ? (
            <Controller
              control={control}
              name="notification_channel_ids"
              render={({ field }) => (
                <div className="grid gap-2">
                  {channels.data!.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[var(--brand)]"
                        disabled={c.apply_to_all_monitors}
                        checked={c.apply_to_all_monitors || field.value.includes(c.id)}
                        onChange={(e) =>
                          field.onChange(e.target.checked ? [...field.value, c.id] : field.value.filter((x) => x !== c.id))
                        }
                      />
                      {c.name} <span className="text-xs text-muted-foreground">({c.type}{c.apply_to_all_monitors ? ", all monitors" : ""})</span>
                    </label>
                  ))}
                </div>
              )}
            />
          ) : (
            <p className="text-sm text-muted-foreground">No notification channels yet. Add one on the Notifications page.</p>
          )}
        </Section>
      ) : null}

      {formError ? (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {formError}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? "Saving…" : (submitLabel ?? (monitor ? "Save changes" : "Create monitor"))}
        </Button>
      </div>
    </form>
  );
}
