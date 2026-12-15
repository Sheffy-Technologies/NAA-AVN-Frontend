// @vitest-environment node
import ExcelJS from "exceljs";
import { buildFinanceCsv, buildFinanceTable, buildFinanceWorkbook, type FinanceExport } from "../features/finance/financeExport";
import { accountExport, expenseExport } from "../features/finance/financeExports";
import type { FinanceBudget, FinanceExpense } from "../features/finance/api";

const budget = (id: number, code: string, extra: Partial<FinanceBudget> = {}) =>
  ({ id, name: `Account ${id}`, amount: 1000, total_income: "500", total_expense: "300", currency: { code }, ...extra }) as unknown as FinanceBudget;

const expense = (id: number, account: FinanceBudget, total: number, status: FinanceExpense["payment_status"]) =>
  ({
    id,
    budget_id: account.id,
    budget: account,
    part_name: `Item ${id}`,
    part_number: "PN",
    quantity: 2,
    unit_cost: total / 2,
    total_cost: total,
    payment_status: status,
    paid_at: status === "paid" ? "2026-12-01" : null,
    date: `2026-12-0${id}`,
    created_at: "2026-12-01T00:00:00Z",
  }) as unknown as FinanceExpense;

const column = <T,>(spec: FinanceExport<T>, header: string) => spec.columns.findIndex((c) => c.header === header);

describe("finance exports", () => {
  it("splits expense totals into paid and unpaid, and totals them", () => {
    const ngn = budget(1, "NGN");
    const spec = expenseExport([expense(1, ngn, 1533022.16, "paid"), expense(2, ngn, 669832.91, "unpaid"), expense(3, ngn, 100, null)]);
    const { body, totals } = buildFinanceTable(spec);
    const paid = column(spec, "Paid");
    const unpaid = column(spec, "Unpaid");

    expect(body.map((r) => [r[paid], r[unpaid]])).toEqual([[1533022.16, null], [null, 669832.91], [null, null]]);
    expect(totals).toHaveLength(1);
    expect(totals[0].cells[0]).toBe("TOTAL");
    expect(totals[0].cells[column(spec, "Total Cost")]).toBeCloseTo(2202955.07, 2);
    expect(totals[0].cells[paid]).toBeCloseTo(1533022.16, 2);
    expect(totals[0].cells[unpaid]).toBeCloseTo(669832.91, 2);
    expect(totals[0].cells[column(spec, "Qty")]).toBe(6);
  });

  it("never adds amounts across currencies", () => {
    const spec = expenseExport([expense(1, budget(1, "NGN"), 100, "paid"), expense(2, budget(2, "USD"), 7, "unpaid")]);
    const { totals } = buildFinanceTable(spec);
    const total = column(spec, "Total Cost");

    expect(totals.map((t) => [t.cells[0], t.cells[total]])).toEqual([["TOTAL (NGN)", 100], ["TOTAL (USD)", 7]]);
  });

  it("gives each account its figures and the paid / unpaid split of its expenses", () => {
    const a = budget(1, "NGN");
    const spec = accountExport([a], [expense(1, a, 200, "paid"), expense(2, a, 100, "unpaid")]);
    const { body } = buildFinanceTable(spec);
    const at = (h: string) => body[0][column(spec, h)];

    expect([at("Opening Balance"), at("Income Received"), at("Allocated"), at("Spent"), at("Paid"), at("Unpaid"), at("Available")])
      .toEqual([1000, 500, 1500, 300, 200, 100, 1200]);
  });

  it("writes amounts to CSV as plain numbers with a TOTAL row", () => {
    const csv = buildFinanceCsv(expenseExport([expense(1, budget(1, "NGN"), 2500.5, "paid")]));
    const lines = csv.replace(/^\uFEFF/, "").trim().split("\r\n");

    expect(lines[0].startsWith("S/No,Expense ID,Date,Item Description")).toBe(true);
    expect(lines[1]).toContain(",NGN,1250.25,2500.50,Paid,2026-12-01,2500.50,");
    expect(lines[2].split(",")[1]).toBe("TOTAL");
  });

  it("writes an Excel sheet with money formats and TOTAL formulas per currency", async () => {
    const spec = expenseExport([expense(1, budget(1, "NGN"), 100, "paid"), expense(2, budget(2, "USD"), 7, "unpaid")]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await buildFinanceWorkbook(spec));
    const ws = wb.worksheets[0];

    const header = ws.getRow(4);
    expect(header.getCell(1).value).toBe("S/No");
    const totalCol = (header.values as string[]).indexOf("Total Cost");
    const currencyCol = (header.values as string[]).indexOf("Currency");
    const letter = (n: number) => String.fromCharCode(64 + n);

    expect(ws.getRow(5).getCell(totalCol).value).toBe(100);
    expect(ws.getRow(5).getCell(totalCol).numFmt).toBe("#,##0.00");
    expect(ws.getRow(7).getCell(2).value).toBe("TOTAL (NGN)");
    expect(ws.getRow(7).getCell(totalCol).value).toEqual({
      formula: `SUMIF(${letter(currencyCol)}5:${letter(currencyCol)}6,"NGN",${letter(totalCol)}5:${letter(totalCol)}6)`,
      result: 100,
    });
  });
});
