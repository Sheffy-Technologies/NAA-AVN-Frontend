import type { PolIssueTarget, PolTransaction, PolTransactionType } from "./api";

export const POL_TYPE_LABEL: Record<PolTransactionType, string> = {
  receipt: "Received",
  issue: "Issued / used",
  transfer_out: "Transferred out",
  transfer_in: "Transferred in",
  adjustment: "Stock count",
};

export const POL_TYPE_TONE: Record<PolTransactionType, "success" | "warning" | "info" | "neutral"> = {
  receipt: "success",
  transfer_in: "success",
  issue: "warning",
  transfer_out: "warning",
  adjustment: "info",
};

export const POL_TARGET_LABEL: Record<PolIssueTarget, string> = {
  aircraft: "Aircraft",
  vehicle: "Vehicle",
  generator: "Generator",
  ground_equipment: "Ground equipment",
  other: "Other",
};

export const qty = (value: number | null | undefined, uom?: string) =>
  value == null ? "–" : `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}${uom ? ` ${uomShort(uom)}` : ""}`;

export const uomShort = (uom: string) => ({ litres: "L", litre: "L", kg: "kg" })[uom.toLowerCase()] ?? uom;

/** Signed quantity with a + for stock coming in. */
export const signedQty = (value: number, uom?: string) => (value > 0 ? "+" : "") + qty(value, uom);

/** What an issue went into, or where a transfer went / came from. */
export const counterpartText = (t: PolTransaction) => {
  if (t.type === "receipt") return t.source || "–";
  if (t.type === "transfer_out") return `To ${t.counterpart_unit?.name ?? "another unit"}`;
  if (t.type === "transfer_in") return `From ${t.counterpart_unit?.name ?? "another unit"}`;
  if (t.type === "adjustment") return t.counted_quantity != null ? `Counted ${qty(t.counted_quantity, t.product?.unit_of_measure)}` : "–";
  const target = t.issued_to_type ? POL_TARGET_LABEL[t.issued_to_type] : "";
  const name =
    t.asset ? [t.asset.tail_number, t.asset.name].filter(Boolean).join(" · ")
    : t.vehicle ? [t.vehicle.registration_number, t.vehicle.name].filter(Boolean).join(" · ")
    : t.generator ? t.generator.name
    : t.issued_to_name;
  return [target, name].filter(Boolean).join(": ") || "–";
};

export const localToday = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export const monthStart = () => `${localToday().slice(0, 8)}01`;
