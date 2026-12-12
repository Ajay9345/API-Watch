"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import type { AuthStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";
import { AuthContext } from "./auth-context";
import { Skeleton } from "./ui/misc";

const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/monitors", label: "Monitors", icon: Activity },
  { href: "/incidents", label: "Incidents", icon: AlertTriangle },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/docs", label: "Documentation", icon: BookOpen },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}

function Nav({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-0.5" aria-label="Main">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors",
              active ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await api<AuthStatus>("/auth/status"));
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onUnauthorized = () => void refresh();
    window.addEventListener("apiwatch:unauthorized", onUnauthorized);
    return () => window.removeEventListener("apiwatch:unauthorized", onUnauthorized);
  }, [refresh]);

  useEffect(() => {
    if (!status) return;
    if (status.auth_enabled && !status.authenticated) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    else if (!status.onboarding_completed) router.replace("/setup");
  }, [status, pathname, router]);

  if (loadError && !status) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md space-y-2 text-center">
          <p className="font-medium">Cannot reach the APIWatch backend</p>
          <p className="text-sm text-muted-foreground">
            {loadError}. Check that the backend container is running (<code>docker compose ps</code>).
          </p>
        </div>
      </div>
    );
  }

  const ready = status && (!status.auth_enabled || status.authenticated) && status.onboarding_completed;

  const logout = async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    await refresh();
  };

  return (
    <AuthContext.Provider value={{ status, refresh }}>
      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r bg-card/50 px-3 py-4 lg:flex">
          <Link href="/" className="mb-6 px-2.5">
            <Logo />
          </Link>
          <Nav pathname={pathname} />
          <div className="mt-auto space-y-3 px-1">
            {status?.auth_enabled && status.authenticated ? (
              <button
                type="button"
                onClick={logout}
                className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <LogOut className="h-4 w-4" />
                Sign out <span className="truncate text-xs">({status.username})</span>
              </button>
            ) : null}
            <ThemeToggle />
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/90 px-4 backdrop-blur lg:hidden">
            <Link href="/">
              <Logo />
            </Link>
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
              className="rounded-md p-2 hover:bg-accent"
            >
              <Menu className="h-5 w-5" />
            </button>
          </header>

          {mobileOpen ? (
            <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
              <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
              <div className="absolute inset-y-0 left-0 flex w-64 flex-col bg-card px-3 py-4 shadow-xl">
                <div className="mb-6 flex items-center justify-between px-2.5">
                  <Logo />
                  <button type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)}>
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <Nav pathname={pathname} onNavigate={() => setMobileOpen(false)} />
                <div className="mt-auto px-1">
                  <ThemeToggle />
                </div>
              </div>
            </div>
          ) : null}

          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {ready ? (
              children
            ) : (
              <div className="space-y-4" aria-busy="true">
                <Skeleton className="h-8 w-48" />
                <Skeleton className="h-32 w-full" />
                <Skeleton className="h-64 w-full" />
              </div>
            )}
          </main>
        </div>
      </div>
    </AuthContext.Provider>
  );
}
