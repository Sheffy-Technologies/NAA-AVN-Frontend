import type { CellValue, Workbook, Worksheet } from "exceljs";
import type { FinanceImportRow, FinanceImportTemplate } from "./api";

/**
 * The Excel side of the finance imports. The backend (FinanceImport.php) says
 * which columns and ID lists there are; this builds the sample workbook from
 * that and reads a filled-in one back.
 */

/** Rows of the sample that get dropdowns and formats (more can still be typed). */
const PREPARED_ROWS = 500;
const INSTRUCTIONS_SHEET = "Instructions";

const columnLetter = (index: number): string => {
  let n = index + 1;
  let letters = "";
  while (n > 0) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
};

const styleHeader = (ws: Worksheet, isRequired?: (column: number) => boolean) => {
  ws.getRow(1).eachCell((cell, column) => {
    const strong = isRequired ? isRequired(column) : true;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: strong ? "FF0A4D66" : "FF64748B" },
    };
  });
  ws.views = [{ state: "frozen", ySplit: 1 }];
};

const newWorkbook = async (): Promise<Workbook> => {
  const { default: ExcelJS } = await import("exceljs");
  return new ExcelJS.Workbook();
};

export const buildImportSample = async (template: FinanceImportTemplate) => {
  const workbook = await newWorkbook();
  const { columns, lookups } = template;

  // Sheet 1: the one to fill in. Headers are the column names the API saves.
  const data = workbook.addWorksheet(template.sheet);
  data.columns = columns.map((c) => ({
    header: c.key,
    key: c.key,
    width: c.lookup ? 34 : Math.max(18, c.key.length + 4),
  }));
  styleHeader(data, (column) => columns[column - 1].required);

  columns.forEach((column, index) => {
    const letter = columnLetter(index);
    const lookup = lookups.find((l) => l.key === column.lookup);

    data.getCell(`${letter}1`).note =
      `${column.required ? "Required" : "Optional"}. ${column.help}` +
      (lookup ? ` Choose from the list, or type an ID from the "${lookup.sheet}" sheet.` : "");

    for (let row = 2; row <= PREPARED_ROWS + 1; row += 1) {
      const cell = data.getCell(`${letter}${row}`);
      if (column.type === "text") cell.numFmt = "@"; // keeps leading zeros
      if (column.type === "date") cell.numFmt = "yyyy-mm-dd";
      if (column.type === "number") cell.numFmt = "#,##0.00";
      if (lookup && lookup.rows.length > 0) {
        cell.dataValidation = {
          type: "list",
          allowBlank: true,
          // Plain IDs may be typed too; the API checks them.
          showErrorMessage: false,
          formulae: [`'${lookup.sheet}'!$C$2:$C$${lookup.rows.length + 1}`],
        };
      }
    }
  });

  const help = workbook.addWorksheet(INSTRUCTIONS_SHEET);
  help.columns = [
    { header: "Column", width: 24 },
    { header: "Required", width: 12 },
    { header: "What to enter", width: 70 },
    { header: "Example", width: 34 },
  ];
  styleHeader(help);
  columns.forEach((column) => {
    const lookup = lookups.find((l) => l.key === column.lookup);
    help.addRow([
      column.key,
      column.required ? "Yes" : "No",
      column.help +
        (lookup ? ` Choose from the list, or type an ID from the "${lookup.sheet}" sheet.` : "") +
        (column.type === "date" ? " Format: YYYY-MM-DD." : ""),
      lookup ? (lookup.rows[0]?.value ?? "") : (column.example ?? ""),
    ]);
  });
  help.addRow([]);
  [
    `Fill in the "${template.sheet}" sheet, one record per row, starting from row 2.`,
    "Don't rename or remove the column headings. Dark blue headings are required.",
    `Up to ${template.max_rows.toLocaleString()} rows per file.`,
  ].forEach((text) => help.addRow([text]));

  // One sheet of IDs per foreign key.
  lookups.forEach((lookup) => {
    const ws = workbook.addWorksheet(lookup.sheet);
    const details = Object.keys(lookup.rows[0]?.details ?? {});
    ws.columns = [
      { header: "ID", width: 10 },
      { header: "Name", width: 40 },
      { header: "Value for the list", width: 46 },
      ...details.map((header) => ({ header, width: 20 })),
    ];
    styleHeader(ws);
    lookup.rows.forEach((row) =>
      ws.addRow([row.id, row.name, row.value, ...details.map((d) => row.details[d] ?? "")]),
    );
  });

  return workbook.xlsx.writeBuffer();
};

const cellText = (value: CellValue): string => {
  if (value === null || value === undefined) return "";
  // Excel dates have no time zone; ExcelJS reads them as UTC.
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  }
  if (typeof value === "object") {
    if ("richText" in value) return value.richText.map((part) => part.text).join("").trim();
    if ("error" in value) return String(value.error);
    if ("formula" in value || "sharedFormula" in value) return cellText(value.result as CellValue);
    if ("text" in value) return cellText(value.text as CellValue);
    return "";
  }
  return String(value).trim();
};

/** Reads a filled-in sample. Throws an Error fit to show when the file isn't one. */
export const readImportFile = async (
  buffer: ArrayBuffer,
  template: FinanceImportTemplate,
): Promise<FinanceImportRow[]> => {
  const workbook = await newWorkbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw new Error("This file could not be read. Save it as an Excel workbook (.xlsx) and try again.");
  }

  const ws = workbook.getWorksheet(template.sheet) ?? workbook.worksheets[0];
  if (!ws) throw new Error("The file is empty.");

  const keyByColumn = new Map<number, string>();
  const unknown: string[] = [];
  ws.getRow(1).eachCell((cell, column) => {
    const header = cellText(cell.value);
    const match = template.columns.find((c) => c.key === header.toLowerCase());
    if (match) keyByColumn.set(column, match.key);
    else if (header) unknown.push(header);
  });

  const found = new Set(keyByColumn.values());
  const missing = template.columns.filter((c) => c.required && !found.has(c.key));
  if (missing.length > 0) {
    throw new Error(
      `The "${ws.name}" sheet is missing: ${missing.map((c) => c.key).join(", ")}. Make sure this is the right sample file.`,
    );
  }
  if (unknown.length > 0) {
    throw new Error(`These columns are not recognised: ${unknown.join(", ")}. Rename or remove them.`);
  }

  const rows: FinanceImportRow[] = [];
  ws.eachRow((row, number) => {
    if (number === 1) return;
    const values: Record<string, string> = {};
    keyByColumn.forEach((key, column) => {
      values[key] = cellText(row.getCell(column).value);
    });
    if (Object.values(values).some(Boolean)) rows.push({ row: number, values });
  });

  if (rows.length === 0) throw new Error(`There are no rows filled in on the "${ws.name}" sheet.`);
  if (rows.length > template.max_rows) {
    throw new Error(
      `The file has ${rows.length.toLocaleString()} rows. Split it into files of up to ${template.max_rows.toLocaleString()}.`,
    );
  }
  return rows;
};
