import { downloadListPdf } from "@/shared/documents/listPdf";
import { sanitizeDocumentFileName, saveBlob } from "@/shared/documents/naavnDocument";

/**
 * Exports of the finance lists (expenses, accounts) with their amounts and
 * TOTAL rows, as Excel, CSV or a NAAVN PDF.
 *
 * Accounts may be in different currencies, so amounts are never added
 * across currencies: with more than one currency in the list there is one
 * TOTAL row per currency.
 */

export type FinanceExportFormat = "xlsx" | "csv" | "pdf";

export type FinanceExportColumn<T> = {
  header: string;
  value: (row: T) => string | number | null | undefined;
  /** `currency` marks the column TOTAL rows are grouped by. */
  kind?: "text" | "integer" | "money" | "currency";
  /** Added up on the TOTAL rows. */
  total?: boolean;
  /** Excel width in characters. */
  width?: number;
};

export type FinanceExport<T> = {
  /** e.g. "EXPENSES". */
  title: string;
  /** e.g. the filters applied. */
  subtitle?: string;
  fileName: string;
  columns: Array<FinanceExportColumn<T>>;
  rows: T[];
};

type Cell = string | number | null;

const SERIAL_HEADER = "S/No";

const asNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
};

const money = (value: number) =>
  value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The table as plain values, plus one TOTAL row per currency. */
export const buildFinanceTable = <T>(spec: FinanceExport<T>) => {
  const columns = spec.columns;
  const currencyIndex = columns.findIndex((c) => c.kind === "currency");
  const body: Cell[][] = spec.rows.map((row) =>
    columns.map((column) => {
      const raw = column.value(row);
      if (column.kind === "money" || column.kind === "integer") return asNumber(raw);
      return raw === null || raw === undefined ? null : String(raw);
    }),
  );

  const currencies =
    currencyIndex >= 0 ? [...new Set(body.map((r) => String(r[currencyIndex] ?? "")))] : [""];
  const totals = currencies.map((currency) => {
    const rows = currencyIndex >= 0 ? body.filter((r) => String(r[currencyIndex] ?? "") === currency) : body;
    const label = currencies.length > 1 ? `TOTAL (${currency || "no currency"})` : "TOTAL";
    return {
      currency,
      cells: columns.map((column, c): Cell => {
        if (c === 0) return label;
        if (c === currencyIndex) return currency || null;
        if (!column.total) return null;
        return rows.reduce((sum, r) => sum + (typeof r[c] === "number" ? (r[c] as number) : 0), 0);
      }),
    };
  });

  return { columns, body, totals, currencyIndex };
};

const displayCell = <T>(column: FinanceExportColumn<T>, value: Cell): string => {
  if (value === null) return "";
  if (typeof value === "number") return column.kind === "money" ? money(value) : value.toLocaleString("en-GB");
  return value;
};

/** CSV keeps amounts as plain numbers (2 decimals), so the file can be re-used in a spreadsheet. */
export const buildFinanceCsv = <T>(spec: FinanceExport<T>): string => {
  const { columns, body, totals } = buildFinanceTable(spec);
  const csvValue = (column: FinanceExportColumn<T>, value: Cell) =>
    value === null ? "" : typeof value === "number" && column.kind === "money" ? value.toFixed(2) : String(value);
  const quote = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

  const lines = [
    [SERIAL_HEADER, ...columns.map((c) => c.header)],
    ...body.map((row, i) => [String(i + 1), ...row.map((v, c) => csvValue(columns[c], v))]),
    ...totals.map((t) => ["", ...t.cells.map((v, c) => csvValue(columns[c], v))]),
  ];
  return `\uFEFF${lines.map((line) => line.map(quote).join(",")).join("\r\n")}\r\n`;
};

const excelColumn = (index: number) => {
  let n = index + 1;
  let letters = "";
  while (n > 0) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
};

export const buildFinanceWorkbook = async <T>(spec: FinanceExport<T>) => {
  const { default: ExcelJS } = await import("exceljs");
  const { columns, body, totals, currencyIndex } = buildFinanceTable(spec);
  const workbook = new ExcelJS.Workbook();
  const ws = workbook.addWorksheet(spec.title.slice(0, 31), {
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    headerFooter: { oddHeader: "&C&BRESTRICTED", oddFooter: "&CRESTRICTED&RPage &P of &N" },
  });

  const width = columns.length + 1;
  ws.columns = [
    { width: 6 },
    ...columns.map((c) => ({ width: c.width ?? (c.kind === "money" ? 18 : Math.max(10, c.header.length + 2)) })),
  ];

  const titleRow = (text: string, size: number) => {
    const row = ws.addRow([text]);
    ws.mergeCells(row.number, 1, row.number, width);
    row.getCell(1).font = { bold: true, size };
    row.getCell(1).alignment = { horizontal: "center" };
  };
  titleRow("NIGERIAN ARMY AVIATION", 14);
  titleRow(spec.title.toUpperCase(), 12);
  if (spec.subtitle) titleRow(spec.subtitle, 10);
  ws.addRow([]);

  const thin = { style: "thin" as const };
  const border = { top: thin, left: thin, bottom: thin, right: thin };

  const header = ws.addRow([SERIAL_HEADER, ...columns.map((c) => c.header)]);
  header.eachCell((cell) => {
    cell.font = { bold: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFBFBFBF" } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = border;
  });
  ws.views = [{ state: "frozen", ySplit: header.number }];

  const styleRow = (row: ReturnType<typeof ws.addRow>) => {
    for (let c = 1; c <= width; c += 1) {
      const cell = row.getCell(c);
      const column = columns[c - 2];
      cell.border = border;
      cell.alignment = { vertical: "top", wrapText: true };
      if (column?.kind === "money") cell.numFmt = "#,##0.00";
      if (column?.kind === "integer") cell.numFmt = "#,##0";
    }
  };

  const firstData = header.number + 1;
  body.forEach((cells, i) => styleRow(ws.addRow([i + 1, ...cells])));
  const lastData = header.number + body.length;

  totals.forEach((total) => {
    const row = ws.addRow([
      null,
      ...total.cells.map((value, c) => {
        if (typeof value !== "number" || body.length === 0) return value;
        // A formula, so the total follows edits made in Excel; `result` is shown until it recalculates.
        const range = `${excelColumn(c + 1)}${firstData}:${excelColumn(c + 1)}${lastData}`;
        if (currencyIndex < 0 || totals.length === 1) return { formula: `SUM(${range})`, result: value };
        const by = `${excelColumn(currencyIndex + 1)}${firstData}:${excelColumn(currencyIndex + 1)}${lastData}`;
        return { formula: `SUMIF(${by},"${total.currency.replace(/"/g, '""')}",${range})`, result: value };
      }),
    ]);
    styleRow(row);
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = { bold: true };
      cell.border = { ...border, top: { style: "medium" }, bottom: { style: "double" } };
    });
  });

  ws.addRow([]);
  const stamp = ws.addRow([`Generated ${new Date().toLocaleString("en-GB")}`]);
  ws.mergeCells(stamp.number, 1, stamp.number, width);
  stamp.getCell(1).font = { italic: true, size: 8 };

  return workbook.xlsx.writeBuffer();
};

export const exportFinanceList = async <T>(format: FinanceExportFormat, spec: FinanceExport<T>) => {
  const fileName = sanitizeDocumentFileName(spec.fileName);

  if (format === "csv") {
    saveBlob(new Blob([buildFinanceCsv(spec)], { type: "text/csv;charset=utf-8" }), `${fileName}.csv`);
    return;
  }

  if (format === "xlsx") {
    const buffer = await buildFinanceWorkbook(spec);
    saveBlob(
      new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
      `${fileName}.xlsx`,
    );
    return;
  }

  const { columns, body, totals } = buildFinanceTable(spec);
  await downloadListPdf({
    title: spec.title.toUpperCase(),
    subtitle: spec.subtitle,
    fileName,
    headers: [SERIAL_HEADER, ...columns.map((c) => c.header)],
    rows: [
      ...body.map((row, i) => [String(i + 1), ...row.map((v, c) => displayCell(columns[c], v))]),
      ...totals.map((t) => ["", ...t.cells.map((v, c) => displayCell(columns[c], v))]),
    ],
  });
};
