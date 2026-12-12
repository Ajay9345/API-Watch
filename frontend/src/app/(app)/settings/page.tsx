"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { Settings } from "@/lib/types";
import { intervalLabel, timeAgo } from "@/lib/format";
import { useAuth } from "@/components/auth-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/inputs";
import { PageHeader, Skeleton } from "@/components/ui/misc";

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[180px_1fr] gap-3 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function Code({ children }: { children: string }) {
  return <pre className="overflow-x-auto rounded-md border bg-muted px-3 py-2 font-mono text-xs">{children}</pre>;
}

function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (next.length < 12) return setError("Use at least 12 characters");
    if (next !== confirm) return setError("Passwords do not match");
    try {
      await api("/auth/change-password", { method: "POST", body: { current_password: current, new_password: next } });
      toast.success("Password changed. Other sessions were signed out.");
      setCurrent(""); setNext(""); setConfirm("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    }
  };
  return (
    <form onSubmit={submit} className="grid max-w-md gap-3" aria-label="Change password">
      <Field label="Current password" htmlFor="pw-current">
        <Input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      </Field>
      <Field label="New password" htmlFor="pw-new" hint="At least 12 characters">
        <Input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
      </Field>
      <Field label="Confirm new password" htmlFor="pw-confirm">
        <Input id="pw-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </Field>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div><Button type="submit">Change password</Button></div>
    </form>
  );
}

export default function SettingsPage() {
  const { data, setData } = useApi<Settings>("/settings", { refreshInterval: 60_000 });
  const { status } = useAuth();
  const [form, setForm] = useState({ retention_days: "", default_interval_seconds: "", default_timeout_seconds: "", default_retries: "", ssl: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data)
      setForm({
        retention_days: String(data.retention_days),
        default_interval_seconds: String(data.default_interval_seconds),
        default_timeout_seconds: String(data.default_timeout_seconds),
        default_retries: String(data.default_retries),
        ssl: data.ssl_expiry_thresholds.join(", "),
      });
  }, [data]);

  if (!data) return <Skeleton className="h-96" />;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api<Settings>("/settings", {
        method: "PUT",
        body: {
          retention_days: Number(form.retention_days),
          default_interval_seconds: Number(form.default_interval_seconds),
          default_timeout_seconds: Number(form.default_timeout_seconds),
          default_retries: Number(form.default_retries),
          ssl_expiry_thresholds: form.ssl.split(/[,\s]+/).filter(Boolean).map(Number),
        },
      });
      setData(updated);
      toast.success("Settings saved");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const workerOk = data.worker_heartbeat_at && Date.now() - new Date(data.worker_heartbeat_at).getTime() < 120_000;

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Application configuration. Deployment options (auth, network policy, limits) are set with environment variables." />

      {!data.auth_enabled ? (
        <div role="alert" className="flex gap-3 rounded-lg border border-degraded/40 bg-degraded/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-degraded" />
          <div>
            <p className="font-medium">Authentication is disabled</p>
            <p className="text-muted-foreground">
              Anyone who can reach this address can view and change your monitors. Only run without authentication on a trusted private network, or set{" "}
              <code className="font-mono">AUTH_ENABLED=true</code> in <code className="font-mono">.env</code> and restart.
            </p>
          </div>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Monitoring defaults and data retention</CardTitle>
          <CardDescription>Defaults apply to new monitors. Old check results are deleted after the retention period; incidents and configuration are kept.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={save} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Application settings">
            <Field label="Keep check history (days)" htmlFor="s-ret">
              <Input id="s-ret" inputMode="numeric" value={form.retention_days} onChange={(e) => setForm({ ...form, retention_days: e.target.value })} />
            </Field>
            <Field label="Default interval" htmlFor="s-int">
              <Select id="s-int" value={form.default_interval_seconds} onChange={(e) => setForm({ ...form, default_interval_seconds: e.target.value })}>
                {data.allowed_intervals.map((i) => <option key={i} value={i}>Every {intervalLabel(i)}</option>)}
              </Select>
            </Field>
            <Field label="Default timeout (seconds)" htmlFor="s-to" hint={`Maximum ${data.max_timeout_seconds}s`}>
              <Input id="s-to" inputMode="numeric" value={form.default_timeout_seconds} onChange={(e) => setForm({ ...form, default_timeout_seconds: e.target.value })} />
            </Field>
            <Field label="Default retries" htmlFor="s-retry">
              <Input id="s-retry" inputMode="numeric" value={form.default_retries} onChange={(e) => setForm({ ...form, default_retries: e.target.value })} />
            </Field>
            <Field label="SSL expiry alerts (days before)" htmlFor="s-ssl" hint="e.g. 30, 14, 7, 3">
              <Input id="s-ssl" value={form.ssl} onChange={(e) => setForm({ ...form, ssl: e.target.value })} />
            </Field>
            <div className="flex items-end sm:col-span-2 lg:col-span-3">
              <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save settings"}</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {data.auth_enabled && status?.authenticated ? (
        <Card>
          <CardHeader>
            <CardTitle>Administrator account</CardTitle>
            <CardDescription>Signed in as {status.username}. Changing the password signs out all other sessions.</CardDescription>
          </CardHeader>
          <CardContent><PasswordForm /></CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" /> Security</CardTitle></CardHeader>
          <CardContent>
            <dl className="divide-y">
              <Info label="Authentication">{data.auth_enabled ? "Enabled (single administrator)" : "Disabled"}</Info>
              <Info label="Private network targets">
                {data.allow_private_networks
                  ? "Allowed (ALLOW_PRIVATE_NETWORKS=true)"
                  : data.allowed_private_cidrs.length
                    ? `Only ${data.allowed_private_cidrs.join(", ")}`
                    : "Blocked (recommended)"}
              </Info>
              <Info label="Secret encryption">
                {data.encryption_key_source === "environment" ? "Key from ENCRYPTION_KEY" : "Key generated in the data volume (back up /data/encryption.key)"}
              </Info>
              <Info label="TLS verification">Enabled by default for every monitor</Info>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>System</CardTitle></CardHeader>
          <CardContent>
            <dl className="divide-y">
              <Info label="APIWatch version">{data.version}</Info>
              <Info label="Monitoring worker">
                <span className={workerOk ? "text-up" : "text-degraded"}>
                  {data.worker_heartbeat_at ? `${workerOk ? "Running" : "Not responding"} · last heartbeat ${timeAgo(data.worker_heartbeat_at)}` : "No heartbeat yet"}
                </span>
              </Info>
              <Info label="Worker concurrency">{data.worker_max_concurrency} checks · polls every {data.worker_poll_interval}s</Info>
              <Info label="Database">{data.database}</Info>
              <Info label="Environment">{data.environment}</Info>
            </dl>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Backups</CardTitle>
          <CardDescription>APIWatch stores everything in PostgreSQL plus the encryption key. Run these on the Docker host from the APIWatch directory.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>Back up the database:</p>
          <Code>{`docker compose exec -T postgres pg_dump -U apiwatch -Fc apiwatch > apiwatch-$(date +%F).dump`}</Code>
          <p>Back up the encryption key (needed to decrypt stored credentials):</p>
          <Code>{`docker compose cp backend:/data/encryption.key ./encryption.key`}</Code>
          <p className="text-muted-foreground">Restore instructions are in docs/backup-restore.md.</p>
        </CardContent>
      </Card>
    </div>
  );
}
