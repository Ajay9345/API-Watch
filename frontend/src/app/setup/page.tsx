"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Activity, Bell, CheckCircle2, LineChart, Lock, ShieldCheck } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { AuthStatus, Channel, Monitor, Settings } from "@/lib/types";
import { intervalLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/logo";
import { MonitorForm } from "@/components/monitor-form";
import { ChannelForm } from "@/components/channel-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/inputs";
import { Skeleton } from "@/components/ui/misc";

type Step = "admin" | "welcome" | "monitor" | "alerts" | "done";
const STEPS: { id: Step; label: string }[] = [
  { id: "welcome", label: "Welcome" },
  { id: "monitor", label: "First monitor" },
  { id: "alerts", label: "Alerts" },
  { id: "done", label: "Finish" },
];

function AdminStep({ onDone }: { onDone: () => void }) {
  const [token, setToken] = useState("");
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 12) return setError("Use a password with at least 12 characters");
    if (password !== confirm) return setError("Passwords do not match");
    try {
      await api("/auth/setup", { method: "POST", body: { setup_token: token.trim(), username, password } });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    }
  };
  return (
    <form onSubmit={submit} className="grid gap-4" aria-label="Create administrator">
      <div className="flex items-start gap-3 rounded-md border bg-muted/50 p-3 text-sm">
        <Lock className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Authentication is enabled. Create the administrator account using the one-time setup token printed in the backend logs:
          <code className="mt-1 block font-mono text-xs">docker compose logs backend | grep &quot;SETUP TOKEN&quot;</code>
        </p>
      </div>
      <Field label="Setup token" htmlFor="setup-token">
        <Input id="setup-token" autoComplete="off" className="font-mono" value={token} onChange={(e) => setToken(e.target.value)} required />
      </Field>
      <Field label="Username" htmlFor="setup-user">
        <Input id="setup-user" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Password" htmlFor="setup-pass" hint="At least 12 characters">
          <Input id="setup-pass" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        <Field label="Confirm password" htmlFor="setup-confirm">
          <Input id="setup-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </Field>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="flex justify-end"><Button type="submit">Create administrator</Button></div>
    </form>
  );
}

export default function SetupPage() {
  const router = useRouter();
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [step, setStep] = useState<Step>("welcome");
  const [monitor, setMonitor] = useState<Monitor | null>(null);
  const [channel, setChannel] = useState<Channel | null>(null);
  const [finishing, setFinishing] = useState(false);

  const load = useCallback(async () => {
    const s = await api<AuthStatus>("/auth/status");
    setAuth(s);
    if (s.auth_enabled && !s.admin_exists) {
      setStep("admin");
      return;
    }
    if (s.auth_enabled && !s.authenticated) {
      router.replace("/login?next=/setup");
      return;
    }
    if (s.onboarding_completed) {
      router.replace("/");
      return;
    }
    setSettings(await api<Settings>("/settings"));
    setStep((cur) => (cur === "admin" ? "welcome" : cur));
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const finish = async () => {
    setFinishing(true);
    await api("/setup/complete", { method: "POST" });
    router.replace("/");
  };

  const index = STEPS.findIndex((s) => s.id === step);

  return (
    <div className="min-h-screen bg-muted/30">
      <div className="mx-auto max-w-3xl px-4 py-10">
        <div className="mb-8 flex items-center justify-between">
          <Logo />
          {step !== "admin" ? (
            <ol className="hidden items-center gap-2 text-xs sm:flex" aria-label="Setup progress">
              {STEPS.map((s, i) => (
                <li key={s.id} className={cn("flex items-center gap-2", i <= index ? "text-foreground" : "text-muted-foreground")}>
                  <span className={cn("flex h-5 w-5 items-center justify-center rounded-full border text-[10px]", i < index && "border-up bg-up text-white", i === index && "border-foreground")}>
                    {i < index ? "✓" : i + 1}
                  </span>
                  {s.label}
                  {i < STEPS.length - 1 ? <span className="w-4 border-t" /> : null}
                </li>
              ))}
            </ol>
          ) : null}
        </div>

        {!auth ? (
          <Skeleton className="h-80" />
        ) : step === "admin" ? (
          <Card><CardContent className="p-6">
            <h1 className="mb-4 text-xl font-semibold tracking-tight">Create the administrator</h1>
            <AdminStep onDone={() => void load()} />
          </CardContent></Card>
        ) : step === "welcome" ? (
          <Card><CardContent className="space-y-6 p-6 sm:p-8">
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight">Welcome to APIWatch</h1>
              <p className="text-muted-foreground">
                APIWatch checks your API endpoints on a schedule, records availability and response times, opens incidents when something breaks and tells you about it. Everything runs on this server; no external account is needed.
              </p>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2">
              {[
                { icon: Activity, title: "Scheduled checks", text: "Every 1 to 60 minutes, by a background worker." },
                { icon: LineChart, title: "Uptime & latency", text: "History, charts and per-endpoint analytics." },
                { icon: Bell, title: "Alerts", text: "Email, Telegram, Discord, Slack or webhooks — your own credentials." },
                { icon: ShieldCheck, title: "Private by default", text: "Your data stays in your PostgreSQL database." },
              ].map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border bg-muted"><Icon className="h-4 w-4" /></div>
                  <div><p className="text-sm font-medium">{title}</p><p className="text-sm text-muted-foreground">{text}</p></div>
                </li>
              ))}
            </ul>
            <div className="flex justify-end"><Button onClick={() => setStep("monitor")}>Get started</Button></div>
          </CardContent></Card>
        ) : step === "monitor" ? (
          <div className="space-y-4">
            <div>
              <h1 className="text-xl font-semibold tracking-tight">Create your first monitor</h1>
              <p className="text-sm text-muted-foreground">Enter an endpoint and how often to check it. Everything else is optional and can be changed later.</p>
            </div>
            {settings ? (
              <MonitorForm
                compact
                defaults={{ interval: settings.default_interval_seconds, timeout: settings.default_timeout_seconds, retries: settings.default_retries }}
                allowedIntervals={settings.allowed_intervals}
                submitLabel="Create monitor and continue"
                onSaved={(m) => { setMonitor(m); setStep("alerts"); }}
              />
            ) : <Skeleton className="h-80" />}
            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => setStep("welcome")}>Back</Button>
              <Button variant="ghost" onClick={() => setStep("alerts")}>Skip for now</Button>
            </div>
          </div>
        ) : step === "alerts" ? (
          <Card><CardContent className="space-y-4 p-6">
            <div>
              <h1 className="text-xl font-semibold tracking-tight">Configure alerts</h1>
              <p className="text-sm text-muted-foreground">Choose where APIWatch sends notifications. You can skip this and add channels later.</p>
            </div>
            <ChannelForm
              onCancel={() => setStep("done")}
              onSaved={(c) => { setChannel(c); setStep("done"); }}
            />
            <div className="flex justify-between border-t pt-4">
              <Button variant="ghost" onClick={() => setStep("monitor")}>Back</Button>
              <Button variant="outline" onClick={() => setStep("done")}>Skip notifications</Button>
            </div>
          </CardContent></Card>
        ) : (
          <Card><CardContent className="space-y-5 p-6 sm:p-8">
            <CheckCircle2 className="h-10 w-10 text-up" />
            <div className="space-y-1">
              <h1 className="text-xl font-semibold tracking-tight">You&apos;re all set</h1>
              <p className="text-sm text-muted-foreground">The worker checks monitors in the background. Results appear on the dashboard within seconds.</p>
            </div>
            <ul className="space-y-1 text-sm">
              <li>{monitor ? `✓ Monitoring ${monitor.name} every ${intervalLabel(monitor.interval_seconds)}` : "• No monitor created yet"}</li>
              <li>{channel ? `✓ Alerts go to ${channel.name}` : "• No notification channel configured"}</li>
            </ul>
            <div className="flex justify-end"><Button onClick={finish} disabled={finishing}>Go to dashboard</Button></div>
          </CardContent></Card>
        )}
      </div>
    </div>
  );
}
