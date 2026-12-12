"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Activity, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/inputs";
import { EmptyState, PageHeader, Pagination, Skeleton } from "@/components/ui/misc";
import { MonitorTable } from "@/components/monitor-table";
import { qs } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { Monitor, Page } from "@/lib/types";

const PAGE_SIZE = 25;

export default function MonitorsPage() {
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("name");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const [field, order] = sort.split(":");
  const path = `/monitors${qs({ q, status, sort: field, order: order ?? "asc", page, page_size: PAGE_SIZE })}`;
  const { data, loading, reload } = useApi<Page<Monitor>>(path, { refreshInterval: 20_000 });
  const filtered = !!q || !!status;

  return (
    <div>
      <PageHeader
        title="Monitors"
        description="Every endpoint APIWatch checks on a schedule."
        actions={
          <Button asChild>
            <Link href="/monitors/new">
              <Plus /> Add monitor
            </Link>
          </Button>
        }
      />
      <Card>
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search monitors"
              placeholder="Search by name, URL or tag"
              className="pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select aria-label="Filter by status" className="sm:w-40" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All statuses</option>
            <option value="up">Up</option>
            <option value="down">Down</option>
            <option value="degraded">Degraded</option>
            <option value="pending">Pending</option>
            <option value="paused">Paused</option>
          </Select>
          <Select aria-label="Sort monitors" className="sm:w-48" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="name">Name (A–Z)</option>
            <option value="name:desc">Name (Z–A)</option>
            <option value="status">Status</option>
            <option value="last_checked_at:desc">Recently checked</option>
            <option value="response_time:desc">Slowest first</option>
            <option value="created_at:desc">Newest first</option>
          </Select>
        </div>
        {loading && !data ? (
          <div className="space-y-2 p-4">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : data && data.items.length > 0 ? (
          <>
            <MonitorTable monitors={data.items} onChanged={reload} />
            <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} />
          </>
        ) : filtered ? (
          <EmptyState icon={<Search />} title="No matching monitors" description="Try a different search or status filter." />
        ) : (
          <EmptyState
            icon={<Activity />}
            title="No monitors yet"
            description="Create a monitor to start checking an API endpoint."
            action={
              <Button asChild>
                <Link href="/monitors/new">
                  <Plus /> Add monitor
                </Link>
              </Button>
            }
          />
        )}
      </Card>
    </div>
  );
}
