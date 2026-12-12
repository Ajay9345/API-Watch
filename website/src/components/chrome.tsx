"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Github, Menu, Moon, Sun, X } from "lucide-react";
import { site } from "@/lib/site";

export function LogoMark({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-fg" />
      <path d="M6 17h5l2.5-6 4.5 12 3-8h5" fill="none" className="stroke-bg" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const NAV = [
  { href: "/features", label: "Features" },
  { href: "/install", label: "Install" },
  { href: "/docs", label: "Docs" },
  { href: "/faq", label: "FAQ" },
  { href: "/changelog", label: "Changelog" },
  { href: "/github", label: "Open source" },
];

function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <button
      type="button"
      aria-label="Toggle theme"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      className="rounded-md p-2 text-muted-fg hover:bg-muted hover:text-fg"
    >
      {mounted && resolvedTheme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

export function Header() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b bg-bg/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <LogoMark /> APIWatch
        </Link>
        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`rounded-md px-3 py-1.5 text-sm ${pathname.startsWith(n.href) ? "text-fg" : "text-muted-fg hover:text-fg"}`}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1">
          <ThemeButton />
          <a href={site.repo} className="hidden items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-muted sm:flex">
            <Github className="h-4 w-4" /> GitHub
          </a>
          <button type="button" className="rounded-md p-2 md:hidden" aria-label="Menu" onClick={() => setOpen(!open)}>
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {open ? (
        <nav className="border-t px-5 py-3 md:hidden" aria-label="Mobile">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="block py-2 text-sm">
              {n.label}
            </Link>
          ))}
          <a href={site.repo} className="block py-2 text-sm">GitHub</a>
        </nav>
      ) : null}
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-24 border-t">
      <div className="mx-auto grid max-w-6xl gap-8 px-5 py-12 text-sm sm:grid-cols-4">
        <div className="space-y-2 sm:col-span-2">
          <p className="flex items-center gap-2 font-semibold"><LogoMark className="h-5 w-5" /> APIWatch</p>
          <p className="max-w-sm text-muted-fg">{site.tagline} Free and open source under the AGPL-3.0.</p>
        </div>
        <div className="space-y-2">
          <p className="font-medium">Product</p>
          <ul className="space-y-1.5 text-muted-fg">
            <li><Link href="/features" className="hover:text-fg">Features</Link></li>
            <li><Link href="/install" className="hover:text-fg">Install</Link></li>
            <li><Link href="/docs" className="hover:text-fg">Documentation</Link></li>
            <li><Link href="/faq" className="hover:text-fg">FAQ</Link></li>
            <li><Link href="/changelog" className="hover:text-fg">Changelog</Link></li>
          </ul>
        </div>
        <div className="space-y-2">
          <p className="font-medium">Project</p>
          <ul className="space-y-1.5 text-muted-fg">
            <li><a href={site.repo} className="hover:text-fg">Source code</a></li>
            <li><a href={site.issues} className="hover:text-fg">Issues</a></li>
            <li><a href={site.discussions} className="hover:text-fg">Discussions</a></li>
            <li><a href={site.license} className="hover:text-fg">License</a></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
