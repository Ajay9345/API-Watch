"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Bell, Mail, MessageSquare, Pencil, Plus, Send, Trash2, Webhook } from "lucide-react";
import { api, qs } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { Channel, NotificationEvent, Page } from "@/lib/types";
import { EVENT_LABEL, formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { Badge, EmptyState, PageHeader, Pagination, Skeleton, Table, TBody, TD, TH, THead, TR } from "@/components/ui/misc";
import { ChannelForm, PROVIDERS } from "@/components/channel-form";

const ICON = { email: Mail, telegram: Send, discord: MessageSquare, slack: MessageSquare, webhook: Webhook };

export default function NotificationsPage() {
  const channels = useApi<Channel[]>("/notifications");
  const [historyPage, setHistoryPage] = useState(1);
  const history = useApi<Page<NotificationEvent>>(`/notifications/events${qs({ page: historyPage, page_size: 15 })}`, { refreshInterval: 20_000 });
  const [editing, setEditing] = useState<Channel | "new" | null>(null);
  const [deleting, setDeleting] = useState<Channel | null>(null);
  const [testing, setTesting] = useState<number | null>(null);

  const test = async (c: Channel) => {
    setTesting(c.id);
    try {
      const r = await api<{ success: boolean; error: string | null }>(`/notifications/${c.id}/test`, { method: "POST" });
      if (r.success) toast.success(`Test message sent via ${c.name}`);
      else toast.error(`Test failed: ${r.error}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setTesting(null);
      void history.reload();
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Alert channels use your own provider credentials. Secrets are encrypted at rest and never shown again after saving."
        actions={<Button onClick={() => setEditing("new")}><Plus /> Add channel</Button>}
      />

      <Card>
        {!channels.data ? (
          <div className="p-4"><Skeleton className="h-20" /></div>
        ) : channels.data.length === 0 ? (
          <EmptyState
            icon={<Bell />}
            title="No notification channels"
            description="Add email (SMTP), Telegram, Discord, Slack or a generic webhook to be alerted when a monitor goes down."
            action={<Button onClick={() => setEditing("new")}><Plus /> Add channel</Button>}
          />
        ) : (
          <ul className="divide-y">
            {channels.data.map((c) => {
              const Icon = ICON[c.type];
              return (
                <li key={c.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border bg-muted"><Icon className="h-4 w-4" /></div>
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 font-medium">
                        {c.name}
                        {!c.enabled ? <Badge variant="muted">Disabled</Badge> : null}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {PROVIDERS[c.type].label} · {c.apply_to_all_monitors ? "All monitors" : "Selected monitors"} · {c.events.map((e) => EVENT_LABEL[e]).join(", ")}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button variant="outline" size="sm" disabled={testing === c.id} onClick={() => test(c)}>
                      <Send /> {testing === c.id ? "Sending…" : "Send test"}
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)}><Pencil /></Button>
                    <Button variant="ghost" size="icon" aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c)}><Trash2 /></Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader><CardTitle>Delivery history</CardTitle></CardHeader>
        {history.data?.items.length ? (
          <>
            <Table>
              <THead>
                <TR><TH>Time</TH><TH>Event</TH><TH className="hidden md:table-cell">Channel</TH><TH>Status</TH><TH className="hidden lg:table-cell">Details</TH></TR>
              </THead>
              <TBody>
                {history.data.items.map((e) => (
                  <TR key={e.id}>
                    <TD className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(e.created_at)}</TD>
                    <TD className="text-sm">
                      <span className="block">{e.title}</span>
                      <span className="text-xs text-muted-foreground">{EVENT_LABEL[e.event_type]}</span>
                    </TD>
                    <TD className="hidden text-sm md:table-cell">{e.channel_name ?? "—"}</TD>
                    <TD>
                      <span className={`text-xs font-medium ${e.status === "sent" ? "text-up" : e.status === "failed" ? "text-down" : "text-muted-foreground"}`}>
                        {e.status}{e.attempts > 1 ? ` (${e.attempts} attempts)` : ""}
                      </span>
                    </TD>
                    <TD className="hidden max-w-[20rem] truncate text-xs text-muted-foreground lg:table-cell" title={e.last_error ?? ""}>{e.last_error ?? ""}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination page={historyPage} pageSize={15} total={history.data.total} onPage={setHistoryPage} />
          </>
        ) : (
          <p className="px-5 pb-5 text-sm text-muted-foreground">No notifications have been sent yet.</p>
        )}
      </Card>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing !== null ? (
          <DialogContent title={editing === "new" ? "Add notification channel" : `Edit ${editing.name}`} className="max-w-xl">
            <ChannelForm
              channel={editing === "new" ? undefined : editing}
              onCancel={() => setEditing(null)}
              onSaved={(c) => {
                toast.success(`Saved ${c.name}`);
                setEditing(null);
                void channels.reload();
              }}
            />
          </DialogContent>
        ) : null}
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.name}?`}
        description="Pending notifications for this channel will not be delivered."
        confirmLabel="Delete channel"
        destructive
        onConfirm={async () => {
          if (!deleting) return;
          await api(`/notifications/${deleting.id}`, { method: "DELETE" });
          toast.success("Channel deleted");
          void channels.reload();
        }}
      />
    </div>
  );
}
