"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";

interface State<T> {
  data: T | undefined;
  error: ApiError | undefined;
  loading: boolean;
}

/**
 * Fetch JSON from the backend, optionally polling. Polling pauses while the
 * tab is hidden so idle dashboards don't generate load.
 */
export function useApi<T>(path: string | null, opts: { refreshInterval?: number } = {}) {
  const [state, setState] = useState<State<T>>({ data: undefined, error: undefined, loading: !!path });
  const pathRef = useRef(path);
  pathRef.current = path;

  const load = useCallback(async () => {
    const current = pathRef.current;
    if (!current) return;
    try {
      const data = await api<T>(current);
      if (pathRef.current === current) setState({ data, error: undefined, loading: false });
    } catch (e) {
      if (pathRef.current === current)
        setState((s) => ({ data: s.data, error: e instanceof ApiError ? e : new ApiError(0, "error", String(e)), loading: false }));
    }
  }, []);

  useEffect(() => {
    if (!path) return;
    setState((s) => ({ ...s, loading: true }));
    void load();
  }, [path, load]);

  useEffect(() => {
    if (!path || !opts.refreshInterval) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, opts.refreshInterval);
    const onVisible = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [path, opts.refreshInterval, load]);

  return { ...state, reload: load, setData: (data: T) => setState({ data, error: undefined, loading: false }) };
}
