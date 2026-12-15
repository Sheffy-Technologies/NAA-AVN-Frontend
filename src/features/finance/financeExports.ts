import { PAYMENT_STATUS_LABEL, type FinanceBudget, type FinanceExpense } from "./api";
import type { FinanceExport } from "./financeExport";

/** What the export files show as the currency: the code, else the symbol. */
const currencyOf = (budget?: FinanceBudget | null) => budget?.currency?.code || budget?.currency?.symbol || "";

const num = (value: unknown) => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};

const day = (value?: string | null) => (value ? value.slice(0, 10) : "");

const stamp = () => new Date().toISOString().slice(0, 10);

/**
 * The expenses list: each expense with its amounts, payment status and the
 * paid / unpaid split, then TOTAL rows (one per currency).
 */
export const expenseExport = (expenses: FinanceExpense[], subtitle?: string): FinanceExport<FinanceExpense> => ({
  title: "Expenses",
  subtitle,
  fileName: `expenses-${stamp()}`,
  rows: [...expenses].sort((a, b) => (a.date || a.created_at).localeCompare(b.date || b.created_at) || a.id - b.id),
  columns: [
    { header: "Expense ID", value: (e) => `EXP-${String(e.id).padStart(5, "0")}`, width: 12 },
    { header: "Date", value: (e) => day(e.date || e.created_at), width: 12 },
    { header: "Item Description", value: (e) => e.part_name, width: 30 },
    { header: "Part Number", value: (e) => e.part_number, width: 18 },
    { header: "Account", value: (e) => e.budget?.name, width: 22 },
    { header: "Expense Type", value: (e) => e.expense_type?.name, width: 16 },
    { header: "Category", value: (e) => e.expense_category?.name, width: 16 },
    { header: "Aircraft/Asset", value: (e) => e.asset?.name, width: 16 },
    { header: "Unit", value: (e) => e.unit?.name, width: 16 },
    { header: "Work Order / Remark", value: (e) => e.work_order, width: 22 },
    { header: "Qty", value: (e) => num(e.quantity), kind: "integer", total: true, width: 8 },
    { header: "Currency", value: (e) => currencyOf(e.budget), kind: "currency", width: 10 },
    { header: "Unit Cost", value: (e) => num(e.unit_cost), kind: "money" },
    { header: "Total Cost", value: (e) => num(e.total_cost), kind: "money", total: true },
    { header: "Payment", value: (e) => (e.payment_status ? PAYMENT_STATUS_LABEL[e.payment_status] : "Not recorded"), width: 13 },
    { header: "Date Paid", value: (e) => day(e.paid_at), width: 12 },
    { header: "Paid", value: (e) => (e.payment_status === "paid" ? num(e.total_cost) : null), kind: "money", total: true },
    { header: "Unpaid", value: (e) => (e.payment_status === "unpaid" ? num(e.total_cost) : null), kind: "money", total: true },
  ],
});

type AccountRow = FinanceBudget & { paid: number; unpaid: number };

/**
 * The accounts list with their figures: opening balance + income received =
 * allocated; allocated − spent = available. Spent is split into paid and
 * unpaid from the accounts' expenses (older expenses with no payment status
 * count in neither).
 */
export const accountExport = (
  budgets: FinanceBudget[],
  expenses: FinanceExpense[],
  subtitle?: string,
): FinanceExport<AccountRow> => {
  const split = new Map<number, { paid: number; unpaid: number }>();
  expenses.forEach((e) => {
    const entry = split.get(e.budget_id) ?? { paid: 0, unpaid: 0 };
    if (e.payment_status === "paid") entry.paid += num(e.total_cost);
    if (e.payment_status === "unpaid") entry.unpaid += num(e.total_cost);
    split.set(e.budget_id, entry);
  });

  const allocated = (b: FinanceBudget) => num(b.amount) + num(b.total_income);

  return {
    title: "Accounts",
    subtitle,
    fileName: `accounts-${stamp()}`,
    rows: budgets.map((b) => ({ ...b, ...(split.get(b.id) ?? { paid: 0, unpaid: 0 }) })),
    columns: [
      { header: "Account", value: (b) => b.name, width: 26 },
      { header: "Category", value: (b) => b.budget_category?.name ?? b.expense_category?.name, width: 18 },
      { header: "Unit", value: (b) => b.unit?.name, width: 18 },
      { header: "Aircraft/Asset", value: (b) => b.asset?.name, width: 16 },
      { header: "Start", value: (b) => day(b.start_date), width: 12 },
      { header: "End", value: (b) => day(b.end_date), width: 12 },
      { header: "Currency", value: (b) => currencyOf(b), kind: "currency", width: 10 },
      { header: "Opening Balance", value: (b) => num(b.amount), kind: "money", total: true },
      { header: "Income Received", value: (b) => num(b.total_income), kind: "money", total: true },
      { header: "Allocated", value: allocated, kind: "money", total: true },
      { header: "Spent", value: (b) => num(b.total_expense), kind: "money", total: true },
      { header: "Paid", value: (b) => b.paid, kind: "money", total: true },
      { header: "Unpaid", value: (b) => b.unpaid, kind: "money", total: true },
      { header: "Available", value: (b) => allocated(b) - num(b.total_expense), kind: "money", total: true },
    ],
  };
};
