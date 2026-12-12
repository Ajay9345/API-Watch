"use client";

import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { MonitorForm } from "@/components/monitor-form";
import { PageHeader, Skeleton } from "@/components/ui/misc";
import { useApi } from "@/lib/use-api";
import type { Monitor, Settings } from "@/lib/types";

export default function EditMonitorPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const monitor = useApi<Monitor>(`/monitors/${id}`);
  const settings = useApi<Settings>("/settings");
  if (monitor.error) return <p className="text-sm text-destructive">{monitor.error.message}</p>;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={monitor.data ? `Edit ${monitor.data.name}` : "Edit monitor"} />
      {monitor.data && settings.data ? (
        <MonitorForm
          monitor={monitor.data}
          allowedIntervals={settings.data.allowed_intervals}
          onSaved={(m) => {
            toast.success("Changes saved");
            router.push(`/monitors/${m.id}`);
          }}
          onCancel={() => router.back()}
        />
      ) : (
        <Skeleton className="h-96" />
      )}
    </div>
  );
}
