// Repository links are configurable so forks and the final repository location
// can be set at build time (e.g. in Vercel project settings).
const repo = (process.env.NEXT_PUBLIC_REPO_URL ?? "https://github.com/Ajay9345/API-Watch").replace(/\/$/, "");

export const site = {
  name: "APIWatch",
  tagline: "Monitor your APIs. On your infrastructure.",
  description:
    "Open-source API monitoring that gives you complete visibility into uptime, performance, and incidents. Self-hosted, private, and under your control.",
  version: "0.1.0",
  repo,
  issues: `${repo}/issues`,
  discussions: `${repo}/discussions`,
  releases: `${repo}/releases`,
  license: `${repo}/blob/main/LICENSE`,
  contributing: `${repo}/blob/main/CONTRIBUTING.md`,
  security: `${repo}/security/policy`,
  cloneUrl: `${repo}.git`,
};
