"use client";

import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { qs } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { Incident, Page } from "@/lib/types";
import { INCIDENT_TYPE_LABEL, formatDateTime, formatDuration } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/inputs";
import { EmptyState, PageHeader, Pagination, Segmented, Skeleton, Table, TBody, TD, TH, THead, TR } from "@/components/ui/misc";
import { IncidentStatusBadge } from "@/components/status";

type StatusFilter = "active" | "open" | "acknowledged" | "resolved" | "all";

function IncidentsInner() {
  const params = useSearchParams();
  const router = useRouter();
  const status = (params.get("status") as StatusFilter) ?? "all";
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const { data, loading } = useApi<Page<Incident>>(
    `/incidents${qs({ status: status === "all" ? null : status, type, page, page_size: 25 })}`,
    { refreshInterval: 20_000 },
  );

  return (
    <div>
      <PageHeader title="Incidents" description="Confirmed outages and response changes. Incidents resolve automatically when checks recover." />
      <Card>
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:items-center sm:justify-between">
          <Segmented
            label="Status"
            value={status}
            onChange={(v) => {
              setPage(1);
              router.replace(`/incidents${v === "all" ? "" : `?status=${v}`}`);
            }}
            options={[
              { value: "all", label: "All" },
              { value: "active", label: "Active" },
              { value: "open", label: "Open" },
              { value: "acknowledged", label: "Acknowledged" },
              { value: "resolved", label: "Resolved" },
            ]}
          />
          <Select aria-label="Filter by type" className="sm:w-56" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">All types</option>
            {Object.entries(INCIDENT_TYPE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </Select>
        </div>
        {loading && !data ? (
          <div className="space-y-2 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
        ) : data?.items.length ? (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>Monitor</TH>
                  <TH>Type</TH>
                  <TH>Status</TH>
                  <TH className="hidden md:table-cell">Started</TH>
                  <TH className="text-right">Duration</TH>
                  <TH className="hidden text-right sm:table-cell">Failed checks</TH>
                </TR>
              </THead>
              <TBody>
                {data.items.map((i) => (
                  <TR key={i.id} className="hover:bg-accent/40">
                    <TD>
                      <Link href={`/incidents/${i.id}`} className="font-medium hover:underline">{i.monitor_name}</Link>
                      <p className="max-w-[18rem] truncate text-xs text-muted-foreground">{i.error_message}</p>
                    </TD>
                    <TD className="text-sm">{INCIDENT_TYPE_LABEL[i.type] ?? i.type}</TD>
                    <TD><IncidentStatusBadge status={i.status} /></TD>
                    <TD className="hidden whitespace-nowrap text-xs text-muted-foreground md:table-cell">{formatDateTime(i.started_at)}</TD>
                    <TD className="tabular text-right">{formatDuration(i.duration_seconds)}</TD>
                    <TD className="tabular hidden text-right sm:table-cell">{i.failure_count}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination page={page} pageSize={25} total={data.total} onPage={setPage} />
          </>
        ) : (
          <EmptyState icon={<AlertTriangle />} title="No incidents" description={status === "all" ? "No incidents have been recorded. Incidents open after a failure is confirmed by the configured retries." : "No incidents match this filter."} />
        )}
      </Card>
    </div>
  );
}

export default function IncidentsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <IncidentsInner />
    </Suspense>
  );
}
