/**
 * Stock alert rules for Maintenance Hub stock, shared by the Hub's Inventory
 * tab and the Hub overview's Inventory Alerts so the two always agree.
 *
 * - expired: past its expiry date (counted on its own, alongside any level);
 * - critical: marked critical, or out of stock with a reorder level set;
 * - low: marked low, or at/below its reorder level (and not critical).
 */
export type HubStockAlert = "critical" | "expired" | "low";

type StockLike = {
  current_stock?: number | string | null;
  re_order_level?: number | string | null;
  stock_level?: string | null;
  expiry_date?: string | null;
};

export const hubStockFlags = (item: StockLike, now: Date = new Date()) => {
  const currentStock = Number(item.current_stock) || 0;
  const reorderLevel = Number(item.re_order_level) || 0;
  const level = (item.stock_level ?? "").toLowerCase();

  const expired = Boolean(
    item.expiry_date && !Number.isNaN(new Date(item.expiry_date).getTime()) && new Date(item.expiry_date) < now,
  );
  const critical = level === "critical" || (reorderLevel > 0 && currentStock <= 0);
  const low = !critical && (level === "low" || (reorderLevel > 0 && currentStock <= reorderLevel));

  return { expired, critical, low };
};

/** The one badge an alert row shows: critical first, then expired, then low. */
export const hubStockPrimaryAlert = (flags: ReturnType<typeof hubStockFlags>): HubStockAlert | null =>
  flags.critical ? "critical" : flags.expired ? "expired" : flags.low ? "low" : null;
