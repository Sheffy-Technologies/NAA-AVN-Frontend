import { useMemo, useState } from "react";
import { cn } from "@/shared/utils/cn";
import { downloadCsvFile } from "@/shared/utils/csv";
import { downloadSummaryPdf } from "@/features/safety/sqExport";
import { SecondaryButton, SqPanel, SqTable, StatTile } from "@/features/safety/components/sqUi";
import { useFieldClass } from "@/features/safety/components/sqHelpers";
import { useGetGeneratorUsageReportQuery, type Generator, type GeneratorUsageReport, type GeneratorUsageReportRow } from "../api";
import { useAppDispatch } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import { apiError, exportErrorMessage, fmtDate, hoursMinutes, num } from "../generatorHelpers";

type DayRow = GeneratorUsageReport["days"][number];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Quick period choices; any other period is typed into From / To. */
const PRESETS: Array<{ id: string; label: string; range: () => [string, string] }> = [
  { id: "7d", label: "Last 7 days", range: () => { const t = new Date(); const f = new Date(); f.setDate(t.getDate() - 6); return [iso(f), iso(t)]; } },
  { id: "month", label: "This month", range: () => { const t = new Date(); return [iso(new Date(t.getFullYear(), t.getMonth(), 1)), iso(t)]; } },
  { id: "last-month", label: "Last month", range: () => { const t = new Date(); return [iso(new Date(t.getFullYear(), t.getMonth() - 1, 1)), iso(new Date(t.getFullYear(), t.getMonth(), 0))]; } },
  { id: "quarter", label: "Last 3 months", range: () => { const t = new Date(); const f = new Date(t); f.setMonth(t.getMonth() - 3); f.setDate(f.getDate() + 1); return [iso(f), iso(t)]; } },
  { id: "year", label: "This year", range: () => { const t = new Date(); return [iso(new Date(t.getFullYear(), 0, 1)), iso(t)]; } },
];

const litres = (v: number | null | undefined) => (v === null || v === undefined ? "–" : `${num(v)} L`);
const csvNum = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

/**
 * Combined usage of all generators (or the ones picked) over any period:
 * totals, one row per generator and one row per day. Figures come from
 * GET /generators/usage-report, which uses the same fuel rules as each
 * generator's own page.
 */
export const CombinedUsageReport = ({ generators }: { generators: Generator[] }) => {
  const fieldClass = useFieldClass();
  const dispatch = useAppDispatch();
  const [pdfBusy, setPdfBusy] = useState(false);
  const [[from, to], setRange] = useState<[string, string]>(() => PRESETS[1].range());
  const [preset, setPreset] = useState("month");
  const [picked, setPicked] = useState<number[]>([]);
  const [breakdown, setBreakdown] = useState<"generators" | "days">("generators");

  const validRange = Boolean(from && to && from <= to);
  const { data, isFetching, error } = useGetGeneratorUsageReportQuery(
    { from, to, generator_ids: picked.length ? picked : undefined },
    { skip: !validRange },
  );

  const pickedNames = useMemo(
    () => (picked.length ? generators.filter((g) => picked.includes(g.id)).map((g) => g.name).join(", ") : "All generators"),
    [picked, generators],
  );
  const periodText = `${fmtDate(from)} – ${fmtDate(to)}`;
  const t = data?.totals;

  const togglePicked = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const generatorCsvRows = (rows: GeneratorUsageReportRow[]) =>
    rows.map((r) => [
      r.name,
      r.unit ?? "",
      String(r.runs),
      String(r.days_run),
      String(r.hours_worked),
      String(r.hour_meter_start),
      String(r.hour_meter_end),
      csvNum(r.fuel_opening_litres),
      String(r.fuel_received_litres),
      String(r.fuel_consumed_litres),
      csvNum(r.fuel_closing_litres),
      csvNum(r.litres_per_hour),
      String(r.unmeasured_days),
    ]);

  const exportCsv = () => {
    if (!data || !t) return;
    downloadCsvFile(`generators-combined-usage-${from}-to-${to}.csv`, [
      ["Combined generator usage", periodText],
      ["Generators", pickedNames],
      [],
      ["Generator", "Unit", "Runs", "Days run", "Hours worked", "Hour meter start", "Hour meter end", "Opening fuel (L)", "Fuel received (L)", "Fuel consumed (L)", "Closing fuel (L)", "L/hr", "Days without fuel figures"],
      ...generatorCsvRows(data.generators),
      [
        "TOTAL",
        "",
        String(t.runs),
        "",
        String(t.hours_worked),
        "",
        "",
        csvNum(t.fuel_opening_litres),
        String(t.fuel_received_litres),
        String(t.fuel_consumed_litres),
        csvNum(t.fuel_closing_litres),
        csvNum(t.litres_per_hour),
        String(t.unmeasured_days),
      ],
      [],
      ["Date", "Generators run", "Runs", "Hours worked", "Fuel received (L)", "Fuel consumed (L)", "Generators without fuel figures"],
      ...data.days.map((d) => [d.date, String(d.generators_run), String(d.runs), String(d.hours_worked), String(d.fuel_received_litres), String(d.fuel_consumed_litres), String(d.unmeasured_generators)]),
    ]);
  };

  const exportPdf = async () => {
    if (!data || !t || pdfBusy) return;
    setPdfBusy(true);
    try {
      await buildPdf(data, t);
    } catch (err) {
      console.error("Combined usage PDF failed", err);
      dispatch(showToast({ type: "error", message: exportErrorMessage(err) }));
    } finally {
      setPdfBusy(false);
    }
  };

  const buildPdf = (data: GeneratorUsageReport, t: GeneratorUsageReport["totals"]) =>
    downloadSummaryPdf({
      formTitle: "GENERATOR USAGE REPORT",
      title: `Combined generator usage ${periodText}`,
      fileName: `generators-combined-usage-${from}-to-${to}`,
      fields: [
        ["Period", periodText],
        ["Generators", pickedNames],
        ["Generators run", `${t.generators_run} of ${t.generators}`],
        ["Runs", String(t.runs)],
        ["Hours worked", `${num(t.hours_worked, 2)} hrs`],
        ["Fuel received", litres(t.fuel_received_litres)],
        ["Fuel consumed", litres(t.fuel_consumed_litres)],
        ["Average L/hr", t.litres_per_hour != null ? num(t.litres_per_hour, 2) : "–"],
        ["Opening fuel", litres(t.fuel_opening_litres)],
        ["Closing fuel", litres(t.fuel_closing_litres)],
      ],
      tables: [
        {
          heading: "By generator",
          headers: ["Generator", "Runs", "Hours", "Received (L)", "Consumed (L)", "Closing (L)", "L/hr"],
          widths: [2, 1, 1, 1, 1, 1, 1],
          rows: data.generators.map((r) => [r.name, String(r.runs), num(r.hours_worked, 2), num(r.fuel_received_litres), num(r.fuel_consumed_litres), r.fuel_closing_litres != null ? num(r.fuel_closing_litres) : "–", r.litres_per_hour != null ? num(r.litres_per_hour, 2) : "–"]),
          empty: "No generators.",
        },
        {
          heading: "By day",
          headers: ["Date", "Generators run", "Runs", "Hours", "Received (L)", "Consumed (L)"],
          rows: data.days.map((d) => [fmtDate(d.date), String(d.generators_run), String(d.runs), num(d.hours_worked, 2), num(d.fuel_received_litres), num(d.fuel_consumed_litres)]),
          empty: "No runs in this period.",
        },
      ],
    });

  return (
    <SqPanel
      title="Combined usage"
      subtitle="Hours and fuel for all generators together over any period. Pick generators below to narrow it down."
      action={
        <div className="flex flex-wrap gap-2">
          <SecondaryButton icon="mdi:file-delimited-outline" onClick={exportCsv} disabled={!data}>
            CSV
          </SecondaryButton>
          <SecondaryButton icon={pdfBusy ? "mdi:loading" : "mdi:file-pdf-box"} onClick={exportPdf} disabled={!data || pdfBusy}>
            {pdfBusy ? "Preparing…" : "PDF"}
          </SecondaryButton>
        </div>
      }
    >
      <div className="flex flex-wrap items-end gap-3 mb-3">
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setPreset(p.id);
                setRange(p.range());
              }}
              className={cn(
                "px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors",
                preset === p.id ? "bg-[#0A4D66] text-white border-[#0A4D66]" : "border-slate-300 dark:border-[#0A4D66] hover:bg-slate-100 dark:hover:bg-white/5",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <label className="text-[11px] font-semibold">
          From
          <input type="date" value={from} max={to || undefined} onChange={(e) => { setPreset(""); setRange([e.target.value, to]); }} className={cn(fieldClass, "mt-1 w-auto")} />
        </label>
        <label className="text-[11px] font-semibold">
          To
          <input type="date" value={to} min={from || undefined} onChange={(e) => { setPreset(""); setRange([from, e.target.value]); }} className={cn(fieldClass, "mt-1 w-auto")} />
        </label>
      </div>

      {generators.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 mb-4">
          <span className="text-[11px] font-semibold opacity-70 mr-1">Generators:</span>
          <button
            type="button"
            onClick={() => setPicked([])}
            className={cn("px-2.5 py-1 rounded-full text-[11px] font-semibold border", !picked.length ? "bg-[#0A4D66] text-white border-[#0A4D66]" : "border-slate-300 dark:border-[#0A4D66]")}
          >
            All
          </button>
          {generators.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => togglePicked(g.id)}
              className={cn("px-2.5 py-1 rounded-full text-[11px] font-semibold border", picked.includes(g.id) ? "bg-[#0A4D66] text-white border-[#0A4D66]" : "border-slate-300 dark:border-[#0A4D66]")}
            >
              {g.name}
            </button>
          ))}
        </div>
      )}

      {!validRange ? (
        <p className="text-xs text-red-500 py-4">Choose a From date on or before the To date.</p>
      ) : error ? (
        <p className="text-xs text-red-500 py-4">{apiError(error, "Couldn't load the usage report.")}</p>
      ) : (
        <div className={cn("space-y-4", isFetching && "opacity-60")}>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <StatTile label="Hours worked" value={t ? num(t.hours_worked, 2) : "–"} sub={t ? `${hoursMinutes(t.hours_worked)} · ${t.runs} runs` : undefined} icon="mdi:timer-outline" />
            <StatTile label="Generators run" value={t ? `${t.generators_run} / ${t.generators}` : "–"} sub="In this period" icon="mdi:engine-outline" tone="emerald" />
            <StatTile label="Fuel consumed" value={t ? litres(t.fuel_consumed_litres) : "–"} sub={t?.litres_per_hour != null ? `${num(t.litres_per_hour, 2)} L/hr average` : "No measured days"} icon="mdi:gas-station-outline" tone="amber" />
            <StatTile label="Fuel received" value={t ? litres(t.fuel_received_litres) : "–"} sub="Added to tanks" icon="mdi:fuel" />
            <StatTile label="Fuel balance" value={t ? litres(t.fuel_closing_litres) : "–"} sub={t ? `Opened at ${litres(t.fuel_opening_litres)}` : undefined} icon="mdi:storage-tank-outline" />
          </div>

          {t && t.unmeasured_days > 0 && (
            <p className="text-[11px] text-amber-600 dark:text-amber-300">
              {t.unmeasured_days} generator-day{t.unmeasured_days === 1 ? "" : "s"} had runs but no opening or closing fuel figure, so {t.unmeasured_days === 1 ? "its" : "their"} fuel isn't in the consumed total. Their hours are counted.
            </p>
          )}

          <div className="flex gap-1.5">
            {(["generators", "days"] as const).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBreakdown(b)}
                className={cn("px-3 py-1 rounded-lg text-xs font-semibold", breakdown === b ? "bg-[#0A4D66] text-white" : "hover:bg-slate-100 dark:hover:bg-white/5")}
              >
                {b === "generators" ? "By generator" : "By day"}
              </button>
            ))}
          </div>

          {breakdown === "generators" ? (
            <SqTable<GeneratorUsageReportRow>
              rows={data?.generators ?? []}
              loading={!data && isFetching}
              rowKey={(r) => r.generator_id}
              empty="No generators."
              columns={[
                { key: "name", label: "Generator", render: (r) => <div><div className="font-semibold">{r.name}</div><div className="text-[11px] opacity-70">{r.unit ?? "–"}</div></div> },
                { key: "runs", label: "Runs", render: (r) => `${r.runs}${r.days_run ? ` · ${r.days_run} day${r.days_run === 1 ? "" : "s"}` : ""}` },
                { key: "hours", label: "Hours", render: (r) => num(r.hours_worked, 2) },
                { key: "meter", label: "Hour meter", render: (r) => `${num(r.hour_meter_start)} → ${num(r.hour_meter_end)}` },
                { key: "received", label: "Received", render: (r) => litres(r.fuel_received_litres) },
                { key: "consumed", label: "Consumed", render: (r) => <span>{litres(r.fuel_consumed_litres)}{r.unmeasured_days > 0 && <span className="text-amber-600 dark:text-amber-300" title={`${r.unmeasured_days} day(s) without fuel figures`}> *</span>}</span> },
                { key: "balance", label: "Balance", render: (r) => `${litres(r.fuel_opening_litres)} → ${litres(r.fuel_closing_litres)}` },
                { key: "lph", label: "L/hr", align: "right", render: (r) => (r.litres_per_hour != null ? num(r.litres_per_hour, 2) : "–") },
              ]}
            />
          ) : (
            <SqTable<DayRow>
              rows={[...(data?.days ?? [])].reverse()}
              loading={!data && isFetching}
              rowKey={(d) => d.date}
              empty="No runs in this period."
              columns={[
                { key: "date", label: "Date", render: (d) => fmtDate(d.date) },
                { key: "gens", label: "Generators run", render: (d) => d.generators_run },
                { key: "runs", label: "Runs", render: (d) => d.runs },
                { key: "hours", label: "Hours", render: (d) => num(d.hours_worked, 2) },
                { key: "received", label: "Received", render: (d) => litres(d.fuel_received_litres) },
                { key: "consumed", label: "Consumed", align: "right", render: (d) => <span>{litres(d.fuel_consumed_litres)}{d.unmeasured_generators > 0 && <span className="text-amber-600 dark:text-amber-300" title={`${d.unmeasured_generators} generator(s) without fuel figures`}> *</span>}</span> },
              ]}
            />
          )}
        </div>
      )}
    </SqPanel>
  );
};
