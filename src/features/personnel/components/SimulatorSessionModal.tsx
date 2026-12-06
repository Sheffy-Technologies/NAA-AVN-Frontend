import { useEffect, useMemo, useRef, useState } from "react";
import Modal from "@/shared/ui/modal/Modal";
import { Icon } from "@/shared/icons/Icon";
import { cn } from "@/shared/utils/cn";
import { SearchableSelect } from "@/shared/ui/select/SearchableSelect";
import { SignaturePad, type SignaturePadHandle } from "@/features/approvals/components/SignaturePad";
import { SignatureImage } from "@/features/approvals/components/ApprovalPanel";
import { useAppDispatch } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import { useGetPersonnelQuery } from "../api";
import {
  useCreateMySimulatorSessionMutation,
  useCreateSimulatorSessionMutation,
  useGetSimulatorOptionsQuery,
  useUpdateMySimulatorSessionMutation,
  useUpdateSimulatorSessionMutation,
  type SimulatorSession,
  type SimulatorSessionInput,
} from "../simulatorApi";

type Props = {
  open: boolean;
  onClose: () => void;
  /** "self" logs against the signed-in user's own personnel record. */
  mode?: "admin" | "self";
  /** Fixes the aircrew member (e.g. from the personnel details page). */
  personnelId?: number;
  personnelName?: string;
  /** Edit this entry instead of creating one. */
  session?: SimulatorSession | null;
};

type FormState = {
  personnel_id: string;
  session_date: string;
  instructor_id: string;
  instructor_name: string;
  aircraft_category: string;
  aircraft_type: string;
  device_type: string;
  training_type: string;
  exercise_type: string;
  conditions: string; // "day|vmc"
  crew_role: string;
  duration_hours: string;
  remarks: string;
  authenticated_by: string;
};

/** Fields the authentication vouches for; changing one removes it unless re-signed (SimulatorLog::AUTHENTICATED_FIELDS). */
const VOUCHED: (keyof FormState)[] = [
  "personnel_id", "session_date", "instructor_id", "instructor_name", "aircraft_category", "aircraft_type",
  "device_type", "training_type", "exercise_type", "conditions", "crew_role", "duration_hours",
];

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const fromSession = (s: SimulatorSession | null | undefined, personnelId?: number): FormState => ({
  personnel_id: s ? String(s.personnel_id) : personnelId ? String(personnelId) : "",
  session_date: s?.session_date?.slice(0, 10) ?? today(),
  instructor_id: s?.instructor_id ? String(s.instructor_id) : "",
  instructor_name: s && !s.instructor_id ? (s.instructor_name ?? "") : "",
  aircraft_category: s?.aircraft_category ?? "",
  aircraft_type: s?.aircraft_type ?? "",
  device_type: s?.device_type ?? "",
  training_type: s?.training_type ?? "",
  exercise_type: s?.exercise_type ?? "",
  conditions: s ? `${s.light_condition}|${s.met_condition}` : "",
  crew_role: s?.crew_role ?? "",
  duration_hours: s ? String(s.duration_hours) : "",
  remarks: s?.remarks ?? "",
  authenticated_by: s?.authenticated_by ?? "",
});

const inputCls =
  "w-full rounded border border-[#0A4D66]/40 bg-[#001825] px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-[#7FD5FF]/40";

const Field = ({ label, error, children, className }: { label: string; error?: string; children: React.ReactNode; className?: string }) => (
  <div className={className}>
    <label className="block text-xs text-gray-400 mb-1">{label}</label>
    {children}
    {error && <p className="mt-1 text-[11px] text-red-400">{error}</p>}
  </div>
);

export const SimulatorSessionModal = ({ open, onClose, mode = "admin", personnelId, personnelName, session }: Props) => {
  const dispatch = useAppDispatch();
  const isSelf = mode === "self";
  const editing = !!session;

  const { data: options } = useGetSimulatorOptionsQuery(undefined, { skip: !open });
  // Crew logging their own sessions may not be allowed to list personnel: they type the instructor's name.
  const { data: allPersonnel = [] } = useGetPersonnelQuery(
    { units: [], ranks: [], branches: [], specialties: [], status: [], corps: [] },
    { skip: !open || isSelf },
  );

  const [createAdmin, { isLoading: creatingAdmin }] = useCreateSimulatorSessionMutation();
  const [updateAdmin, { isLoading: updatingAdmin }] = useUpdateSimulatorSessionMutation();
  const [createSelf, { isLoading: creatingSelf }] = useCreateMySimulatorSessionMutation();
  const [updateSelf, { isLoading: updatingSelf }] = useUpdateMySimulatorSessionMutation();
  const saving = creatingAdmin || updatingAdmin || creatingSelf || updatingSelf;

  const [form, setForm] = useState<FormState>(() => fromSession(session, personnelId));
  const [initial, setInitial] = useState<FormState>(form);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // "keep" an existing signature, "sign" now, or leave/make it "none".
  const [authMode, setAuthMode] = useState<"keep" | "sign" | "none">(session?.authenticated ? "keep" : "none");
  const [hasInk, setHasInk] = useState(false);
  const padRef = useRef<SignaturePadHandle>(null);

  useEffect(() => {
    if (!open) return;
    const next = fromSession(session, personnelId);
    setForm(next);
    setInitial(next);
    setErrors({});
    setAuthMode(session?.authenticated ? "keep" : "none");
    setHasInk(false);
  }, [open, session, personnelId]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const category = options?.aircraft.find((c) => c.value === form.aircraft_category);
  const personnelOptions = useMemo(
    () =>
      allPersonnel.map((p) => ({
        value: p.id,
        label: `${p.rank?.name ? p.rank.name + " " : ""}${p.firstname} ${p.lastname}`,
        description: p.service_number ?? undefined,
      })),
    [allPersonnel],
  );

  const vouchedChanged = editing && VOUCHED.some((k) => form[k] !== initial[k]);
  const authWillDrop = editing && session?.authenticated && authMode === "keep" && vouchedChanged;

  const instructorLabel =
    form.instructor_id
      ? personnelOptions.find((p) => String(p.value) === form.instructor_id)?.label ?? ""
      : form.instructor_name.trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!isSelf && !personnelId && !form.personnel_id) local.personnel_id = "Select the aircrew member.";
    if (!form.instructor_id && !form.instructor_name.trim()) local.instructor_id = "Select the instructor or enter their name.";
    if (form.instructor_id && form.instructor_id === form.personnel_id) local.instructor_id = "The instructor can't be the aircrew member.";
    if (!form.conditions) local.conditions = "Select the simulated conditions.";
    const hours = Number(form.duration_hours);
    if (!(hours >= 0.1 && hours <= 24)) local.duration_hours = "Enter between 0.1 and 24 hours.";
    let signature: string | null = null;
    if (authMode === "sign") {
      signature = padRef.current?.toDataUrl() ?? null;
      if (!signature) local.authentication_signature = "Draw the signature, or choose not to authenticate yet.";
      if (!form.authenticated_by.trim() && !instructorLabel) local.authenticated_by = "Enter who is authenticating.";
    }
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }

    const [light, met] = form.conditions.split("|");
    const data: SimulatorSessionInput = {
      session_date: form.session_date,
      instructor_id: form.instructor_id ? Number(form.instructor_id) : null,
      instructor_name: form.instructor_id ? null : form.instructor_name.trim() || null,
      aircraft_category: form.aircraft_category,
      aircraft_type: form.aircraft_type,
      device_type: form.device_type,
      training_type: form.training_type,
      exercise_type: form.exercise_type,
      light_condition: light,
      met_condition: met,
      crew_role: form.crew_role,
      duration_hours: hours,
      remarks: form.remarks.trim() || null,
    };
    if (!isSelf) data.personnel_id = Number(personnelId ?? form.personnel_id);
    if (authMode === "sign") {
      data.authentication_signature = signature;
      data.authenticated_by = form.authenticated_by.trim() || instructorLabel || null;
    } else if (authMode === "none" && session?.authenticated) {
      data.authentication_signature = null;
    }

    try {
      if (editing && session) {
        const res = isSelf
          ? await updateSelf({ id: session.id, data }).unwrap()
          : await updateAdmin({ id: session.id, data }).unwrap();
        dispatch(showToast({
          message: session.authenticated && !res.authenticated
            ? "Entry updated. It is no longer authenticated and needs signing again."
            : "Simulator entry updated",
          type: session.authenticated && !res.authenticated ? "warning" : "success",
        }));
      } else {
        await (isSelf ? createSelf(data) : createAdmin(data)).unwrap();
        dispatch(showToast({ message: "Simulator session logged", type: "success" }));
      }
      onClose();
    } catch (err) {
      const body = (err as { data?: { message?: string; errors?: Record<string, string[]> } })?.data;
      if (body?.errors) {
        const mapped = Object.fromEntries(Object.entries(body.errors).map(([k, v]) => [k === "light_condition" || k === "met_condition" ? "conditions" : k, v[0]]));
        setErrors(mapped);
      }
      dispatch(showToast({ message: body?.message || "Failed to save the simulator entry", type: "error" }));
    }
  };

  const select = (key: keyof FormState, list: { value: string; label: string }[] | undefined, placeholder: string, disabled = false) => (
    <select
      value={form[key]}
      onChange={(e) => set(key, e.target.value)}
      required
      disabled={disabled}
      className={cn(inputCls, disabled && "opacity-50")}
    >
      <option value="">{placeholder}</option>
      {(list ?? []).map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );

  return (
    <Modal open={open} onClose={onClose} title={editing ? "Edit Simulator Entry" : "Log Simulator Session"} className="max-w-2xl max-h-[92vh] overflow-y-auto">
      <form onSubmit={handleSubmit} className="space-y-4 mt-1">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Date" error={errors.session_date}>
            <input type="date" value={form.session_date} max={today()} onChange={(e) => set("session_date", e.target.value)} required className={inputCls} />
          </Field>

          {isSelf ? (
            <Field label="Aircrew Name">
              <div className={cn(inputCls, "text-gray-300")}>{personnelName || "You"}</div>
            </Field>
          ) : personnelId ? (
            <Field label="Aircrew Name">
              <div className={cn(inputCls, "text-gray-300")}>{personnelName || `Personnel #${personnelId}`}</div>
            </Field>
          ) : (
            <Field label="Aircrew Name" error={errors.personnel_id}>
              <SearchableSelect
                placeholder="Select aircrew..."
                searchPlaceholder="Search name or service no..."
                options={personnelOptions}
                value={form.personnel_id ? Number(form.personnel_id) : null}
                onChange={(v) => set("personnel_id", v === null ? "" : String(v))}
              />
            </Field>
          )}

          <Field label="Instructor" error={errors.instructor_id || errors.instructor_name} className="sm:col-span-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {!isSelf && (
                <SearchableSelect
                  placeholder="Select from personnel..."
                  searchPlaceholder="Search instructor..."
                  options={personnelOptions}
                  value={form.instructor_id ? Number(form.instructor_id) : null}
                  onChange={(v) => setForm((f) => ({ ...f, instructor_id: v === null ? "" : String(v), instructor_name: v === null ? f.instructor_name : "" }))}
                  clearable
                />
              )}
              <input
                type="text"
                value={form.instructor_name}
                disabled={!!form.instructor_id}
                onChange={(e) => set("instructor_name", e.target.value)}
                placeholder={isSelf ? "Rank and name of instructor" : "…or type a name (not on the system)"}
                className={cn(inputCls, form.instructor_id && "opacity-50", isSelf && "sm:col-span-2")}
              />
            </div>
          </Field>

          <Field label="Aircraft Category" error={errors.aircraft_category}>
            <select
              value={form.aircraft_category}
              onChange={(e) => setForm((f) => ({ ...f, aircraft_category: e.target.value, aircraft_type: "" }))}
              required
              className={inputCls}
            >
              <option value="">Fixed or rotary wing...</option>
              {options?.aircraft.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </Field>

          <Field label="Aircraft" error={errors.aircraft_type}>
            {select("aircraft_type", category?.types, category ? "Select aircraft..." : "Choose a category first", !category)}
          </Field>

          <Field label="Simulator Device Type" error={errors.device_type}>
            {select("device_type", options?.device_types, "Select device...")}
          </Field>

          <Field label="Training Type" error={errors.training_type}>
            {select("training_type", options?.training_types, "Select training type...")}
          </Field>

          <Field label="Exercise Type" error={errors.exercise_type}>
            {select("exercise_type", options?.exercise_types, "Select exercise...")}
          </Field>

          <Field label="Simulated Conditions" error={errors.conditions}>
            <select value={form.conditions} onChange={(e) => set("conditions", e.target.value)} required className={inputCls}>
              <option value="">Select conditions...</option>
              {options?.light_conditions.map((l) => (
                <optgroup key={l.value} label={l.label}>
                  {options.met_conditions.map((m) => (
                    <option key={m.value} value={`${l.value}|${m.value}`}>{l.label} {m.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>

          <Field label="Crew Role" error={errors.crew_role}>
            {select("crew_role", options?.crew_roles, "PIC or 2IC...")}
          </Field>

          <Field label="Simulator Hours" error={errors.duration_hours}>
            <input
              type="number"
              min={0.1}
              max={24}
              step={0.1}
              value={form.duration_hours}
              onChange={(e) => set("duration_hours", e.target.value)}
              required
              placeholder="e.g. 1.5"
              className={inputCls}
            />
          </Field>
        </div>

        {/* Authentication */}
        <div className="rounded-lg border border-[#0A4D66]/40 bg-[#001219]/60 p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-300 flex items-center gap-1.5">
              <Icon icon="mdi:draw-pen" className="w-4 h-4 text-[#7FD5FF]" /> Authentication
            </span>
            <div className="flex gap-1 text-[11px]">
              {session?.authenticated && (
                <button type="button" onClick={() => setAuthMode("keep")} className={cn("px-2 py-1 rounded border", authMode === "keep" ? "border-[#7FD5FF] text-[#7FD5FF]" : "border-[#0A4D66]/40 text-gray-400")}>
                  Keep signature
                </button>
              )}
              <button type="button" onClick={() => setAuthMode("sign")} className={cn("px-2 py-1 rounded border", authMode === "sign" ? "border-[#7FD5FF] text-[#7FD5FF]" : "border-[#0A4D66]/40 text-gray-400")}>
                {session?.authenticated ? "Re-sign" : "Sign now"}
              </button>
              <button type="button" onClick={() => setAuthMode("none")} className={cn("px-2 py-1 rounded border", authMode === "none" ? "border-[#7FD5FF] text-[#7FD5FF]" : "border-[#0A4D66]/40 text-gray-400")}>
                {session?.authenticated ? "Remove" : "Later"}
              </button>
            </div>
          </div>

          {authMode === "keep" && session?.signature_url_path && (
            <div className="text-xs text-gray-300">
              Authenticated by <span className="text-white font-medium">{session.authenticated_by}</span>
              <SignatureImage path={session.signature_url_path} className="h-12 mt-1 bg-white rounded" />
              {authWillDrop && (
                <p className="mt-2 text-amber-300 flex items-start gap-1.5">
                  <Icon icon="mdi:alert-outline" className="w-4 h-4 shrink-0" />
                  You've changed details the signature vouches for. Saving will remove the authentication unless it is signed again.
                </p>
              )}
            </div>
          )}

          {authMode === "sign" && (
            <div className="space-y-2">
              <Field label="Authenticated by (rank and name)" error={errors.authenticated_by}>
                <input
                  type="text"
                  value={form.authenticated_by}
                  onChange={(e) => set("authenticated_by", e.target.value)}
                  placeholder={instructorLabel || "Instructor or authorising officer"}
                  className={inputCls}
                />
              </Field>
              <SignaturePad ref={padRef} height={140} onChange={setHasInk} />
              {errors.authentication_signature && <p className="text-[11px] text-red-400">{errors.authentication_signature}</p>}
              {!hasInk && <p className="text-[11px] text-gray-500">The instructor or authorising officer signs here.</p>}
            </div>
          )}

          {authMode === "none" && (
            <p className="text-[11px] text-gray-500">
              {session?.authenticated ? "The signature will be removed when you save." : "The entry is saved unauthenticated and can be signed later."}
            </p>
          )}
        </div>

        <Field label="Remarks" error={errors.remarks}>
          <textarea value={form.remarks} onChange={(e) => set("remarks", e.target.value)} rows={2} maxLength={2000} className={inputCls} placeholder="Optional" />
        </Field>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded border border-[#0A4D66]/40 text-sm text-gray-300 hover:bg-white/5">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#0369A1] text-sm text-white font-medium hover:bg-[#0369A1]/90 disabled:opacity-60">
            {saving && <span className="h-3.5 w-3.5 border-2 border-white/60 border-t-transparent rounded-full animate-spin" />}
            {editing ? "Save Changes" : "Log Session"}
          </button>
        </div>
      </form>
    </Modal>
  );
};
