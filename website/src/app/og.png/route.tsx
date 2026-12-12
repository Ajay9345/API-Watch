import { ImageResponse } from "next/og";

export const dynamic = "force-static";
const size = { width: 1200, height: 630 };

// Served as /og.png (a real .png file in the static export).
export function GET() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#0b0d12", color: "#f4f5f7", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <svg width="64" height="64" viewBox="0 0 32 32">
            <rect width="32" height="32" rx="8" fill="#f4f5f7" />
            <path d="M6 17h5l2.5-6 4.5 12 3-8h5" fill="none" stroke="#0b0d12" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div style={{ fontSize: 44, fontWeight: 700 }}>APIWatch</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>Monitor your APIs.</div>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2, color: "#8b93a7" }}>On your infrastructure.</div>
          <div style={{ marginTop: 28, fontSize: 30, color: "#b6bccb" }}>Open-source, self-hosted API &amp; uptime monitoring</div>
        </div>
        <div style={{ display: "flex", gap: 16, fontSize: 24, color: "#b6bccb" }}>
          {["Free & open source", "Docker Compose", "Incidents & alerts", "SSL expiry alerts"].map((t) => (
            <div key={t} style={{ display: "flex", alignItems: "center", lineHeight: 1, whiteSpace: "nowrap", flexShrink: 0, border: "1px solid #2a2f3a", borderRadius: 999, padding: "14px 22px" }}>{t}</div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
