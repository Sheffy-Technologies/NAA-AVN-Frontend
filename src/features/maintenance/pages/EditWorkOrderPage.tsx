import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Icon } from "@iconify/react";
import { cn } from "@/shared/utils/cn";
import { useAppDispatch, useAppSelector } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import { BackButton } from "@/shared/ui/button";
import { MultiSelect, type MultiSelectOption } from "@/shared/ui/multi-select/MultiSelect";
import { SearchableSelect } from "@/shared/ui/select/SearchableSelect";
import { useGetPersonnelQuery } from "@/features/personnel/api";
import { useGetAssetByIdQuery } from "@/features/assets/api";
import {
  useGetWorkOrderByIdQuery,
  useUpdateWorkOrderMutation,
  type UpdateWorkOrderRequest,
  type WorkOrderComponentRow,
  type WorkOrderResponse,
  type WorkOrderTask,
  type WorkOrderTaskEdit,
} from "../api";
import { formatPersonnelName, getTaskAssignedPersonnel } from "../workOrderDocument";

const PERSONNEL_FILTERS = { branches: [], units: [], ranks: [], corps: [], specialties: [], status: [] };
/** The NAAVN-005 form and the API both allow up to 10 component rows. */
const MAX_COMPONENTS = 10;

const inputCls =
  "w-full rounded-lg border border-[#0A4D66]/60 bg-[#001825] px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-[#7FD5FF] disabled:opacity-50";
const labelCls = "block text-[11px] uppercase tracking-wide text-gray-400 mb-1";
const sectionCls = "bg-[#001219] border border-[#0A4D66]/40 rounded-xl p-5 sm:p-6";

type Header = {
  title: string;
  reported_by: string;
  location: string;
  work_date: string;
  airframe_total_time: string;
  engine_total_time: string;
  task_defect: string;
  action_taken: string;
};

type TaskDraft = {
  description: string;
  /** "component:12" | "engine:3" | "avionics:7" | "" */
  part: string;
  personnelIds: string[];
};

const blankRow = (): WorkOrderComponentRow => ({
  description: "",
  part_number_off: "",
  serial_number_off: "",
  part_number_on: "",
  serial_number_on: "",
});

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

const toHeader = (wo: WorkOrderResponse): Header => ({
  title: wo.title ?? "",
  reported_by: typeof wo.reported_by === "object" && wo.reported_by ? String(wo.reported_by.id) : str(wo.reported_by),
  location: str(wo.location),
  work_date: str(wo.work_date).slice(0, 10),
  airframe_total_time: str(wo.airframe_total_time),
  engine_total_time: str(wo.engine_total_time),
  task_defect: str(wo.task_defect),
  action_taken: str(wo.action_taken),
});

const taskPart = (t: WorkOrderTask) =>
  t.component_id ? `component:${t.component_id}` : t.engine_id ? `engine:${t.engine_id}` : t.avionics_id ? `avionics:${t.avionics_id}` : "";

const toTaskDraft = (t: WorkOrderTask): TaskDraft => ({
  description: t.description ?? "",
  part: taskPart(t),
  personnelIds: getTaskAssignedPersonnel(t).map((p) => String(p.id)),
});

const taskTitle = (t: WorkOrderTask) =>
  t.program?.name || (t.defect ? t.defect.title || `Defect #${t.defect.id}` : null) || `Task #${t.id}`;

const sameIds = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

/**
 * Edit Work Order: the details and description, the component OFF/ON rows,
 * and each task's description, part and assigned personnel. Everything goes
 * to PUT /work-orders/{id} in one request, so nothing is half-saved.
 */
export const EditWorkOrderPage = () => {
  const { id } = useParams<{ id: string }>();
  const workOrderId = Number(id);
  const { data: workOrder, isLoading, isError } = useGetWorkOrderByIdQuery(workOrderId, { skip: !workOrderId });

  return (
    <div className="min-h-screen bg-[#001219] p-4 sm:p-6">
      <div className="max-w-5xl mx-auto">
        <BackButton fallbackUrl={`/dashboard/maintenance/work-orders/${workOrderId}`} label="Back to Work Order" className="mb-6" />
        {isLoading ? (
          <div className={cn(sectionCls, "text-gray-400")}>Loading work order…</div>
        ) : isError || !workOrder ? (
          <div className={cn(sectionCls, "text-red-300 border-red-500/40")}>Failed to load the work order.</div>
        ) : (
          // Keyed on updated_at so the form restarts from the saved record.
          <EditWorkOrderForm key={`${workOrder.id}-${workOrder.updated_at}`} workOrder={workOrder} />
        )}
      </div>
    </div>
  );
};

const EditWorkOrderForm = ({ workOrder }: { workOrder: WorkOrderResponse }) => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const canEdit = useAppSelector((s) => (s.auth.user?.permissions ?? []).includes("work-orders.update"));
  const closed = workOrder.status === "completed";
  // A closed work order keeps its certified record: only the title and reporter can change.
  const locked = closed || !canEdit;

  const { data: personnelData = [] } = useGetPersonnelQuery(PERSONNEL_FILTERS);
  const { data: asset } = useGetAssetByIdQuery(workOrder.asset_id ?? 0, { skip: !workOrder.asset_id });
  const [updateWorkOrder, { isLoading: saving }] = useUpdateWorkOrderMutation();

  const tasks = useMemo(() => workOrder.tasks ?? [], [workOrder.tasks]);
  const initialHeader = useMemo(() => toHeader(workOrder), [workOrder]);
  const initialRows = useMemo(
    () => (workOrder.components ?? []).map((r) => ({ ...blankRow(), ...r })),
    [workOrder.components],
  );
  const initialTasks = useMemo(() => Object.fromEntries(tasks.map((t) => [t.id, toTaskDraft(t)])), [tasks]);

  const [header, setHeader] = useState<Header>(initialHeader);
  const [rows, setRows] = useState<WorkOrderComponentRow[]>(initialRows);
  const [taskDrafts, setTaskDrafts] = useState<Record<number, TaskDraft>>(initialTasks);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const personnelOptions: MultiSelectOption[] = useMemo(() => {
    const options = personnelData.map((p) => {
      const name = [p.firstname, p.othernames, p.lastname].filter(Boolean).join(" ").trim();
      const label = p.rank?.name ? `${p.rank.name} ${name}` : name || `Personnel #${p.id}`;
      return { value: String(p.id), label: p.service_number ? `${label} (${p.service_number})` : label };
    });
    // Assignees already on a task stay selectable even if the list doesn't include them.
    const known = new Set(options.map((o) => o.value));
    tasks.flatMap(getTaskAssignedPersonnel).forEach((p) => {
      if (!known.has(String(p.id))) {
        known.add(String(p.id));
        options.push({ value: String(p.id), label: formatPersonnelName(p) });
      }
    });
    return options;
  }, [personnelData, tasks]);

  // Parts installed on the aircraft, for "applies to". Removed parts are only
  // listed when a task already points at them.
  const partOptions = useMemo(() => {
    const current = new Set(tasks.map(taskPart));
    const keep = (key: string, removed?: string | null) => !removed || current.has(key);
    const groups: { label: string; options: { value: string; label: string }[] }[] = [
      {
        label: "Components",
        options: (asset?.components ?? [])
          .filter((c) => c.id && keep(`component:${c.id}`, c.removed_at))
          .map((c) => ({ value: `component:${c.id}`, label: `P/N ${c.part_number || "–"} · S/N ${c.serial_number || "–"}${c.removed_at ? " (removed)" : ""}` })),
      },
      {
        label: "Engines",
        options: (asset?.engines ?? [])
          .filter((e) => e.id)
          .map((e) => ({ value: `engine:${e.id}`, label: `${e.model || "Engine"} · S/N ${e.serial_number || "–"}` })),
      },
      {
        label: "Avionics",
        options: (asset?.avionics ?? [])
          .filter((a) => a.id)
          .map((a) => ({ value: `avionics:${a.id}`, label: `${a.model || "Avionics"} · S/N ${a.serial_number || "–"}` })),
      },
    ];
    // A task pointing at a part not in the asset payload still shows its value.
    tasks.forEach((t) => {
      const key = taskPart(t);
      if (key && !groups.some((g) => g.options.some((o) => o.value === key))) {
        const label = t.component
          ? `P/N ${t.component.part_number || "–"} · S/N ${t.component.serial_number || "–"}`
          : t.engine
            ? `${t.engine.model || "Engine"} · S/N ${t.engine.serial_number || "–"}`
            : t.avionics
              ? `${t.avionics.model || "Avionics"} · S/N ${t.avionics.serial_number || "–"}`
              : key;
        groups[key.startsWith("component") ? 0 : key.startsWith("engine") ? 1 : 2].options.push({ value: key, label });
      }
    });
    return groups.filter((g) => g.options.length);
  }, [asset, tasks]);

  const setH = (key: keyof Header, value: string) => setHeader((h) => ({ ...h, [key]: value }));
  const setRow = (i: number, key: keyof WorkOrderComponentRow, value: string) =>
    setRows((r) => r.map((row, idx) => (idx === i ? { ...row, [key]: value } : row)));
  const setTask = (taskId: number, patch: Partial<TaskDraft>) =>
    setTaskDrafts((d) => ({ ...d, [taskId]: { ...d[taskId], ...patch } }));

  const headerDirty = (Object.keys(header) as (keyof Header)[]).some((k) => header[k] !== initialHeader[k]);
  const rowsDirty = JSON.stringify(rows) !== JSON.stringify(initialRows);
  const changedTasks = tasks.filter((t) => {
    const a = taskDrafts[t.id];
    const b = initialTasks[t.id];
    return a && b && (a.description !== b.description || a.part !== b.part || !sameIds(a.personnelIds, b.personnelIds));
  });
  const dirty = headerDirty || rowsDirty || changedTasks.length > 0;

  const buildPayload = (): UpdateWorkOrderRequest | null => {
    const local: Record<string, string> = {};
    if (!header.title.trim()) local.title = "Enter a title.";
    const numOrNull = (key: "airframe_total_time" | "engine_total_time") => {
      const v = header[key].trim();
      if (v === "") return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) local[key] = "Enter a number of hours (0 or more).";
      return n;
    };
    const airframe = numOrNull("airframe_total_time");
    const engine = numOrNull("engine_total_time");
    if (Object.keys(local).length) {
      setErrors(local);
      return null;
    }

    const payload: UpdateWorkOrderRequest = {
      id: workOrder.id,
      title: header.title.trim(),
      reported_by: header.reported_by ? Number(header.reported_by) : null,
    };
    if (locked) return payload;

    const orNull = (v: string) => (v.trim() === "" ? null : v.trim());
    Object.assign(payload, {
      location: orNull(header.location),
      work_date: orNull(header.work_date),
      airframe_total_time: airframe,
      engine_total_time: engine,
      task_defect: orNull(header.task_defect),
      action_taken: orNull(header.action_taken),
    });

    if (rowsDirty) {
      // Fully empty rows are dropped rather than saved blank.
      payload.components = rows
        .map(({ description, part_number_off, serial_number_off, part_number_on, serial_number_on }) => ({
          description: orNull(description ?? ""),
          part_number_off: orNull(part_number_off ?? ""),
          serial_number_off: orNull(serial_number_off ?? ""),
          part_number_on: orNull(part_number_on ?? ""),
          serial_number_on: orNull(serial_number_on ?? ""),
        }))
        .filter((r) => Object.values(r).some((v) => v !== null));
    }

    if (changedTasks.length) {
      payload.tasks = changedTasks.map((t) => {
        const draft = taskDrafts[t.id];
        const before = initialTasks[t.id];
        const edit: WorkOrderTaskEdit = { id: t.id };
        if (draft.description !== before.description) edit.description = orNull(draft.description);
        if (draft.part !== before.part) {
          const [kind, partId] = draft.part.split(":");
          edit.component_id = kind === "component" ? Number(partId) : null;
          edit.engine_id = kind === "engine" ? Number(partId) : null;
          edit.avionics_id = kind === "avionics" ? Number(partId) : null;
        }
        if (!sameIds(draft.personnelIds, before.personnelIds)) edit.personnel_ids = draft.personnelIds.map(Number);
        return edit;
      });
    }
    return payload;
  };

  const save = async () => {
    setErrors({});
    const payload = buildPayload();
    if (!payload) return;
    try {
      await updateWorkOrder(payload).unwrap();
      dispatch(showToast({ type: "success", message: "Work order updated." }));
      navigate(`/dashboard/maintenance/work-orders/${workOrder.id}`);
    } catch (err) {
      const data = (err as { data?: { message?: string; errors?: Record<string, string[]> } })?.data;
      if (data?.errors) setErrors(Object.fromEntries(Object.entries(data.errors).map(([k, v]) => [k, v[0]])));
      dispatch(showToast({ type: "error", message: data?.message || "Couldn't save the work order." }));
    }
  };

  const err = (key: string) => (errors[key] ? <p className="mt-1 text-[11px] text-red-400">{errors[key]}</p> : null);
  const taskErr = (index: number) => {
    const found = Object.entries(errors).find(([k]) => k.startsWith(`tasks.${index}.`));
    return found ? <p className="mt-1 text-[11px] text-red-400">{found[1]}</p> : null;
  };

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className={cn(sectionCls, "flex flex-wrap items-center justify-between gap-3")}>
        <div>
          <h1 className="text-xl font-bold text-white">Edit Work Order</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            {workOrder.work_order_number || `Work Order #${workOrder.id}`}
            {workOrder.asset ? ` · ${workOrder.asset.name ?? ""}${workOrder.asset.tail_number ? ` (${workOrder.asset.tail_number})` : ""}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => navigate(`/dashboard/maintenance/work-orders/${workOrder.id}`)}
            className="px-4 py-2 rounded-lg text-xs font-semibold border border-[#0A4D66]/60 text-gray-200 hover:border-[#7FD5FF]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!dirty || saving || !canEdit}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#0369A1] text-white hover:bg-[#0369A1]/90 disabled:opacity-50"
          >
            <Icon icon={saving ? "mdi:loading" : "mdi:content-save-outline"} className={cn("w-4 h-4", saving && "animate-spin")} />
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>

      {!canEdit && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-900/20 p-4 text-sm text-amber-200">
          You don't have permission to edit work orders.
        </div>
      )}
      {canEdit && closed && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-900/20 p-4 text-sm text-amber-200 flex gap-2">
          <Icon icon="mdi:lock-outline" className="w-5 h-5 shrink-0" />
          This work order is completed. Its description, components and tasks are part of the certified record and can't be changed; only the title and reporter can.
        </div>
      )}

      {/* Details */}
      <section className={sectionCls}>
        <h2 className="text-sm font-bold text-[#7FD5FF] uppercase mb-4">Details</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className={labelCls}>Title</label>
            <input className={inputCls} value={header.title} disabled={!canEdit} onChange={(e) => setH("title", e.target.value)} maxLength={255} />
            {err("title")}
          </div>
          <div>
            <label className={labelCls}>Reported by</label>
            <SearchableSelect
              placeholder="Select personnel…"
              searchPlaceholder="Search name or service no…"
              options={personnelOptions.map((o) => ({ value: o.value, label: o.label }))}
              value={header.reported_by || null}
              onChange={(v) => setH("reported_by", v === null ? "" : String(v))}
              disabled={!canEdit}
              clearable
            />
            {err("reported_by")}
          </div>
          <div>
            <label className={labelCls}>Location</label>
            <input className={inputCls} value={header.location} disabled={locked} onChange={(e) => setH("location", e.target.value)} />
            {err("location")}
          </div>
          <div>
            <label className={labelCls}>Date</label>
            <input type="date" className={inputCls} value={header.work_date} disabled={locked} onChange={(e) => setH("work_date", e.target.value)} />
            {err("work_date")}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>A/F total time (hrs)</label>
              <input type="number" min={0} step="0.1" className={inputCls} value={header.airframe_total_time} disabled={locked} onChange={(e) => setH("airframe_total_time", e.target.value)} />
              {err("airframe_total_time")}
            </div>
            <div>
              <label className={labelCls}>ENG total time (hrs)</label>
              <input type="number" min={0} step="0.1" className={inputCls} value={header.engine_total_time} disabled={locked} onChange={(e) => setH("engine_total_time", e.target.value)} />
              {err("engine_total_time")}
            </div>
          </div>
        </div>
      </section>

      {/* Description */}
      <section className={sectionCls}>
        <h2 className="text-sm font-bold text-[#7FD5FF] uppercase mb-4">Description</h2>
        <div className="grid grid-cols-1 gap-4">
          <div>
            <label className={labelCls}>Task / defect</label>
            <textarea rows={4} className={inputCls} value={header.task_defect} disabled={locked} onChange={(e) => setH("task_defect", e.target.value)} placeholder="What needs doing, or the defect found" />
            {err("task_defect")}
          </div>
          <div>
            <label className={labelCls}>Action taken</label>
            <textarea rows={4} className={inputCls} value={header.action_taken} disabled={locked} onChange={(e) => setH("action_taken", e.target.value)} placeholder="Work carried out" />
            {err("action_taken")}
          </div>
        </div>
      </section>

      {/* Components OFF/ON */}
      <section className={sectionCls}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-bold text-[#7FD5FF] uppercase">Components</h2>
            <p className="text-xs text-gray-400 mt-0.5">Parts removed (OFF) and fitted (ON), as on the NAAVN-005 form.</p>
          </div>
          {!locked && (
            <button
              type="button"
              onClick={() => setRows((r) => [...r, blankRow()])}
              disabled={rows.length >= MAX_COMPONENTS}
              title={rows.length >= MAX_COMPONENTS ? `Up to ${MAX_COMPONENTS} rows` : undefined}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#0A4D66]/60 text-gray-200 hover:border-[#7FD5FF] disabled:opacity-50"
            >
              <Icon icon="mdi:plus" className="w-4 h-4" /> Add component
            </button>
          )}
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-gray-500">No components recorded.</p>
        ) : (
          <div className="space-y-3">
            {rows.map((row, i) => (
              <div key={i} className="rounded-lg border border-[#0A4D66]/30 bg-[#001825] p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-gray-300">Component {i + 1}</span>
                  {!locked && (
                    <button type="button" onClick={() => setRows((r) => r.filter((_, idx) => idx !== i))} className="text-red-400 hover:text-red-300" title="Remove row">
                      <Icon icon="mdi:trash-can-outline" className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                  <div className="sm:col-span-2 lg:col-span-1">
                    <label className={labelCls}>Description</label>
                    <input className={inputCls} value={row.description ?? ""} disabled={locked} onChange={(e) => setRow(i, "description", e.target.value)} />
                  </div>
                  {(
                    [
                      ["part_number_off", "P/N OFF"],
                      ["serial_number_off", "S/N OFF"],
                      ["part_number_on", "P/N ON"],
                      ["serial_number_on", "S/N ON"],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label className={labelCls}>{label}</label>
                      <input className={inputCls} value={row[key] ?? ""} disabled={locked} onChange={(e) => setRow(i, key, e.target.value)} />
                    </div>
                  ))}
                </div>
                {Object.entries(errors).filter(([k]) => k.startsWith(`components.${i}.`)).map(([k, v]) => (
                  <p key={k} className="mt-1 text-[11px] text-red-400">{v}</p>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Tasks & personnel */}
      <section className={sectionCls}>
        <h2 className="text-sm font-bold text-[#7FD5FF] uppercase mb-1">Tasks &amp; personnel</h2>
        <p className="text-xs text-gray-400 mb-4">Newly assigned personnel get an in-app message about the task.</p>
        {tasks.length === 0 ? (
          <p className="text-sm text-gray-500">This work order has no tasks.</p>
        ) : (
          <div className="space-y-3">
            {tasks.map((task) => {
              const draft = taskDrafts[task.id];
              const index = changedTasks.findIndex((t) => t.id === task.id);
              return (
                <div key={task.id} className="rounded-lg border border-[#0A4D66]/30 bg-[#001825] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div>
                      <div className="text-sm font-semibold text-white">{taskTitle(task)}</div>
                      <div className="text-[11px] text-gray-400">
                        Task #{task.id} · <span className="capitalize">{(task.task_type || "routine").replace("_", " ")}</span>
                      </div>
                    </div>
                    <span
                      className={cn(
                        "text-[10px] font-bold uppercase px-2 py-0.5 rounded border",
                        task.status === "completed" ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30" : "bg-amber-500/20 text-amber-400 border-amber-500/30",
                      )}
                    >
                      {task.status === "completed" ? "Completed" : "Pending"}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="md:col-span-2">
                      <label className={labelCls}>Task description</label>
                      <textarea
                        rows={2}
                        className={inputCls}
                        value={draft?.description ?? ""}
                        disabled={locked}
                        onChange={(e) => setTask(task.id, { description: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Applies to</label>
                      <select
                        className={inputCls}
                        value={draft?.part ?? ""}
                        disabled={locked || !workOrder.asset_id}
                        onChange={(e) => setTask(task.id, { part: e.target.value })}
                      >
                        <option value="">{workOrder.asset_id ? "Whole aircraft / not a specific part" : "No aircraft on this work order"}</option>
                        {partOptions.map((g) => (
                          <optgroup key={g.label} label={g.label}>
                            {g.options.map((o) => (
                              <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </div>
                    <div>
                      <MultiSelect
                        label="Assigned personnel"
                        placeholder="Assign personnel…"
                        options={personnelOptions}
                        selectedValues={draft?.personnelIds ?? []}
                        onChange={(values) => setTask(task.id, { personnelIds: values.map(String) })}
                        disabled={locked}
                        searchable
                        searchPlaceholder="Search name or service no…"
                      />
                    </div>
                  </div>
                  {index >= 0 && taskErr(index)}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="flex justify-end gap-2 pb-6">
        <button
          type="button"
          onClick={() => navigate(`/dashboard/maintenance/work-orders/${workOrder.id}`)}
          className="px-4 py-2 rounded-lg text-xs font-semibold border border-[#0A4D66]/60 text-gray-200 hover:border-[#7FD5FF]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          disabled={!dirty || saving || !canEdit}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#0369A1] text-white hover:bg-[#0369A1]/90 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>
    </div>
  );
};
