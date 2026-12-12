"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MoreHorizontal, Pause, Pencil, Play, RefreshCw, Trash2, Eye } from "lucide-react";
import { api } from "@/lib/api";
import type { Check, Monitor } from "@/lib/types";
import { formatMs } from "@/lib/format";
import { Button } from "./ui/button";
import { ConfirmDialog } from "./ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "./ui/dropdown";

export async function runManualCheck(monitor: Pick<Monitor, "id" | "name">) {
  const id = toast.loading(`Checking ${monitor.name}…`);
  try {
    const c = await api<Check>(`/monitors/${monitor.id}/check`, { method: "POST" });
    if (c.success) toast.success(`${monitor.name}: HTTP ${c.status_code} in ${formatMs(c.response_time_ms)}`, { id });
    else toast.error(`${monitor.name}: ${c.error_message ?? "check failed"}`, { id });
    return c;
  } catch (e) {
    toast.error((e as Error).message, { id });
  }
}

export function MonitorActions({
  monitor,
  onChanged,
  onDeleted,
  showView = true,
}: {
  monitor: Monitor;
  onChanged: () => void;
  onDeleted?: () => void;
  showView?: boolean;
}) {
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const toggle = async () => {
    try {
      await api(`/monitors/${monitor.id}/${monitor.enabled ? "pause" : "resume"}`, { method: "POST" });
      toast.success(monitor.enabled ? `Paused ${monitor.name}` : `Resumed ${monitor.name}`);
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Actions for ${monitor.name}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {showView ? (
            <DropdownMenuItem onSelect={() => router.push(`/monitors/${monitor.id}`)}>
              <Eye /> View details
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onSelect={async () => { await runManualCheck(monitor); onChanged(); }}>
            <RefreshCw /> Check now
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => router.push(`/monitors/${monitor.id}/edit`)}>
            <Pencil /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={toggle}>
            {monitor.enabled ? <Pause /> : <Play />} {monitor.enabled ? "Pause" : "Resume"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => setConfirmDelete(true)}>
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${monitor.name}?`}
        description="This permanently deletes the monitor, its check history and its incidents."
        confirmLabel="Delete monitor"
        destructive
        onConfirm={async () => {
          try {
            await api(`/monitors/${monitor.id}`, { method: "DELETE" });
            toast.success(`Deleted ${monitor.name}`);
            (onDeleted ?? onChanged)();
          } catch (e) {
            toast.error((e as Error).message);
          }
        }}
      />
    </>
  );
}
