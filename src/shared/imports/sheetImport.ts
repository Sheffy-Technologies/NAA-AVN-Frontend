import type { CellValue, Workbook, Worksheet } from "exceljs";

/**
 * The spreadsheet side of the server-checked imports (finance records,
 * inventory, issue vouchers). The backend (SheetImport.php) says which
 * columns and ID lists there are; this builds the sample from that and reads
 * a filled-in Excel or CSV file back. The server checks every row.
 */

/** Columns and ID lists of an import, from the backend's SheetImport::template(). */
export type SheetImportTemplate = {
  type: string;
  /** Name of the sheet to fill in. */
  sheet: string;
  max_rows: number;
  /** Extra lines for the Instructions sheet. */
  notes?: string[];
  columns: Array<{
    key: string;
    label: string;
    required: boolean;
    type: "text" | "number" | "integer" | "date" | "lookup";
    help: string;
    example: string | null;
    /** For a foreign key: the `key` of its entry in `lookups`. */
    lookup: string | null;
    /** For a column with a fixed list of values. */
    options?: string[] | null;
  }>;
  lookups: Array<{
    key: string;
    sheet: string;
    rows: Array<{
      id: number;
      name: string;
      /** "ID - Name", as offered by the dropdown. */
      value: string;
      details: Record<string, string | null>;
    }>;
  }>;
};

export type SheetImportRow = {
  /** Row number in the sheet, so errors can point to it. */
  row: number;
  values: Record<string, string>;
};

export type SheetImportRowError = {
  row: number;
  column: string;
  message: string;
};

/** What the server answers to a dry run or an import. */
export type SheetImportResult = { valid: number; imported: number; summary?: string };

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

const columnHelp = (
  column: SheetImportTemplate["columns"][number],
  lookup: SheetImportTemplate["lookups"][number] | undefined,
) =>
  column.help +
  (lookup ? ` Choose from the list, or type an ID from the "${lookup.sheet}" sheet.` : "") +
  (column.options?.length ? ` One of: ${column.options.join(", ")}.` : "") +
  (column.type === "date" ? " Format: YYYY-MM-DD." : "");

export const buildImportSample = async (template: SheetImportTemplate) => {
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

    data.getCell(`${letter}1`).note = `${column.required ? "Required" : "Optional"}. ${columnHelp(column, lookup)}`;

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
      } else if (column.options?.length) {
        cell.dataValidation = {
          type: "list",
          allowBlank: true,
          showErrorMessage: true,
          formulae: [`"${column.options.join(",")}"`],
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
      columnHelp(column, lookup),
      lookup ? (lookup.rows[0]?.value ?? "") : (column.example ?? ""),
    ]);
  });
  help.addRow([]);
  [
    `Fill in the "${template.sheet}" sheet, one record per row, starting from row 2.`,
    "Don't rename or remove the column headings. Dark blue headings are required.",
    `Up to ${template.max_rows.toLocaleString()} rows per file. Nothing is saved unless every row is correct.`,
    ...(template.notes ?? []),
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

const csvCell = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

/**
 * The CSV sample: the column headings only. ID columns take the ID, the
 * "ID - Name" value or the exact name, as in the Excel sample.
 */
export const buildCsvSample = (template: SheetImportTemplate): string =>
  `\uFEFF${template.columns.map((c) => csvCell(c.key)).join(",")}\r\n`;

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

/** Turns header + rows of text into import rows. Throws an Error fit to show. */
const toImportRows = (
  sheetName: string,
  header: string[],
  body: Array<{ number: number; cells: string[] }>,
  template: SheetImportTemplate,
): SheetImportRow[] => {
  const keyByColumn = new Map<number, string>();
  const unknown: string[] = [];
  header.forEach((raw, column) => {
    const text = raw.replace(/^\uFEFF/, "").trim();
    const match = template.columns.find((c) => c.key === text.toLowerCase());
    if (match) keyByColumn.set(column, match.key);
    else if (text) unknown.push(text);
  });

  const found = new Set(keyByColumn.values());
  const missing = template.columns.filter((c) => c.required && !found.has(c.key));
  if (missing.length > 0) {
    throw new Error(
      `The "${sheetName}" sheet is missing: ${missing.map((c) => c.key).join(", ")}. Make sure this is the right sample file.`,
    );
  }
  if (unknown.length > 0) {
    throw new Error(`These columns are not recognised: ${unknown.join(", ")}. Rename or remove them.`);
  }

  const rows: SheetImportRow[] = [];
  body.forEach(({ number, cells }) => {
    const values: Record<string, string> = {};
    keyByColumn.forEach((key, column) => {
      values[key] = (cells[column] ?? "").trim();
    });
    if (Object.values(values).some(Boolean)) rows.push({ row: number, values });
  });

  if (rows.length === 0) throw new Error(`There are no rows filled in on the "${sheetName}" sheet.`);
  if (rows.length > template.max_rows) {
    throw new Error(
      `The file has ${rows.length.toLocaleString()} rows. Split it into files of up to ${template.max_rows.toLocaleString()}.`,
    );
  }
  return rows;
};

/** Reads a filled-in Excel sample. Throws an Error fit to show when the file isn't one. */
export const readImportFile = async (
  buffer: ArrayBuffer,
  template: SheetImportTemplate,
): Promise<SheetImportRow[]> => {
  const workbook = await newWorkbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw new Error("This file could not be read. Save it as an Excel workbook (.xlsx) or CSV and try again.");
  }

  const ws = workbook.getWorksheet(template.sheet) ?? workbook.worksheets[0];
  if (!ws) throw new Error("The file is empty.");

  const width = ws.columnCount;
  const textRow = (number: number) =>
    Array.from({ length: width }, (_, i) => cellText(ws.getRow(number).getCell(i + 1).value));

  const body: Array<{ number: number; cells: string[] }> = [];
  ws.eachRow((_row, number) => {
    if (number > 1) body.push({ number, cells: textRow(number) });
  });

  return toImportRows(ws.name, textRow(1), body, template);
};

/**
 * Reads a CSV file. Every cell is kept as typed (no number or date
 * conversion), so part numbers keep their leading zeros.
 */
export const readCsvImportFile = async (
  text: string,
  template: SheetImportTemplate,
): Promise<SheetImportRow[]> => {
  const XLSX = await import("xlsx");
  let lines: string[][];
  try {
    const workbook = XLSX.read(text.replace(/^\uFEFF/, ""), { type: "string", raw: true });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    lines = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, defval: "", blankrows: true });
  } catch {
    throw new Error("This CSV file could not be read. Check it is comma-separated and try again.");
  }
  if (lines.length === 0) throw new Error("The file is empty.");

  const [header, ...rest] = lines;
  return toImportRows(
    "CSV",
    header.map(String),
    rest.map((cells, i) => ({ number: i + 2, cells: cells.map((c) => String(c ?? "")) })),
    template,
  );
};

/** Reads an .xlsx or .csv file, by its name. */
export const readAnyImportFile = async (file: File, template: SheetImportTemplate) =>
  /\.csv$/i.test(file.name)
    ? readCsvImportFile(await file.text(), template)
    : readImportFile(await file.arrayBuffer(), template);
