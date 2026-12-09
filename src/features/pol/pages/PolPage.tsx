import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Icon } from "@iconify/react";
import { cn } from "@/shared/utils/cn";
import { useTheme } from "@/context/ThemeContext";
import { useAppDispatch } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import { StatusBadge } from "@/shared/ui/badge/StatusBadge";
import { downloadCsvFile } from "@/shared/utils/csv";
import { PrimaryButton, SecondaryButton, SqPanel, SqTable, StatTile } from "@/features/safety/components/sqUi";
import { formatDate, useFieldClass, useSqPermissions } from "@/features/safety/components/sqHelpers";
import { apiError } from "@/features/generators/generatorHelpers";
import {
  useDeletePolTransactionMutation,
  useGetPolOptionsQuery,
  useGetPolSummaryQuery,
  useGetPolTransactionsQuery,
  type PolOptions,
  type PolSummaryLine,
  type PolTransaction,
  type PolTransactionPayload,
} from "../api";
import { POL_TYPE_LABEL, POL_TYPE_TONE, counterpartText, localToday, monthStart, qty, signedQty } from "../polHelpers";
import { PolTransactionModal } from "../components/PolTransactionModal";
import { PolProductsSection } from "../components/PolProductsSection";

type Tab = "stock" | "ledger" | "report" | "products";

type ModalState = { entry: PolTransaction | null; type?: PolTransactionPayload["type"]; unitId?: number; productId?: number } | null;

/** POL (petroleum, oil and lubricants) accounts: what each unit received, used and holds. */
export const PolPage = () => {
  const { isDark } = useTheme();
  const { has } = useSqPermissions();
  const [params, setParams] = useSearchParams();
  const { data: options, isLoading } = useGetPolOptionsQuery();
  const [modal, setModal] = useState<ModalState>(null);

  const tabs: { id: Tab; label: string; icon: string; show: boolean }[] = [
    { id: "stock", label: "Stock by unit", icon: "mdi:gas-station-outline", show: true },
    { id: "ledger", label: "Ledger", icon: "mdi:format-list-bulleted", show: true },
    { id: "report", label: "Period report", icon: "mdi:calendar-range", show: true },
    { id: "products", label: "Products", icon: "mdi:barrel-outline", show: has("pol-products.viewAny") },
  ];
  const tab = (tabs.find((t) => t.id === params.get("tab") && t.show)?.id ?? "stock") as Tab;
  const canCreate = has("pol-transactions.create");

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className={cn("text-lg font-bold", isDark ? "text-white" : "text-slate-900")}>POL: Petroleum, Oil and Lubricants</h1>
          <p className="text-xs opacity-70">JET A1 and other POL received, used and held by each unit.</p>
        </div>
        {canCreate && options && (
          <div className="flex flex-wrap gap-2">
            <SecondaryButton icon="mdi:tanker-truck" onClick={() => setModal({ entry: null, type: "receipt" })}>
              Record received
            </SecondaryButton>
            <PrimaryButton icon="mdi:gas-station" onClick={() => setModal({ entry: null, type: "issue" })}>
              Record issue / usage
            </PrimaryButton>
          </div>
        )}
      </div>

      <div className={cn("flex flex-wrap gap-1 p-1 rounded-lg border w-fit", isDark ? "border-[#0A4D66]/40" : "border-slate-200")}>
        {tabs
          .filter((t) => t.show)
          .map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setParams({ tab: t.id })}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold",
                tab === t.id ? "bg-[#0A4D66] text-white" : "text-slate-500 hover:text-slate-800 dark:hover:text-white",
              )}
            >
              <Icon icon={t.icon} className="w-4 h-4" />
              {t.label}
            </button>
          ))}
      </div>

      {isLoading || !options ? (
        <p className="text-xs opacity-60 py-10 text-center">{isLoading ? "Loading…" : "POL data could not be loaded."}</p>
      ) : tab === "stock" ? (
        <StockTab onRecord={canCreate ? (unitId, productId) => setModal({ entry: null, type: "issue", unitId, productId }) : undefined} />
      ) : tab === "ledger" ? (
        <LedgerTab options={options} onEdit={(entry) => setModal({ entry })} />
      ) : tab === "report" ? (
        <ReportTab options={options} />
      ) : (
        <PolProductsSection />
      )}

      {modal && options && (
        <PolTransactionModal
          options={options}
          entry={modal.entry}
          initialType={modal.type}
          initialUnitId={modal.unitId}
          initialProductId={modal.productId}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
};

const StockTab = ({ onRecord }: { onRecord?: (unitId: number, productId: number) => void }) => {
  const fieldClass = useFieldClass();
  const { data, isLoading } = useGetPolSummaryQuery();
  const [productId, setProductId] = useState<string>("");

  const products = useMemo(
    () => [...(data?.products ?? [])].sort((a, b) => Number(b.product_code === "JET-A1") - Number(a.product_code === "JET-A1")),
    [data],
  );
  const lines = (data?.lines ?? []).filter((l) => !productId || String(l.pol_product_id) === productId);

  const exportCsv = () =>
    downloadCsvFile(`pol-stock-${localToday()}.csv`, [
      ["Unit", "Product", "Unit of measure", "Received", "Transferred in", "Issued", "Transferred out", "Stock count adjustments", "Balance", "Last received", "Last issued", "Low stock"],
      ...lines.map((l) => [
        l.unit ?? "",
        l.product_code,
        l.unit_of_measure,
        String(l.received),
        String(l.transferred_in),
        String(l.issued),
        String(l.transferred_out),
        String(l.adjustments),
        String(l.closing),
        l.last_received_on ?? "",
        l.last_issued_on ?? "",
        l.low_stock ? "Yes" : "",
      ]),
    ]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {products.slice(0, 4).map((p) => (
          <StatTile
            key={p.pol_product_id}
            label={`${p.product_code} held`}
            value={qty(p.closing, p.unit_of_measure)}
            sub={`${p.units} unit${p.units === 1 ? "" : "s"}${p.units_low ? ` · ${p.units_low} low` : ""} · used ${qty(p.issued, p.unit_of_measure)}`}
            icon={p.product_code === "JET-A1" ? "mdi:airplane" : "mdi:barrel-outline"}
            tone={p.units_low ? "amber" : "sky"}
          />
        ))}
        {!products.length && !isLoading && <StatTile label="POL held" value="–" sub="Nothing recorded yet" icon="mdi:gas-station-outline" />}
      </div>

      <SqPanel
        title="Stock by unit"
        subtitle="Everything received and issued to date, and what each unit has left. A unit's first stock count is its opening balance."
        action={
          <div className="flex flex-wrap gap-2">
            <select value={productId} onChange={(e) => setProductId(e.target.value)} className={cn(fieldClass, "w-auto")}>
              <option value="">All products</option>
              {products.map((p) => (
                <option key={p.pol_product_id} value={p.pol_product_id}>
                  {p.product_code}
                </option>
              ))}
            </select>
            <SecondaryButton icon="mdi:file-delimited-outline" onClick={exportCsv} disabled={!lines.length}>
              Export CSV
            </SecondaryButton>
          </div>
        }
      >
        <SqTable<PolSummaryLine>
          rows={lines}
          loading={isLoading}
          rowKey={(l) => `${l.unit_id}-${l.pol_product_id}`}
          empty="No POL recorded yet. Record a receipt or a stock count to open a unit's account."
          columns={[
            { key: "unit", label: "Unit", render: (l) => <span className="font-semibold">{l.unit ?? "–"}</span> },
            { key: "product", label: "Product", render: (l) => <span title={l.product}>{l.product_code}</span> },
            { key: "in", label: "Received", render: (l) => qty(l.received + l.transferred_in, l.unit_of_measure) },
            { key: "out", label: "Used / issued", render: (l) => qty(l.issued + l.transferred_out, l.unit_of_measure) },
            { key: "adj", label: "Count adj.", render: (l) => (l.adjustments ? signedQty(l.adjustments, l.unit_of_measure) : "–") },
            {
              key: "balance",
              label: "Balance",
              render: (l) => <span className={cn("font-bold", l.low_stock && "text-amber-600 dark:text-amber-300")}>{qty(l.closing, l.unit_of_measure)}</span>,
            },
            { key: "lastIn", label: "Last received", render: (l) => formatDate(l.last_received_on) },
            { key: "lastOut", label: "Last issued", render: (l) => formatDate(l.last_issued_on) },
            {
              key: "status",
              label: "",
              align: "right",
              render: (l) => (
                <div className="flex items-center justify-end gap-2">
                  {l.low_stock ? <StatusBadge variant="warning" label="Low stock" /> : <StatusBadge variant="success" label="OK" />}
                  {onRecord && (
                    <button type="button" title="Record for this unit" onClick={() => onRecord(l.unit_id, l.pol_product_id)} className="text-[#0A4D66] dark:text-[#7FD5FF]">
                      <Icon icon="mdi:plus-circle-outline" className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </SqPanel>
    </div>
  );
};

const LedgerTab = ({ options, onEdit }: { options: PolOptions; onEdit: (t: PolTransaction) => void }) => {
  const dispatch = useAppDispatch();
  const fieldClass = useFieldClass();
  const { has } = useSqPermissions();
  const [filters, setFilters] = useState({ unit_id: "", pol_product_id: "", type: "", from: "", to: "", q: "" });
  const [page, setPage] = useState(1);
  const setFilter = (k: keyof typeof filters, value: string) => {
    setFilters((p) => ({ ...p, [k]: value }));
    setPage(1);
  };
  const query = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ""));
  const { data, isFetching } = useGetPolTransactionsQuery({ ...query, page, per_page: 50 });
  const [remove] = useDeletePolTransactionMutation();
  const rows = data?.data ?? [];

  const del = async (t: PolTransaction) => {
    const what = t.type === "transfer_out" ? "this transfer (both units' entries)" : "this entry";
    if (!window.confirm(`Delete ${what}? Balances are recalculated.`)) return;
    try {
      await remove(t.id).unwrap();
      dispatch(showToast({ type: "success", message: "POL entry deleted." }));
    } catch (err) {
      dispatch(showToast({ type: "error", message: apiError(err, "Could not delete the entry.") }));
    }
  };

  const exportCsv = () =>
    downloadCsvFile(`pol-ledger-${localToday()}.csv`, [
      ["Date", "Unit", "Product", "Type", "Quantity", "Details", "Reference", "Collected by", "Operation", "Balance after", "Remarks", "Recorded by"],
      ...rows.map((t) => [
        t.transaction_date.slice(0, 10),
        t.unit?.name ?? "",
        t.product?.code ?? "",
        POL_TYPE_LABEL[t.type],
        String(t.quantity),
        counterpartText(t),
        t.reference ?? "",
        t.collected_by ?? "",
        t.operation?.name ?? "",
        t.balance_after != null ? String(t.balance_after) : "",
        t.remarks ?? "",
        t.recorder ? `${t.recorder.firstname} ${t.recorder.lastname}` : "",
      ]),
    ]);

  return (
    <SqPanel
      title="POL ledger"
      subtitle="Every receipt, issue, transfer and stock count, newest first, with the unit's balance after each entry."
      action={
        <SecondaryButton icon="mdi:file-delimited-outline" onClick={exportCsv} disabled={!rows.length}>
          Export CSV (this page)
        </SecondaryButton>
      }
    >
      <div className="grid grid-cols-2 md:grid-cols-6 gap-2 mb-4">
        <select value={filters.unit_id} onChange={(e) => setFilter("unit_id", e.target.value)} className={fieldClass}>
          <option value="">All units</option>
          {options.units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
        <select value={filters.pol_product_id} onChange={(e) => setFilter("pol_product_id", e.target.value)} className={fieldClass}>
          <option value="">All products</option>
          {options.products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code}
            </option>
          ))}
        </select>
        <select value={filters.type} onChange={(e) => setFilter("type", e.target.value)} className={fieldClass}>
          <option value="">All entries</option>
          {Object.entries(POL_TYPE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <input type="date" aria-label="From" value={filters.from} onChange={(e) => setFilter("from", e.target.value)} className={fieldClass} />
        <input type="date" aria-label="To" value={filters.to} onChange={(e) => setFilter("to", e.target.value)} className={fieldClass} />
        <input type="search" placeholder="Reference, source, remarks…" value={filters.q} onChange={(e) => setFilter("q", e.target.value)} className={fieldClass} />
      </div>

      <SqTable<PolTransaction>
        rows={rows}
        loading={isFetching && !data}
        rowKey={(t) => t.id}
        empty="No entries match."
        columns={[
          { key: "date", label: "Date", render: (t) => <span className="whitespace-nowrap">{formatDate(t.transaction_date)}</span> },
          { key: "unit", label: "Unit", render: (t) => t.unit?.name ?? "–" },
          { key: "product", label: "Product", render: (t) => t.product?.code ?? "–" },
          { key: "type", label: "Entry", render: (t) => <StatusBadge variant={POL_TYPE_TONE[t.type]} label={POL_TYPE_LABEL[t.type]} /> },
          {
            key: "qty",
            label: "Quantity",
            render: (t) => (
              <span className={cn("font-semibold whitespace-nowrap", t.quantity > 0 ? "text-emerald-600 dark:text-emerald-300" : "text-amber-600 dark:text-amber-300")}>
                {signedQty(t.quantity, t.product?.unit_of_measure)}
              </span>
            ),
          },
          {
            key: "details",
            label: "Details",
            render: (t) => (
              <div>
                <div>{counterpartText(t)}</div>
                <div className="text-[11px] opacity-60">{[t.reference, t.collected_by && `Collected by ${t.collected_by}`, t.operation?.name].filter(Boolean).join(" · ")}</div>
              </div>
            ),
          },
          { key: "balance", label: "Balance after", render: (t) => <span className="font-semibold">{qty(t.balance_after, t.product?.unit_of_measure)}</span> },
          {
            key: "actions",
            label: "",
            align: "right",
            render: (t) =>
              t.type === "transfer_in" ? (
                <span className="text-[10px] opacity-50" title="Edited by the sending unit">
                  via transfer
                </span>
              ) : (
                <div className="flex justify-end gap-2">
                  {has("pol-transactions.update") && (
                    <button type="button" title="Edit" onClick={() => onEdit(t)} className="text-slate-500 hover:text-[#0A4D66] dark:hover:text-[#7FD5FF]">
                      <Icon icon="mdi:pencil-outline" className="w-4 h-4" />
                    </button>
                  )}
                  {has("pol-transactions.delete") && (
                    <button type="button" title="Delete" onClick={() => del(t)} className="text-slate-500 hover:text-red-500">
                      <Icon icon="mdi:trash-can-outline" className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ),
          },
        ]}
      />

      {data && data.last_page > 1 && (
        <div className="flex items-center justify-end gap-2 mt-3 text-xs">
          <SecondaryButton disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </SecondaryButton>
          <span>
            Page {data.current_page} of {data.last_page} · {data.total} entries
          </span>
          <SecondaryButton disabled={page >= data.last_page} onClick={() => setPage((p) => p + 1)}>
            Next
          </SecondaryButton>
        </div>
      )}
    </SqPanel>
  );
};

const ReportTab = ({ options }: { options: PolOptions }) => {
  const fieldClass = useFieldClass();
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(localToday());
  const jet = options.products.find((p) => p.code === "JET-A1");
  const [productId, setProductId] = useState(jet ? String(jet.id) : "");
  const { data, isFetching } = useGetPolSummaryQuery({ from, to }, { skip: !from || !to || from > to });
  const lines = (data?.lines ?? []).filter((l) => !productId || String(l.pol_product_id) === productId);
  const product = options.products.find((p) => String(p.id) === productId);
  const total = (k: keyof PolSummaryLine) => lines.reduce((sum, l) => sum + (l[k] as number), 0);
  const uom = product?.unit_of_measure;

  const exportCsv = () =>
    downloadCsvFile(`pol-report-${from}-to-${to}.csv`, [
      ["Unit", "Product", "Opening", "Received", "Transferred in", "Issued / used", "Transferred out", "Stock count adjustments", "Closing"],
      ...lines.map((l) => [
        l.unit ?? "",
        l.product_code,
        String(l.opening),
        String(l.received),
        String(l.transferred_in),
        String(l.issued),
        String(l.transferred_out),
        String(l.adjustments),
        String(l.closing),
      ]),
    ]);

  return (
    <SqPanel
      title="Period report"
      subtitle="Opening balance, what came in, what was used and the closing balance for each unit over the period."
      action={
        <SecondaryButton icon="mdi:file-delimited-outline" onClick={exportCsv} disabled={!lines.length}>
          Export CSV
        </SecondaryButton>
      }
    >
      <div className="flex flex-wrap gap-2 mb-4 text-xs items-center">
        <span>From</span>
        <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={cn(fieldClass, "w-auto")} />
        <span>to</span>
        <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={cn(fieldClass, "w-auto")} />
        <select value={productId} onChange={(e) => setProductId(e.target.value)} className={cn(fieldClass, "w-auto")}>
          <option value="">All products</option>
          {options.products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code}
            </option>
          ))}
        </select>
      </div>

      <SqTable<PolSummaryLine>
        rows={lines}
        loading={isFetching && !data}
        rowKey={(l) => `${l.unit_id}-${l.pol_product_id}`}
        empty="No POL held or moved in this period."
        columns={[
          { key: "unit", label: "Unit", render: (l) => <span className="font-semibold">{l.unit ?? "–"}</span> },
          ...(productId ? [] : [{ key: "product", label: "Product", render: (l: PolSummaryLine) => l.product_code }]),
          { key: "opening", label: "Opening", render: (l) => qty(l.opening, l.unit_of_measure) },
          { key: "received", label: "Received", render: (l) => qty(l.received, l.unit_of_measure) },
          { key: "transferred_in", label: "Transfers in", render: (l) => qty(l.transferred_in, l.unit_of_measure) },
          { key: "issued", label: "Issued / used", render: (l) => qty(l.issued, l.unit_of_measure) },
          { key: "transferred_out", label: "Transfers out", render: (l) => qty(l.transferred_out, l.unit_of_measure) },
          { key: "adjustments", label: "Count adj.", render: (l) => (l.adjustments ? signedQty(l.adjustments, l.unit_of_measure) : "–") },
          { key: "closing", label: "Closing", align: "right", render: (l) => <span className="font-bold">{qty(l.closing, l.unit_of_measure)}</span> },
        ]}
        // Totals only add up within one product.
        footer={
          productId && lines.length > 1
            ? {
                unit: "All units",
                opening: qty(total("opening"), uom),
                received: qty(total("received"), uom),
                transferred_in: qty(total("transferred_in"), uom),
                issued: qty(total("issued"), uom),
                transferred_out: qty(total("transferred_out"), uom),
                adjustments: signedQty(total("adjustments"), uom),
                closing: qty(total("closing"), uom),
              }
            : undefined
        }
      />
    </SqPanel>
  );
};
