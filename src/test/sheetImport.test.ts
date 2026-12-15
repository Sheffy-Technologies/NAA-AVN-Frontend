// @vitest-environment node
import ExcelJS from "exceljs";
import { buildCsvSample, buildImportSample, readCsvImportFile, readImportFile } from "../shared/imports/sheetImport";
import type { SheetImportTemplate } from "../shared/imports/sheetImport";

const column = (key: string, rest: Partial<SheetImportTemplate["columns"][number]> = {}) => ({
  key, label: key, required: true, type: "text" as const, help: "Help.", example: null, lookup: null, ...rest,
});

const template: SheetImportTemplate = {
  type: "budget-incomes",
  sheet: "Budget incomes",
  max_rows: 1000,
  columns: [
    column("budget_id", { type: "lookup", lookup: "budgets" }),
    column("source"),
    column("amount", { type: "number" }),
    column("received_at", { type: "date" }),
    column("reference", { required: false }),
  ],
  lookups: [
    {
      key: "budgets",
      sheet: "Accounts (budget_id)",
      rows: [
        { id: 3, name: "Ops 2026", value: "3 - Ops 2026", details: { Currency: "NGN" } },
        { id: 9, name: "=SUM(1)", value: "9 - =SUM(1)", details: { Currency: null } },
      ],
    },
  ],
};

const open = async (buffer: ExcelJS.Buffer) => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  return wb;
};
const read = async (wb: ExcelJS.Workbook) =>
  readImportFile((await wb.xlsx.writeBuffer()) as unknown as ArrayBuffer, template);

describe("import workbook", () => {
  it("has the column names, a dropdown and a sheet of IDs", async () => {
    const wb = await open(await buildImportSample(template));
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Budget incomes", "Instructions", "Accounts (budget_id)"]);

    const data = wb.getWorksheet("Budget incomes")!;
    expect((data.getRow(1).values as string[]).slice(1)).toEqual(template.columns.map((c) => c.key));
    expect(data.getCell("A2").dataValidation.formulae).toEqual(["'Accounts (budget_id)'!$C$2:$C$3"]);

    const ids = wb.getWorksheet("Accounts (budget_id)")!;
    expect((ids.getRow(2).values as unknown[]).slice(1)).toEqual([3, "Ops 2026", "3 - Ops 2026", "NGN"]);
    expect(ids.getCell("B3").value).toBe("=SUM(1)");
  });

  it("reads a filled-in sample back, keeping row numbers and dates", async () => {
    const wb = await open(await buildImportSample(template));
    const data = wb.getWorksheet("Budget incomes")!;
    data.getRow(2).values = ["3 - Ops 2026", "Army HQ", 5000, new Date(Date.UTC(2026, 11, 1)), "00123"];
    data.getRow(5).values = [9, "Grant", { formula: "2*50", result: 100 }, "2026-12-02"];

    expect(await read(wb)).toEqual([
      { row: 2, values: { budget_id: "3 - Ops 2026", source: "Army HQ", amount: "5000", received_at: "2026-12-01", reference: "00123" } },
      { row: 5, values: { budget_id: "9", source: "Grant", amount: "100", received_at: "2026-12-02", reference: "" } },
    ]);
  });

  it("refuses an empty sample, missing columns and columns it would drop", async () => {
    const wb = await open(await buildImportSample(template));
    await expect(read(wb)).rejects.toThrow("no rows filled in");

    const data = wb.getWorksheet("Budget incomes")!;
    data.getCell("F1").value = "Bank";
    await expect(read(wb)).rejects.toThrow("not recognised: Bank");
    data.getCell("A1").value = "Account";
    await expect(read(wb)).rejects.toThrow("missing: budget_id");
  });

  it("adds a dropdown for a column with fixed options", async () => {
    const withOptions: SheetImportTemplate = {
      ...template,
      columns: [...template.columns, column("store", { required: false, options: ["bonded", "others"] })],
    };
    const wb = await open(await buildImportSample(withOptions));
    expect(wb.getWorksheet("Budget incomes")!.getCell("F2").dataValidation.formulae).toEqual(['"bonded,others"']);
  });

  it("reads a CSV file as typed, with quoted cells and row numbers", async () => {
    expect(buildCsvSample(template)).toBe("\uFEFFbudget_id,source,amount,received_at,reference\r\n");

    const csv =
      "\uFEFFbudget_id,source,amount,received_at,reference\r\n" +
      '3 - Ops 2026,"Army HQ, Abuja","2,500.50",2026-12-01,00123\r\n' +
      ",,,,\r\n" +
      "Ops 2026,Grant,100,2026-12-02,\r\n";

    expect(await readCsvImportFile(csv, template)).toEqual([
      { row: 2, values: { budget_id: "3 - Ops 2026", source: "Army HQ, Abuja", amount: "2,500.50", received_at: "2026-12-01", reference: "00123" } },
      { row: 4, values: { budget_id: "Ops 2026", source: "Grant", amount: "100", received_at: "2026-12-02", reference: "" } },
    ]);

    await expect(readCsvImportFile("source,amount\r\n", template)).rejects.toThrow("missing: budget_id");
  });
});
