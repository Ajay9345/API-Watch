import { describe, expect, it } from "vitest";
import { formatBytes, formatDuration, formatMs, formatPct, intervalLabel, timeAgo } from "@/lib/format";
import { qs } from "@/lib/api";

describe("format helpers", () => {
  it("formats durations", () => {
    expect(formatDuration(42)).toBe("42s");
    expect(formatDuration(125)).toBe("2m 5s");
    expect(formatDuration(3 * 3600 + 120)).toBe("3h 2m");
    expect(formatDuration(2 * 86400 + 3600)).toBe("2d 1h");
  });
  it("formats ms, percentages, bytes and intervals", () => {
    expect(formatMs(null)).toBe("—");
    expect(formatMs(123.4)).toBe("123 ms");
    expect(formatMs(12_345)).toBe("12.3 s");
    expect(formatPct(100)).toBe("100%");
    expect(formatPct(99.123)).toBe("99.12%");
    expect(formatPct(null)).toBe("—");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(intervalLabel(300)).toBe("5 min");
    expect(intervalLabel(3600)).toBe("1 h");
  });
  it("formats relative times", () => {
    const now = Date.now();
    expect(timeAgo(null)).toBe("Never");
    expect(timeAgo(new Date(now - 90_000).toISOString(), now)).toBe("1m ago");
    expect(timeAgo(new Date(now + 120_000).toISOString(), now)).toBe("in 2m 0s");
  });
  it("builds query strings without empty values", () => {
    expect(qs({ a: 1, b: "", c: null, d: "x y" })).toBe("?a=1&d=x+y");
    expect(qs({})).toBe("");
  });
});
