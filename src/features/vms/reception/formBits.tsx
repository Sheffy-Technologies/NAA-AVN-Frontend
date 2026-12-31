import { useState } from "react";
import { Icon } from "@iconify/react";
import { cn } from "@/shared/utils/cn";
import { useTheme } from "@/context/ThemeContext";
import { useFieldClass } from "@/features/safety/components/sqHelpers";
import { apiError } from "@/features/generators/generatorHelpers";
import { useDebouncedValue } from "../vmsHelpers";
import { useGetVmsHostsQuery, type VmsRef } from "./receptionApi";

export const FormField = ({
  label,
  required,
  hint,
  className,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) => (
  <label className={cn("block text-xs", className)}>
    <span className="mb-1 block font-semibold">
      {label} {required && <span className="text-red-500">*</span>}
    </span>
    {children}
    {hint && <span className="mt-1 block text-[11px] opacity-60">{hint}</span>}
  </label>
);

/** Find the officer being visited: the VMS searches its own hosts at the site. */
export const HostPicker = ({
  siteId,
  value,
  onChange,
}: {
  siteId: string;
  value: { id: string; name: string } | null;
  onChange: (host: { id: string; name: string } | null) => void;
}) => {
  const { isDark } = useTheme();
  const fieldClass = useFieldClass();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const debounced = useDebouncedValue(search.trim());
  const { data, isFetching, isError, error } = useGetVmsHostsQuery({ siteId, search: debounced }, { skip: !siteId || !open });

  if (value) {
    return (
      <div className={cn(fieldClass, "flex items-center justify-between gap-2")}>
        <span className="truncate">{value.name}</span>
        <button type="button" onClick={() => onChange(null)} className="shrink-0 font-semibold text-sky-600 dark:text-sky-400">
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        type="text"
        value={search}
        maxLength={60}
        disabled={!siteId}
        placeholder={siteId ? "Search by name…" : "Choose a site first"}
        aria-label="Host"
        onFocus={() => setOpen(true)}
        // Late enough for a click on a result to land.
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onChange={(e) => setSearch(e.target.value)}
        className={fieldClass}
      />
      {open && siteId && (
        <ul
          className={cn(
            "absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border shadow-lg",
            isDark ? "border-[#0A4D66]/60 bg-[#001825]" : "border-slate-200 bg-white",
          )}
        >
          {isError ? (
            <li className="px-3 py-2 text-red-500">{apiError(error, "Could not load hosts.")}</li>
          ) : isFetching && !data ? (
            <li className="px-3 py-2 opacity-60">Searching…</li>
          ) : !data?.length ? (
            <li className="px-3 py-2 opacity-60">No officers found.</li>
          ) : (
            data.map((host) => (
              <li key={host.id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange({ id: host.id, name: host.name ?? "Officer" });
                    setOpen(false);
                    setSearch("");
                  }}
                  className={cn("block w-full px-3 py-2 text-left", isDark ? "hover:bg-white/5" : "hover:bg-slate-50")}
                >
                  <span className="block font-semibold">{host.name}</span>
                  <span className="block text-[11px] opacity-60">{[host.appointment, host.unit].filter(Boolean).join(" · ")}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
};

export const ZonePicker = ({ zones, value, onChange }: { zones: VmsRef[]; value: string[]; onChange: (ids: string[]) => void }) =>
  zones.length ? (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
      {zones.map((zone) => (
        <label key={zone.id} className="inline-flex items-center gap-1.5 text-xs">
          <input
            type="checkbox"
            checked={value.includes(zone.id)}
            onChange={(e) => onChange(e.target.checked ? [...value, zone.id] : value.filter((id) => id !== zone.id))}
          />
          {zone.name}
        </label>
      ))}
    </div>
  ) : (
    <p className="text-[11px] opacity-60">This site has no zones open to visitors.</p>
  );

export const FormError = ({ children }: { children: React.ReactNode }) => (
  <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-400">
    <Icon icon="mdi:alert-circle-outline" className="mt-0.5 h-4 w-4 shrink-0" />
    <div>{children}</div>
  </div>
);
