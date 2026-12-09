import { useState } from "react";
import { Icon } from "@iconify/react";
import { cn } from "@/shared/utils/cn";
import { useTheme } from "@/context/ThemeContext";
import { useAppDispatch } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import { StatusBadge } from "@/shared/ui/badge/StatusBadge";
import { PrimaryButton, SecondaryButton, SqPanel, SqTable } from "@/features/safety/components/sqUi";
import { humanize, useFieldClass, useSqPermissions } from "@/features/safety/components/sqHelpers";
import { apiError } from "@/features/generators/generatorHelpers";
import {
  useCreatePolProductMutation,
  useDeletePolProductMutation,
  useGetPolProductsQuery,
  useUpdatePolProductMutation,
  type PolCategory,
  type PolProduct,
} from "../api";
import { qty } from "../polHelpers";

/** The POL products units keep accounts of, and their low-stock levels. */
export const PolProductsSection = () => {
  const dispatch = useAppDispatch();
  const { has } = useSqPermissions();
  const { data: products = [], isLoading } = useGetPolProductsQuery();
  const [remove] = useDeletePolProductMutation();
  const [editing, setEditing] = useState<PolProduct | "new" | null>(null);

  const del = async (p: PolProduct) => {
    if (!window.confirm(`Delete ${p.code}?`)) return;
    try {
      await remove(p.id).unwrap();
      dispatch(showToast({ type: "success", message: "Product deleted." }));
    } catch (err) {
      dispatch(showToast({ type: "error", message: apiError(err, "Could not delete the product.") }));
    }
  };

  return (
    <SqPanel
      title="POL products"
      subtitle="A unit at or below a product's low-stock level shows as low, and the entry that takes it there raises a notification."
      action={has("pol-products.create") && <PrimaryButton onClick={() => setEditing("new")}>Add product</PrimaryButton>}
    >
      <SqTable<PolProduct>
        rows={products}
        loading={isLoading}
        rowKey={(p) => p.id}
        columns={[
          { key: "code", label: "Code", render: (p) => <span className="font-semibold">{p.code}</span> },
          { key: "name", label: "Name", render: (p) => p.name },
          { key: "category", label: "Category", render: (p) => humanize(p.category) },
          { key: "uom", label: "Measured in", render: (p) => p.unit_of_measure },
          { key: "low", label: "Low-stock level", render: (p) => (p.low_stock_level != null ? qty(p.low_stock_level, p.unit_of_measure) : "–") },
          { key: "active", label: "Status", render: (p) => <StatusBadge variant={p.is_active ? "success" : "neutral"} label={p.is_active ? "Active" : "Inactive"} /> },
          {
            key: "actions",
            label: "",
            align: "right",
            render: (p) => (
              <div className="flex justify-end gap-2">
                {has("pol-products.update") && (
                  <button type="button" title="Edit" onClick={() => setEditing(p)} className="text-slate-500 hover:text-[#0A4D66] dark:hover:text-[#7FD5FF]">
                    <Icon icon="mdi:pencil-outline" className="w-4 h-4" />
                  </button>
                )}
                {has("pol-products.delete") && (
                  <button type="button" title="Delete" onClick={() => del(p)} className="text-slate-500 hover:text-red-500">
                    <Icon icon="mdi:trash-can-outline" className="w-4 h-4" />
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />
      {editing && <ProductModal product={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </SqPanel>
  );
};

const ProductModal = ({ product, onClose }: { product: PolProduct | null; onClose: () => void }) => {
  const { isDark } = useTheme();
  const dispatch = useAppDispatch();
  const fieldClass = useFieldClass();
  const [create, { isLoading: creating }] = useCreatePolProductMutation();
  const [update, { isLoading: updating }] = useUpdatePolProductMutation();
  const [error, setError] = useState<string | null>(null);
  const [v, setV] = useState({
    name: product?.name ?? "",
    code: product?.code ?? "",
    category: (product?.category ?? "fuel") as PolCategory,
    unit_of_measure: product?.unit_of_measure ?? "litres",
    low_stock_level: product?.low_stock_level != null ? String(product.low_stock_level) : "",
    is_active: product?.is_active ?? true,
    description: product?.description ?? "",
  });
  const set = <K extends keyof typeof v>(k: K, value: (typeof v)[K]) => setV((p) => ({ ...p, [k]: value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const data = {
      ...v,
      code: v.code.trim().toUpperCase(),
      low_stock_level: v.low_stock_level === "" ? null : Number(v.low_stock_level),
      description: v.description.trim() || null,
    };
    try {
      if (product) await update({ id: product.id, data }).unwrap();
      else await create(data).unwrap();
      dispatch(showToast({ type: "success", message: product ? "Product updated." : "Product added." }));
      onClose();
    } catch (err) {
      setError(apiError(err, "Could not save the product."));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
      <div role="dialog" aria-modal="true" className={cn("w-full max-w-lg rounded-xl border p-6 shadow-2xl my-8", isDark ? "bg-[#001825] border-[#0A4D66] text-white" : "bg-white border-slate-200 text-slate-900")}>
        <div className="flex items-center justify-between pb-3 mb-4 border-b dark:border-slate-700">
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#0A4D66] dark:text-[#7FD5FF]">{product ? "Edit product" : "Add POL product"}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600 dark:hover:text-white">
            <Icon icon="mdi:close" className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={submit} className="space-y-3 text-xs">
          {error && <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 dark:text-red-300">{error}</div>}
          <div className="grid grid-cols-3 gap-3">
            <label className="block col-span-2">
              <span className="block font-semibold mb-1">Name *</span>
              <input required value={v.name} onChange={(e) => set("name", e.target.value)} className={fieldClass} />
            </label>
            <label className="block">
              <span className="block font-semibold mb-1">Code *</span>
              <input required maxLength={30} value={v.code} onChange={(e) => set("code", e.target.value)} placeholder="JET-A1" className={fieldClass} />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="block">
              <span className="block font-semibold mb-1">Category</span>
              <select value={v.category} onChange={(e) => set("category", e.target.value as PolCategory)} className={fieldClass}>
                <option value="fuel">Fuel</option>
                <option value="lubricant">Oil / lubricant</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="block">
              <span className="block font-semibold mb-1">Measured in</span>
              <input required value={v.unit_of_measure} onChange={(e) => set("unit_of_measure", e.target.value)} placeholder="litres" className={fieldClass} />
            </label>
            <label className="block">
              <span className="block font-semibold mb-1">Low-stock level</span>
              <input type="number" min={0} step="0.01" value={v.low_stock_level} onChange={(e) => set("low_stock_level", e.target.value)} className={fieldClass} />
            </label>
          </div>
          <label className="block">
            <span className="block font-semibold mb-1">Description</span>
            <textarea rows={2} value={v.description} onChange={(e) => set("description", e.target.value)} className={fieldClass} />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={v.is_active} onChange={(e) => set("is_active", e.target.checked)} />
            Active (can be chosen on new entries)
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t dark:border-slate-700">
            <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
            <PrimaryButton type="submit" icon="mdi:content-save-outline" disabled={creating || updating}>
              {creating || updating ? "Saving…" : "Save"}
            </PrimaryButton>
          </div>
        </form>
      </div>
    </div>
  );
};
