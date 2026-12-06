import { Icon } from "@/shared/icons/Icon";
import { cn } from "@/shared/utils/cn";
import { formatSimDate, simHours } from "../simulatorFormat";
import type { SimulatorSession, SimulatorSummary } from "../simulatorApi";

/** Totals strip: simulator hours are their own total, never part of flight hours. */
export const SimulatorSummaryCards = ({ summary, isDark = true }: { summary?: SimulatorSummary; isDark?: boolean }) => {
  const card = cn("rounded-xl border px-3 py-2.5", isDark ? "bg-[#001825]/70 border-[#0A4D66]/40" : "bg-slate-50 border-slate-200");
  const label = cn("text-[10px] uppercase tracking-wider font-semibold", isDark ? "text-gray-400" : "text-slate-500");
  const value = cn("text-base font-bold", isDark ? "text-white" : "text-slate-900");
  const ffs = summary?.by_device_type.find((d) => d.value === "ffs");
  const ftd = summary?.by_device_type.find((d) => d.value === "ftd");

  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
      <div className={card}>
        <div className={label}>Simulator Hours</div>
        <div className={cn(value, isDark ? "text-violet-300" : "text-violet-700")}>{simHours(summary?.hours)}</div>
      </div>
      <div className={card}>
        <div className={label}>Sessions</div>
        <div className={value}>{summary?.sessions ?? 0}</div>
      </div>
      <div className={card}>
        <div className={label}>Full Flight Sim</div>
        <div className={value}>{simHours(ffs?.hours)}</div>
      </div>
      <div className={card}>
        <div className={label}>Flight Training Device</div>
        <div className={value}>{simHours(ftd?.hours)}</div>
      </div>
      <div className={card}>
        <div className={label}>Authenticated</div>
        <div className={value}>
          {summary?.authenticated ?? 0}
          <span className={cn("text-xs font-normal", isDark ? "text-gray-400" : "text-slate-500")}> / {summary?.sessions ?? 0}</span>
        </div>
      </div>
    </div>
  );
};

type Props = {
  rows: SimulatorSession[];
  loading?: boolean;
  /** Hide the aircrew column (a single person's log). */
  hidePersonnel?: boolean;
  onEdit?: (s: SimulatorSession) => void;
  onDelete?: (s: SimulatorSession) => void;
  onOpenPersonnel?: (personnelId: number) => void;
  /** Self-service can't delete authenticated entries. */
  canDelete?: (s: SimulatorSession) => boolean;
  isDark?: boolean;
};

export const SimulatorLogTable = ({ rows, loading, hidePersonnel, onEdit, onDelete, onOpenPersonnel, canDelete, isDark = true }: Props) => {
  const cols = hidePersonnel ? 12 : 13;
  const th = "px-3 py-3 text-left";
  const td = cn("px-3 py-2.5", isDark ? "text-white" : "text-slate-800");

  return (
    <div className="overflow-x-auto pb-2">
      <table className={cn("min-w-max w-full text-xs whitespace-nowrap", isDark ? "text-gray-200" : "text-slate-700")}>
        <thead>
          <tr className={cn("border-b text-[11px] uppercase tracking-wide", isDark ? "bg-[#001219] border-[#0A4D66]/40 text-gray-400" : "bg-slate-50 border-slate-200 text-slate-500")}>
            <th className={cn(th, "pl-4 sm:pl-6")}>Date</th>
            {!hidePersonnel && <th className={th}>Aircrew Name</th>}
            <th className={th}>Instructor</th>
            <th className={th}>Aircraft</th>
            <th className={th}>Device</th>
            <th className={th}>Training</th>
            <th className={th}>Exercise</th>
            <th className={th}>Conditions</th>
            <th className={th}>Role</th>
            <th className={cn(th, "text-right")}>Hours</th>
            <th className={th}>Authentication</th>
            <th className={th}>Remarks</th>
            <th className={cn(th, "pr-4 sm:pr-6 text-right")}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={cols} className="px-6 py-8 text-center text-gray-400">
                <span className="inline-flex items-center gap-2">
                  <span className="h-4 w-4 border-2 border-[#0A4D66]/60 border-t-transparent rounded-full animate-spin" />
                  Loading...
                </span>
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={cols} className="px-6 py-8 text-center text-gray-500">No simulator sessions logged.</td>
            </tr>
          ) : (
            rows.map((s, i) => (
              <tr
                key={s.id}
                className={cn(
                  "border-t transition-colors",
                  isDark ? "border-[#0A4D66]/40" : "border-slate-100",
                  isDark ? (i % 2 === 0 ? "bg-[#001219]" : "bg-[#001825]") : i % 2 === 0 ? "bg-white" : "bg-slate-50/60",
                )}
              >
                <td className={cn(td, "pl-4 sm:pl-6")}>{formatSimDate(s.session_date)}</td>
                {!hidePersonnel && (
                  <td className={td}>
                    {s.personnel && onOpenPersonnel ? (
                      <button type="button" onClick={() => onOpenPersonnel(s.personnel_id)} className="hover:underline text-left">
                        {s.personnel.name}
                        {s.personnel.service_number && <span className="block text-[10px] text-gray-400">{s.personnel.service_number}</span>}
                      </button>
                    ) : (
                      s.personnel?.name ?? "—"
                    )}
                  </td>
                )}
                <td className={td}>{s.instructor_display ?? "—"}</td>
                <td className={td}>
                  {s.labels.aircraft_type}
                  <span className="block text-[10px] text-gray-400">{s.labels.aircraft_category}</span>
                </td>
                <td className={td} title={s.labels.device_type}>{s.device_type.toUpperCase()}</td>
                <td className={td}>{s.labels.training_type}</td>
                <td className={td}>{s.labels.exercise_type}</td>
                <td className={td}>
                  <span className={cn("inline-flex items-center gap-1", s.light_condition === "night" ? "text-indigo-300" : "text-amber-300")}>
                    <Icon icon={s.light_condition === "night" ? "mdi:weather-night" : "mdi:weather-sunny"} className="w-3.5 h-3.5" />
                    {s.labels.simulated_conditions}
                  </span>
                </td>
                <td className={td}>{s.labels.crew_role}</td>
                <td className={cn(td, "text-right font-semibold")}>{Number(s.duration_hours).toFixed(1)}</td>
                <td className={td}>
                  {s.authenticated ? (
                    <span className="inline-flex items-center gap-1 text-emerald-400" title={s.authenticated_at ? `Signed ${new Date(s.authenticated_at).toLocaleString("en-GB")}` : undefined}>
                      <Icon icon="mdi:check-decagram" className="w-3.5 h-3.5" />
                      {s.authenticated_by}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-400">
                      <Icon icon="mdi:clock-outline" className="w-3.5 h-3.5" /> Pending
                    </span>
                  )}
                </td>
                <td className={cn(td, "max-w-[200px] truncate")} title={s.remarks ?? undefined}>{s.remarks || "—"}</td>
                <td className={cn(td, "pr-4 sm:pr-6 text-right")}>
                  <div className="inline-flex gap-1">
                    {onEdit && (
                      <button type="button" onClick={() => onEdit(s)} title={s.authenticated ? "Edit (or sign)" : "Edit or authenticate"} className="w-7 h-7 inline-flex items-center justify-center rounded-full hover:bg-[#0A4D66]/40 text-gray-300">
                        <Icon icon={s.authenticated ? "mdi:pencil-outline" : "mdi:draw-pen"} className="w-4 h-4" />
                      </button>
                    )}
                    {onDelete && (!canDelete || canDelete(s)) && (
                      <button type="button" onClick={() => onDelete(s)} title="Delete" className="w-7 h-7 inline-flex items-center justify-center rounded-full hover:bg-red-900/40 text-red-400">
                        <Icon icon="mdi:trash-can-outline" className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
};
