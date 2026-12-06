import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "@/shared/icons/Icon";
import { useAppDispatch, useAppSelector } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import { useGetUnitsQuery } from "@/shared/api/units";
import { SearchableSelect } from "@/shared/ui/select/SearchableSelect";
import { NumberedPagination } from "@/shared/ui/pagination/NumberedPagination";
import { PersonnelModuleTabs } from "../components/PersonnelModuleTabs";
import { SimulatorSessionModal } from "../components/SimulatorSessionModal";
import { MySimulatorLogSection } from "../components/MySimulatorLogSection";
import { SimulatorLogTable, SimulatorSummaryCards } from "../components/SimulatorLogTable";
import { exportSimulatorCsv } from "../simulatorFormat";
import {
  useDeleteSimulatorSessionMutation,
  useGetSimulatorOptionsQuery,
  useGetSimulatorSessionsQuery,
  useLazyGetSimulatorSessionsQuery,
  type SimulatorFilters,
  type SimulatorSession,
} from "../simulatorApi";

const selectCls = "rounded border border-[#0A4D66]/40 bg-[#001825] px-2 py-1.5 text-xs text-gray-200 focus:outline-none";
const PER_PAGE = 25;

/**
 * Personnel → Simulator module: every crew member's simulator sessions the
 * user can see (unit-scoped through the personnel record). Users without
 * simulator-sessions.viewAny get their own log instead.
 */
export const SimulatorPage = () => {
  const permissions = useAppSelector((s) => s.auth.user?.permissions ?? []);
  const canViewAll = permissions.includes("simulator-sessions.viewAny");

  return (
    <div className="px-2 sm:px-0 space-y-4">
      <section className="bg-[#001219] border border-[#0A4D66]/40 rounded-xl overflow-hidden">
        <PersonnelModuleTabs />
        {canViewAll ? <SimulatorLogAll /> : null}
      </section>
      {!canViewAll && <MySimulatorLogSection />}
    </div>
  );
};

const SimulatorLogAll = () => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const permissions = useAppSelector((s) => s.auth.user?.permissions ?? []);
  const canCreate = permissions.includes("simulator-sessions.create");
  const canUpdate = permissions.includes("simulator-sessions.update");
  const canDelete = permissions.includes("simulator-sessions.delete");

  const { data: options } = useGetSimulatorOptionsQuery();
  const { data: units = [] } = useGetUnitsQuery();
  const [deleteSession] = useDeleteSimulatorSessionMutation();

  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<SimulatorFilters>({});
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<{ open: boolean; session: SimulatorSession | null }>({ open: false, session: null });

  // Debounce the search box.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const { data, isFetching } = useGetSimulatorSessionsQuery({ ...filters, q: q || undefined, page, per_page: PER_PAGE });
  // The CSV covers every matching entry, not just this page.
  const [fetchAll] = useLazyGetSimulatorSessionsQuery();

  // Any filter change goes back to page 1.
  const updateFilters = (fn: (f: SimulatorFilters) => SimulatorFilters) => {
    setFilters(fn);
    setPage(1);
  };
  const setFilter = (key: keyof SimulatorFilters, value: string) =>
    updateFilters((f) => ({ ...f, [key]: value || undefined, ...(key === "aircraft_category" ? { aircraft_type: undefined } : {}) }));

  const category = options?.aircraft.find((c) => c.value === filters.aircraft_category);
  const aircraftTypes = category ? category.types : options?.aircraft.flatMap((c) => c.types) ?? [];

  const exportCsv = async () => {
    try {
      const res = await fetchAll({ ...filters, q: q || undefined, per_page: 500 }).unwrap();
      exportSimulatorCsv(res.data, `simulator-log-${new Date().toISOString().slice(0, 10)}.csv`);
      if (res.total > res.data.length) {
        dispatch(showToast({ message: `Exported the latest ${res.data.length} of ${res.total} entries. Narrow the filters to export the rest.`, type: "warning" }));
      }
    } catch {
      dispatch(showToast({ message: "Export failed", type: "error" }));
    }
  };

  const remove = async (s: SimulatorSession) => {
    if (!window.confirm(`Delete the ${s.session_date?.slice(0, 10)} simulator entry for ${s.personnel?.name ?? "this crew member"}?`)) return;
    try {
      await deleteSession(s.id).unwrap();
      dispatch(showToast({ message: "Simulator entry deleted", type: "success" }));
    } catch {
      dispatch(showToast({ message: "Failed to delete the entry", type: "error" }));
    }
  };

  const hasFilters = Object.values(filters).some(Boolean) || !!q;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-[#0A4D66]/40">
        <div>
          <h2 className="text-sm font-semibold tracking-wide text-white uppercase">Simulator Log</h2>
          <p className="text-xs text-gray-400 mt-0.5">Simulator training hours, kept separate from flight hours.</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={!data?.total}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#0A4D66]/60 text-xs text-gray-200 hover:bg-white/5 disabled:opacity-50"
          >
            <Icon icon="mdi:file-delimited-outline" className="w-4 h-4" /> Export CSV
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={() => setModal({ open: true, session: null })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0369A1] text-xs text-white font-medium hover:bg-[#0369A1]/90"
            >
              <Icon icon="mdi:plus" className="w-4 h-4" /> Log Session
            </button>
          )}
        </div>
      </div>

      <div className="px-4 sm:px-6 py-3 border-b border-[#0A4D66]/40">
        <SimulatorSummaryCards summary={data?.summary} />
      </div>

      <div className="flex flex-wrap items-center gap-2 px-4 sm:px-6 py-3 border-b border-[#0A4D66]/40">
        <div className="relative flex-1 min-w-48 max-w-xs">
          <Icon icon="mdi:magnify" className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search aircrew, service no, instructor..."
            className="w-full rounded border border-[#0A4D66]/40 bg-[#001825] pl-9 pr-3 py-1.5 text-xs text-white placeholder:text-gray-500 focus:outline-none focus:ring-1 focus:ring-[#7FD5FF]/40"
          />
        </div>
        <SearchableSelect
          placeholder="All Units"
          searchPlaceholder="Search unit..."
          buttonClassName="py-1.5 px-2 text-xs"
          className="w-36"
          options={units.map((u) => ({ value: u.id, label: u.name }))}
          value={filters.units?.[0] ?? null}
          onChange={(v) => updateFilters((f) => ({ ...f, units: v === null ? undefined : [Number(v)] }))}
        />
        <select value={filters.aircraft_category ?? ""} onChange={(e) => setFilter("aircraft_category", e.target.value)} className={selectCls}>
          <option value="">Fixed & Rotary</option>
          {options?.aircraft.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <select value={filters.aircraft_type ?? ""} onChange={(e) => setFilter("aircraft_type", e.target.value)} className={selectCls}>
          <option value="">All Aircraft</option>
          {aircraftTypes.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <select value={filters.device_type ?? ""} onChange={(e) => setFilter("device_type", e.target.value)} className={selectCls}>
          <option value="">All Devices</option>
          {options?.device_types.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <select value={filters.training_type ?? ""} onChange={(e) => setFilter("training_type", e.target.value)} className={selectCls}>
          <option value="">All Training</option>
          {options?.training_types.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <select value={filters.authenticated ?? ""} onChange={(e) => setFilter("authenticated", e.target.value)} className={selectCls}>
          <option value="">Any Authentication</option>
          <option value="true">Authenticated</option>
          <option value="false">Pending</option>
        </select>
        <input type="date" value={filters.from ?? ""} onChange={(e) => setFilter("from", e.target.value)} className={selectCls} title="From" />
        <input type="date" value={filters.to ?? ""} onChange={(e) => setFilter("to", e.target.value)} className={selectCls} title="To" />
        {hasFilters && (
          <button type="button" onClick={() => { updateFilters(() => ({})); setSearch(""); }} className="text-xs text-[#7FD5FF] hover:underline">
            Clear
          </button>
        )}
      </div>

      <SimulatorLogTable
        rows={data?.data ?? []}
        loading={isFetching && !data}
        onEdit={canUpdate ? (s) => setModal({ open: true, session: s }) : undefined}
        onDelete={canDelete ? remove : undefined}
        onOpenPersonnel={(id) => navigate(`/dashboard/personnel/${id}`)}
      />

      {data && data.last_page > 1 && (
        <div className="px-4 sm:px-6 py-3 border-t border-[#0A4D66]/40">
          <NumberedPagination currentPage={data.current_page} lastPage={data.last_page} onPageChange={setPage} />
        </div>
      )}

      <SimulatorSessionModal open={modal.open} session={modal.session} onClose={() => setModal({ open: false, session: null })} />
    </>
  );
};
