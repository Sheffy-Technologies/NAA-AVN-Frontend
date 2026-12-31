import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "@iconify/react";
import { format, parseISO } from "date-fns";
import { cn } from "@/shared/utils/cn";
import { useTheme } from "@/context/ThemeContext";
import { AppTabs } from "@/shared/ui/tabs/AppTabs";
import { NumberedPagination } from "@/shared/ui/pagination/NumberedPagination";
import { downloadCsvFile } from "@/shared/utils/csv";
import { SecondaryButton, SqPanel, SqTable, StatTile } from "@/features/safety/components/sqUi";
import { useFieldClass, useSqPermissions } from "@/features/safety/components/sqHelpers";
import {
  useGetVmsSummaryQuery,
  useGetVmsVisitsQuery,
  vmsErrorMessage,
  type VmsOnSite,
  type VmsSummary,
  type VmsVisit,
} from "../api";
import { BarList, ColumnChart, VmsStatusBadge } from "../components/VmsCharts";
import { VisitDetailsModal } from "../components/VisitDetailsModal";
import { ReceptionTab } from "../reception/ReceptionTab";
import { formatVmsDateTime, formatVmsDay, formatVmsWindow, useDebouncedValue, vmsLabel } from "../vmsHelpers";

type OpenVisit = (id: string) => void;

const TABS = [
  { id: "reception" as const, label: "Reception", icon: "mdi:account-plus-outline", permission: "vms.reception" },
  { id: "overview" as const, label: "Overview", icon: "mdi:chart-box-outline", permission: "vms.view" },
  { id: "visits" as const, label: "Visits", icon: "mdi:calendar-account-outline", permission: "vms.view" },
];

const PAGE_SIZE = 25;

/**
 * Visitor Management, on the external Visitor Management System, at
 * /dashboard/visitors: Reception registers visitors (`vms.reception`); Overview
 * and Visits are read-only (`vms.view`).
 */
export const VisitorManagementPage = () => {
  const { isDark } = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();
  const { has } = useSqPermissions();
  const tabs = TABS.filter((t) => has(t.permission));
  const tab = (tabs.find((t) => t.id === searchParams.get("tab")) ?? tabs[0])?.id;
  const [visitId, setVisitId] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <div>
        <h1 className={cn("text-2xl font-bold", isDark ? "text-white" : "text-slate-900")}>Visitor Management</h1>
        <p className={cn("mt-1 text-sm", isDark ? "text-gray-400" : "text-slate-500")}>
          Visitors and visits in the Visitor Management System. Visits are approved, and visitors checked in and out, in
          that system itself.
        </p>
      </div>

      <AppTabs
        tabs={tabs}
        activeTab={tab}
        onChange={(id) => setSearchParams({ tab: id }, { replace: true })}
      />

      {tab === "reception" && <ReceptionTab />}
      {tab === "overview" && <OverviewTab onOpen={setVisitId} />}
      {tab === "visits" && <VisitsTab onOpen={setVisitId} />}

      <VisitDetailsModal visitId={visitId} onClose={() => setVisitId(null)} />
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Overview                                                            */
/* ------------------------------------------------------------------ */

const OverviewTab = ({ onOpen }: { onOpen: OpenVisit }) => {
  const { isDark } = useTheme();
  const fieldClass = useFieldClass();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [siteId, setSiteId] = useState("");
  const [refresh, setRefresh] = useState(0);
  const rangeInvalid = Boolean(from && to && from > to);

  const { data, isLoading, isFetching, isError, error, refetch } = useGetVmsSummaryQuery(
    {
      from: from || undefined,
      to: to || undefined,
      site_id: siteId || undefined,
      refresh: refresh || undefined,
    },
    { skip: rangeInvalid },
  );

  // A filter change after a refresh reads the cache the refresh just renewed.
  const withCache = (set: (value: string) => void) => (value: string) => {
    setRefresh(0);
    set(value);
  };
  const changeFrom = withCache(setFrom);
  const changeTo = withCache(setTo);
  const changeSite = withCache(setSiteId);
  const clear = () => {
    changeFrom("");
    changeTo("");
    changeSite("");
  };

  const muted = isDark ? "text-gray-400" : "text-slate-500";
  const filtered = Boolean(from || to || siteId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="w-40">
          <span className={cn("mb-1 block text-[11px] font-semibold uppercase", muted)}>Visits from</span>
          <input type="date" value={from} max={to || undefined} onChange={(e) => changeFrom(e.target.value)} className={fieldClass} />
        </label>
        <label className="w-40">
          <span className={cn("mb-1 block text-[11px] font-semibold uppercase", muted)}>To</span>
          <input type="date" value={to} min={from || undefined} onChange={(e) => changeTo(e.target.value)} className={fieldClass} />
        </label>
        <label className="w-56">
          <span className={cn("mb-1 block text-[11px] font-semibold uppercase", muted)}>Site</span>
          <SiteSelect value={siteId} sites={data?.sites ?? []} onChange={changeSite} />
        </label>
        {filtered && (
          <SecondaryButton icon="mdi:filter-remove-outline" onClick={clear}>
            Clear
          </SecondaryButton>
        )}
        {data && (
          <div className="ml-auto flex items-center gap-3">
            <span className={cn("text-[11px]", muted)}>Updated {formatVmsDateTime(data.fetched_at)}</span>
            <SecondaryButton icon={isFetching ? "mdi:loading" : "mdi:refresh"} disabled={isFetching} onClick={() => setRefresh(Date.now())}>
              Refresh
            </SecondaryButton>
          </div>
        )}
      </div>

      {rangeInvalid ? (
        <Notice tone="warning">The start date is after the end date.</Notice>
      ) : isError ? (
        <div className={cn("flex h-72 flex-col items-center justify-center gap-3 text-sm", muted)}>
          <Icon icon="mdi:cloud-alert-outline" className="h-8 w-8" />
          {vmsErrorMessage(error)}
          <SecondaryButton icon="mdi:refresh" onClick={() => refetch()}>
            Try again
          </SecondaryButton>
        </div>
      ) : isLoading || !data ? (
        <div className={cn("flex h-72 items-center justify-center text-sm", muted)}>
          <Icon icon="mdi:loading" className="mr-2 h-5 w-5 animate-spin" />
          Loading from the visitor management system…
        </div>
      ) : (
        <OverviewFigures data={data} siteId={siteId} onSite={changeSite} onOpen={onOpen} />
      )}
    </div>
  );
};

const OverviewFigures = ({
  data,
  siteId,
  onSite,
  onOpen,
}: {
  data: VmsSummary;
  siteId: string;
  onSite: (id: string) => void;
  onOpen: OpenVisit;
}) => {
  const { today } = data;
  const period = `${formatVmsDay(data.filters.from)} – ${formatVmsDay(data.filters.to)}`;
  const dayPoints = useMemo(
    () => data.by_day.map((d) => ({ key: d.date, label: format(parseISO(d.date), "d MMM"), value: d.count })),
    [data],
  );
  const bars = (rows: { name: string; count: number }[]) => rows.map((r) => ({ key: r.name, label: r.name, value: r.count }));

  return (
    <>
      {data.truncated && (
        <Notice tone="warning">
          The VMS holds {data.visits_in_vms.toLocaleString()} visits for this period; the figures by period cover{" "}
          {data.visits_read.toLocaleString()} of them. Choose a shorter period to include them all.
        </Notice>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatTile label="On site now" value={today.on_site} sub="Checked in, not out" icon="mdi:map-marker-account-outline" tone="emerald" />
        <StatTile label="Overdue" value={today.overdue} sub="Past the end of their visit" icon="mdi:clock-alert-outline" tone={today.overdue ? "red" : "sky"} />
        <StatTile label="Expected today" value={today.expected} icon="mdi:calendar-today" tone="amber" />
        <StatTile label="Arrived today" value={today.arrived} icon="mdi:login" />
        <StatTile label="Departed today" value={today.departed} icon="mdi:logout" />
        <StatTile
          label="Visits"
          value={data.visits.toLocaleString()}
          sub={`${data.unique_visitors.toLocaleString()} distinct visitors · ${period}`}
          icon="mdi:calendar-account-outline"
        />
      </div>

      <SqPanel title="On site now" subtitle="Visitors checked in and not yet checked out">
        <SqTable<VmsOnSite>
          rows={data.on_site_now}
          rowKey={(r) => r.id}
          onRowClick={(r) => onOpen(r.id)}
          empty="No visitors are on site."
          columns={[
            { key: "visitor", label: "Visitor", render: (r) => <PersonCell name={r.visitor} sub={r.organization} /> },
            { key: "host", label: "Host", render: (r) => r.host || "—" },
            { key: "category", label: "Category", render: (r) => r.category || "—" },
            { key: "site", label: "Site", render: (r) => r.site },
            { key: "in", label: "Checked in", render: (r) => formatVmsDateTime(r.checked_in_at) },
            { key: "until", label: "Until", render: (r) => formatVmsDateTime(r.window_end) },
            { key: "pass", label: "Pass", render: (r) => r.pass_number || "—" },
            { key: "overdue", label: "", render: (r) => (r.overdue ? <VmsStatusBadge status="OVERDUE" /> : null) },
          ]}
        />
      </SqPanel>

      <div className="grid gap-5 xl:grid-cols-3">
        <SqPanel title="Visits per day" subtitle={`By start of visit, ${period}`} className="xl:col-span-2">
          <ColumnChart points={dayPoints} formatTitle={(p) => `${p.label}: ${p.value} visit${p.value === 1 ? "" : "s"}`} />
        </SqPanel>
        <SqPanel title="On site by site" subtitle="Click a site to filter the page">
          <BarList
            activeKey={siteId || null}
            onSelect={(key) => onSite(siteId === key ? "" : key)}
            rows={data.by_site.map((s) => ({ key: s.id, label: s.name, value: s.on_site, sub: `${s.expected_today} expected today` }))}
            empty="No visitors are on site."
          />
        </SqPanel>
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        <SqPanel title="Visit status">
          <BarList rows={data.by_status.map((s) => ({ key: s.name, label: vmsLabel(s.name), value: s.count }))} />
        </SqPanel>
        <SqPanel title="Visitor category">
          <BarList rows={bars(data.by_category)} />
        </SqPanel>
        <SqPanel title="Most visited hosts">
          <BarList rows={bars(data.top_hosts)} />
        </SqPanel>
        <SqPanel title="Visitor organisations">
          <BarList rows={bars(data.top_organizations)} />
        </SqPanel>
      </div>

      <SqPanel
        title="Latest visits"
        subtitle="The last ten to start in this period"
        action={
          data.recent_visits.length ? (
            <SecondaryButton icon="mdi:file-delimited-outline" onClick={() => exportVisits(data.recent_visits)}>
              Export CSV
            </SecondaryButton>
          ) : undefined
        }
      >
        <VisitsTable rows={data.recent_visits} empty="No visits for this period." onOpen={onOpen} />
      </SqPanel>
    </>
  );
};

/* ------------------------------------------------------------------ */
/* Visits                                                              */
/* ------------------------------------------------------------------ */

const VisitsTab = ({ onOpen }: { onOpen: OpenVisit }) => {
  const fieldClass = useFieldClass();
  const { isDark } = useTheme();
  const muted = isDark ? "text-gray-400" : "text-slate-500";
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [siteId, setSiteId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim());
  const rangeInvalid = Boolean(from && to && from > to);

  // Sites and statuses for the dropdowns: the VMS has no list of statuses, so they're the ones in recent use.
  const { data: summary } = useGetVmsSummaryQuery({});
  const { data, isFetching, isError, error } = useGetVmsVisitsQuery(
    {
      page,
      limit: PAGE_SIZE,
      search: debouncedSearch || undefined,
      status: status || undefined,
      site_id: siteId || undefined,
      from: from || undefined,
      to: to || undefined,
    },
    { skip: rangeInvalid },
  );

  const rows = data?.data ?? [];
  const change = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };

  return (
    <SqPanel
      title="Visits"
      subtitle={data?.pagination ? `${data.pagination.total.toLocaleString()} matching visits · click one for its details` : undefined}
      action={
        rows.length ? (
          <SecondaryButton icon="mdi:file-delimited-outline" onClick={() => exportVisits(rows)}>
            Export page
          </SecondaryButton>
        ) : undefined
      }
    >
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="w-64">
          <span className={cn("mb-1 block text-[11px] font-semibold uppercase", muted)}>Search</span>
          <input
            type="search"
            value={search}
            maxLength={60}
            placeholder="Search…"
            onChange={(e) => change(setSearch)(e.target.value)}
            className={fieldClass}
          />
        </label>
        <label className="w-44">
          <span className={cn("mb-1 block text-[11px] font-semibold uppercase", muted)}>Status</span>
          <select value={status} onChange={(e) => change(setStatus)(e.target.value)} className={fieldClass}>
            <option value="">All statuses</option>
            {(summary?.by_status ?? []).map((s) => (
              <option key={s.name} value={s.name}>
                {vmsLabel(s.name)}
              </option>
            ))}
          </select>
        </label>
        <label className="w-52">
          <span className={cn("mb-1 block text-[11px] font-semibold uppercase", muted)}>Site</span>
          <SiteSelect value={siteId} sites={summary?.sites ?? []} onChange={change(setSiteId)} />
        </label>
        <label className="w-40">
          <span className={cn("mb-1 block text-[11px] font-semibold uppercase", muted)}>From</span>
          <input type="date" value={from} max={to || undefined} onChange={(e) => change(setFrom)(e.target.value)} className={fieldClass} />
        </label>
        <label className="w-40">
          <span className={cn("mb-1 block text-[11px] font-semibold uppercase", muted)}>To</span>
          <input type="date" value={to} min={from || undefined} onChange={(e) => change(setTo)(e.target.value)} className={fieldClass} />
        </label>
      </div>

      {rangeInvalid ? (
        <Notice tone="warning">The start date is after the end date.</Notice>
      ) : isError ? (
        <Notice tone="danger">{vmsErrorMessage(error)}</Notice>
      ) : (
        <VisitsTable rows={rows} loading={isFetching && !data} empty="No visits match these filters." onOpen={onOpen} />
      )}

      {data?.pagination && !rangeInvalid && (
        <div className="mt-4">
          <NumberedPagination currentPage={page} lastPage={data.pagination.total_pages} onPageChange={setPage} />
        </div>
      )}
    </SqPanel>
  );
};

/* ------------------------------------------------------------------ */
/* Bits                                                                */
/* ------------------------------------------------------------------ */

const VisitsTable = ({ rows, empty, loading, onOpen }: { rows: VmsVisit[]; empty: string; loading?: boolean; onOpen: OpenVisit }) => (
  <SqTable<VmsVisit>
    rows={rows}
    loading={loading}
    rowKey={(v) => v.id}
    onRowClick={(v) => onOpen(v.id)}
    empty={empty}
    columns={[
      { key: "reference", label: "Reference", render: (v) => v.reference || "—" },
      { key: "visitor", label: "Visitor", render: (v) => <PersonCell name={v.visitor} sub={v.organization} /> },
      { key: "host", label: "Host", render: (v) => v.host || "—" },
      { key: "category", label: "Category", render: (v) => v.category || "—" },
      { key: "site", label: "Site", render: (v) => v.site || "—" },
      { key: "window", label: "Visit time", render: (v) => formatVmsWindow(v.window_start, v.window_end) },
      { key: "mode", label: "Type", render: (v) => vmsLabel(v.mode) },
      { key: "status", label: "Status", render: (v) => <VmsStatusBadge status={v.status} /> },
    ]}
  />
);

const exportVisits = (rows: VmsVisit[]) =>
  downloadCsvFile(`vms-visits-${format(new Date(), "yyyy-MM-dd")}.csv`, [
    ["Reference", "Visitor", "Organisation", "Host", "Category", "Site", "Group", "Type", "From", "To", "Approval", "Clearance", "Status"],
    ...rows.map((v) => [
      v.reference ?? "",
      v.visitor ?? "",
      v.organization ?? "",
      v.host ?? "",
      v.category ?? "",
      v.site ?? "",
      v.group ?? "",
      v.mode ? vmsLabel(v.mode) : "",
      v.window_start ? formatVmsDateTime(v.window_start) : "",
      v.window_end ? formatVmsDateTime(v.window_end) : "",
      v.approval_state ? vmsLabel(v.approval_state) : "",
      v.clearance_state ? vmsLabel(v.clearance_state) : "",
      v.status ? vmsLabel(v.status) : "",
    ]),
  ]);

const SiteSelect = ({
  value,
  sites,
  onChange,
}: {
  value: string;
  sites: { id: string; name: string }[];
  onChange: (id: string) => void;
}) => {
  const fieldClass = useFieldClass();
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={fieldClass}>
      <option value="">All sites</option>
      {sites.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );
};

const PersonCell = ({ name, sub }: { name?: string | null; sub?: string | null }) => {
  const { isDark } = useTheme();
  if (!name) return <span className={isDark ? "text-gray-500" : "text-slate-400"}>—</span>;
  return (
    <div>
      <div className="font-semibold">{name}</div>
      {sub && <div className={cn("text-[11px]", isDark ? "text-gray-400" : "text-slate-500")}>{sub}</div>}
    </div>
  );
};

const Notice = ({ tone, children }: { tone: "warning" | "danger"; children: React.ReactNode }) => (
  <div
    className={cn(
      "flex items-start gap-2 rounded-lg border px-3 py-2 text-xs",
      tone === "warning"
        ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300"
        : "border-red-300 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-400",
    )}
  >
    <Icon icon={tone === "warning" ? "mdi:alert-outline" : "mdi:alert-circle-outline"} className="mt-0.5 h-4 w-4 shrink-0" />
    <div>{children}</div>
  </div>
);
