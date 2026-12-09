import { useMemo, useState } from "react";
import { Icon } from "@iconify/react";
import { cn } from "@/shared/utils/cn";
import { useTheme } from "@/context/ThemeContext";
import { useAppDispatch } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import { PrimaryButton, SecondaryButton } from "@/features/safety/components/sqUi";
import { useFieldClass } from "@/features/safety/components/sqHelpers";
import { apiError } from "@/features/generators/generatorHelpers";
import {
  useCreatePolTransactionMutation,
  useUpdatePolTransactionMutation,
  type PolIssueTarget,
  type PolOptions,
  type PolTransaction,
  type PolTransactionPayload,
} from "../api";
import { POL_TARGET_LABEL, localToday, qty, uomShort } from "../polHelpers";

type EntryType = PolTransactionPayload["type"];

const TYPE_CHOICES: { value: EntryType; label: string; icon: string; hint: string }[] = [
  { value: "receipt", label: "Received", icon: "mdi:tanker-truck", hint: "POL delivered to the unit" },
  { value: "issue", label: "Issued / used", icon: "mdi:gas-station", hint: "Refuelling an aircraft, vehicle, generator…" },
  { value: "transfer_out", label: "Transfer to unit", icon: "mdi:swap-horizontal", hint: "Sent to another unit's account" },
  { value: "adjustment", label: "Stock count", icon: "mdi:ruler", hint: "Dip/count, or the opening balance" },
];

/** Record or edit one entry on a unit's POL account. */
export const PolTransactionModal = ({
  options,
  entry,
  initialType = "receipt",
  initialProductId,
  initialUnitId,
  onClose,
}: {
  options: PolOptions;
  entry: PolTransaction | null;
  initialType?: EntryType;
  initialProductId?: number;
  initialUnitId?: number;
  onClose: () => void;
}) => {
  const { isDark } = useTheme();
  const dispatch = useAppDispatch();
  const fieldClass = useFieldClass();
  const [create, { isLoading: creating }] = useCreatePolTransactionMutation();
  const [update, { isLoading: updating }] = useUpdatePolTransactionMutation();
  const [error, setError] = useState<string | null>(null);

  const writableUnits = useMemo(
    () => (options.my_unit_ids ? options.units.filter((u) => options.my_unit_ids!.includes(u.id)) : options.units),
    [options],
  );
  const jet = options.products.find((p) => p.code === "JET-A1") ?? options.products[0];

  const [v, setV] = useState({
    type: (entry?.type === "transfer_in" ? "transfer_out" : entry?.type ?? initialType) as EntryType,
    unit_id: String(entry?.unit_id ?? initialUnitId ?? (writableUnits.length === 1 ? writableUnits[0].id : "")),
    pol_product_id: String(entry?.pol_product_id ?? initialProductId ?? jet?.id ?? ""),
    transaction_date: entry?.transaction_date.slice(0, 10) ?? localToday(),
    quantity: entry && entry.type !== "adjustment" ? String(Math.abs(entry.quantity)) : "",
    counted_quantity: entry?.counted_quantity != null ? String(entry.counted_quantity) : "",
    reference: entry?.reference ?? "",
    source: entry?.source ?? "",
    issued_to_type: (entry?.issued_to_type ?? "aircraft") as PolIssueTarget,
    asset_id: String(entry?.asset_id ?? ""),
    vehicle_id: String(entry?.vehicle_id ?? ""),
    generator_id: String(entry?.generator_id ?? ""),
    operation_id: String(entry?.operation_id ?? ""),
    issued_to_name: entry?.issued_to_name ?? "",
    collected_by: entry?.collected_by ?? "",
    counterpart_unit_id: String(entry?.counterpart_unit_id ?? ""),
    remarks: entry?.remarks ?? "",
  });
  const set = <K extends keyof typeof v>(k: K, value: (typeof v)[K]) => setV((p) => ({ ...p, [k]: value }));

  const product = options.products.find((p) => String(p.id) === v.pol_product_id);
  const uom = product ? uomShort(product.unit_of_measure) : "L";
  const unitId = Number(v.unit_id) || null;
  // Aircraft, vehicles and generators of the chosen unit first; the rest after.
  const byUnit = <T extends { unit_id: number | null }>(list: T[]) =>
    [...list].sort((a, b) => Number(b.unit_id === unitId) - Number(a.unit_id === unitId));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const num = (s: string) => (s === "" ? null : Number(s));
    const text = (s: string) => s.trim() || null;
    const data: PolTransactionPayload = {
      type: v.type,
      unit_id: num(v.unit_id),
      pol_product_id: Number(v.pol_product_id),
      transaction_date: v.transaction_date,
      reference: text(v.reference),
      remarks: text(v.remarks),
      ...(v.type === "adjustment" ? { counted_quantity: Number(v.counted_quantity) } : { quantity: Number(v.quantity) }),
      ...(v.type === "receipt" && { source: text(v.source) }),
      ...(v.type === "issue" && {
        issued_to_type: v.issued_to_type,
        asset_id: v.issued_to_type === "aircraft" ? num(v.asset_id) : null,
        vehicle_id: v.issued_to_type === "vehicle" ? num(v.vehicle_id) : null,
        generator_id: v.issued_to_type === "generator" ? num(v.generator_id) : null,
        issued_to_name: text(v.issued_to_name),
        operation_id: num(v.operation_id),
      }),
      ...((v.type === "issue" || v.type === "transfer_out") && { collected_by: text(v.collected_by) }),
      ...(v.type === "transfer_out" && { counterpart_unit_id: num(v.counterpart_unit_id) }),
    };
    try {
      if (entry) {
        // The type of an entry is fixed once recorded.
        const { type: _type, ...rest } = data;
        void _type;
        await update({ id: entry.id, data: rest }).unwrap();
      } else await create(data).unwrap();
      dispatch(showToast({ type: "success", message: entry ? "POL entry updated." : "POL entry recorded." }));
      onClose();
    } catch (err) {
      setError(apiError(err, "Could not save the POL entry."));
    }
  };

  const label = (text: string, required = false) => (
    <span className="block font-semibold mb-1">
      {text} {required && <span className="text-red-500">*</span>}
    </span>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        className={cn("w-full max-w-2xl rounded-xl border p-6 shadow-2xl my-8", isDark ? "bg-[#001825] border-[#0A4D66] text-white" : "bg-white border-slate-200 text-slate-900")}
      >
        <div className="flex items-center justify-between pb-3 mb-4 border-b dark:border-slate-700">
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#0A4D66] dark:text-[#7FD5FF]">{entry ? "Edit POL entry" : "Record POL"}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600 dark:hover:text-white">
            <Icon icon="mdi:close" className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4 text-xs">
          {error && <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 dark:text-red-300">{error}</div>}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {TYPE_CHOICES.map((t) => (
              <button
                key={t.value}
                type="button"
                disabled={!!entry && entry.type !== t.value}
                onClick={() => set("type", t.value)}
                className={cn(
                  "rounded-lg border p-2.5 text-left transition-colors disabled:opacity-30 disabled:cursor-not-allowed",
                  v.type === t.value
                    ? "border-[#0A4D66] bg-[#0A4D66]/10 dark:border-[#7FD5FF] dark:bg-[#7FD5FF]/10"
                    : isDark ? "border-[#0A4D66]/40" : "border-slate-200",
                )}
              >
                <Icon icon={t.icon} className="w-4 h-4 mb-1 text-[#0A4D66] dark:text-[#7FD5FF]" />
                <div className="font-semibold">{t.label}</div>
                <div className="opacity-60 text-[10px] leading-tight">{t.hint}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block">
              {label("Unit", true)}
              <select required value={v.unit_id} onChange={(e) => set("unit_id", e.target.value)} className={fieldClass}>
                <option value="">Select unit…</option>
                {writableUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              {label("Product", true)}
              <select required value={v.pol_product_id} onChange={(e) => set("pol_product_id", e.target.value)} className={fieldClass}>
                {options.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              {label("Date", true)}
              <input type="date" required max={localToday()} value={v.transaction_date} onChange={(e) => set("transaction_date", e.target.value)} className={fieldClass} />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {v.type === "adjustment" ? (
              <label className="block">
                {label(`Quantity counted (${uom})`, true)}
                <input type="number" required min={0} step="0.01" value={v.counted_quantity} onChange={(e) => set("counted_quantity", e.target.value)} className={fieldClass} />
                <span className="block mt-1 opacity-60">The account is corrected to this figure on that date. A unit's first count is its opening balance.</span>
              </label>
            ) : (
              <label className="block">
                {label(`Quantity (${uom})`, true)}
                <input type="number" required min={0.01} step="0.01" value={v.quantity} onChange={(e) => set("quantity", e.target.value)} className={fieldClass} />
              </label>
            )}
            <label className="block">
              {label(v.type === "receipt" ? "Delivery note / voucher no." : "Voucher / reference no.")}
              <input value={v.reference} onChange={(e) => set("reference", e.target.value)} className={fieldClass} />
            </label>
          </div>

          {v.type === "receipt" && (
            <label className="block">
              {label("Received from")}
              <input value={v.source} onChange={(e) => set("source", e.target.value)} placeholder="Supplier, depot or bowser" className={fieldClass} />
            </label>
          )}

          {v.type === "issue" && (
            <div className="space-y-3 rounded-lg border p-3 dark:border-[#0A4D66]/40">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  {label("Issued to", true)}
                  <select value={v.issued_to_type} onChange={(e) => set("issued_to_type", e.target.value as PolIssueTarget)} className={fieldClass}>
                    {(Object.keys(POL_TARGET_LABEL) as PolIssueTarget[]).map((t) => (
                      <option key={t} value={t}>
                        {POL_TARGET_LABEL[t]}
                      </option>
                    ))}
                  </select>
                </label>
                {v.issued_to_type === "aircraft" && (
                  <label className="block">
                    {label("Aircraft", true)}
                    <select required value={v.asset_id} onChange={(e) => set("asset_id", e.target.value)} className={fieldClass}>
                      <option value="">Select aircraft…</option>
                      {byUnit(options.aircraft).map((a) => (
                        <option key={a.id} value={a.id}>
                          {[a.tail_number, a.name].filter(Boolean).join(" · ")}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {v.issued_to_type === "vehicle" && (
                  <label className="block">
                    {label("Vehicle", true)}
                    <select required value={v.vehicle_id} onChange={(e) => set("vehicle_id", e.target.value)} className={fieldClass}>
                      <option value="">Select vehicle…</option>
                      {byUnit(options.vehicles).map((a) => (
                        <option key={a.id} value={a.id}>
                          {[a.registration_number, a.name].filter(Boolean).join(" · ")}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {v.issued_to_type === "generator" && (
                  <label className="block">
                    {label("Generator", true)}
                    <select required value={v.generator_id} onChange={(e) => set("generator_id", e.target.value)} className={fieldClass}>
                      <option value="">Select generator…</option>
                      {byUnit(options.generators).map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {(v.issued_to_type === "ground_equipment" || v.issued_to_type === "other") && (
                  <label className="block">
                    {label("What it went into", true)}
                    <input required value={v.issued_to_name} onChange={(e) => set("issued_to_name", e.target.value)} placeholder="e.g. GPU 2, bowser, workshop" className={fieldClass} />
                  </label>
                )}
              </div>
              {v.issued_to_type === "aircraft" && (
                <label className="block">
                  {label("For operation (optional)")}
                  <select value={v.operation_id} onChange={(e) => set("operation_id", e.target.value)} className={fieldClass}>
                    <option value="">None</option>
                    {options.operations.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} ({o.status})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}

          {v.type === "transfer_out" && (
            <label className="block">
              {label("Transfer to unit", true)}
              <select required value={v.counterpart_unit_id} onChange={(e) => set("counterpart_unit_id", e.target.value)} className={fieldClass}>
                <option value="">Select unit…</option>
                {options.units
                  .filter((u) => String(u.id) !== v.unit_id)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </select>
              <span className="block mt-1 opacity-60">The quantity is added to that unit's account as "Transferred in".</span>
            </label>
          )}

          {(v.type === "issue" || v.type === "transfer_out") && (
            <label className="block">
              {label("Collected by")}
              <input value={v.collected_by} onChange={(e) => set("collected_by", e.target.value)} placeholder="Rank and name" className={fieldClass} />
            </label>
          )}

          <label className="block">
            {label("Remarks")}
            <textarea rows={2} value={v.remarks} onChange={(e) => set("remarks", e.target.value)} className={fieldClass} />
          </label>

          {entry?.balance_after != null && (
            <p className="opacity-60">
              Balance after this entry when it was loaded: {qty(entry.balance_after, product?.unit_of_measure)}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t dark:border-slate-700">
            <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
            <PrimaryButton type="submit" icon="mdi:content-save-outline" disabled={creating || updating}>
              {creating || updating ? "Saving…" : entry ? "Save changes" : "Record"}
            </PrimaryButton>
          </div>
        </form>
      </div>
    </div>
  );
};
