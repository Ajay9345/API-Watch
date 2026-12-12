"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MonitorForm } from "@/components/monitor-form";
import { PageHeader, Skeleton } from "@/components/ui/misc";
import { useApi } from "@/lib/use-api";
import type { Settings } from "@/lib/types";

export default function NewMonitorPage() {
  const router = useRouter();
  const settings = useApi<Settings>("/settings");
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Add monitor" description="APIWatch will start checking the endpoint within a few seconds." />
      {settings.data ? (
        <MonitorForm
          defaults={{
            interval: settings.data.default_interval_seconds,
            timeout: settings.data.default_timeout_seconds,
            retries: settings.data.default_retries,
          }}
          allowedIntervals={settings.data.allowed_intervals}
          onSaved={(m) => {
            toast.success(`Created ${m.name}`);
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
