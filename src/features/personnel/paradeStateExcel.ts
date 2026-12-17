import type { Worksheet } from "exceljs";
import { sanitizeDocumentFileName, saveBlob } from "@/shared/documents/naavnDocument";
import type { ParadeStateRowKey } from "./passApi";
import { BLANK_LINES, PARADE_SECTIONS, paradeDate, type ParadeStatePdfOptions } from "./paradeStatePdf";

/**
 * The Daily Parade State as an Excel workbook, same content as the PDF:
 *  - "Parade State": counts by rank. ON PDE, TOTAL and G/TOTAL are formulas,
 *    so counts typed into the rows the system doesn't record (on duty,
 *    hosp adm, …) take people off parade and G/TOTAL still equals STR.
 *  - "Names": the names under each state, in the form's section order.
 */
const thin = { style: "thin" as const };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };
/** Zero shows as "-", as the form is filled in. */
const COUNT_FORMAT = '0;-0;"-"';

const column = (index: number) => {
  let n = index;
  let letters = "";
  while (n > 0) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
};

const RESTRICTED = { oddHeader: "&C&BRESTRICTED", oddFooter: "&C&BRESTRICTED" };

export const buildParadeStateWorkbook = async ({ state, formation, preparedBy, endorsedBy }: ParadeStatePdfOptions) => {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const heading = `${formation} DAILY PARADE STATE AS AT ${paradeDate(state.date)}`.toUpperCase();

  // ── Sheet 1: counts ──────────────────────────────────────────────────────
  const ws = workbook.addWorksheet("Parade State", {
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
    headerFooter: RESTRICTED,
  });
  const ranks = state.columns;
  const firstRank = 2; // column B
  const lastRank = firstRank + ranks.length - 1;
  const totalCol = lastRank + 1;
  const width = totalCol + 1; // + RMK
  ws.columns = [{ width: 12 }, ...ranks.map(() => ({ width: 8 })), { width: 9 }, { width: 14 }];

  const title = ws.addRow([heading]);
  ws.mergeCells(title.number, 1, title.number, width);
  title.getCell(1).font = { bold: true, size: 12, underline: true };
  ws.addRow([]);

  const header = ws.addRow(["", ...ranks, "TOTAL", "RMK"]);
  header.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { bold: true, size: 9 };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = BORDER;
  });
  header.height = 24;

  const firstBody = header.number + 1;
  const rowOf: Partial<Record<ParadeStateRowKey, number>> = {};
  state.rows.forEach((row, i) => {
    rowOf[row.key] = firstBody + i;
  });
  // Every state row between STR and G/TOTAL.
  const stateRows = state.rows.filter((r) => r.key !== "strength" && r.key !== "total");
  const otherStates = stateRows.filter((r) => r.key !== "on_parade");

  state.rows.forEach((row) => {
    const r = ws.addRow([row.label]);
    for (let c = firstRank; c <= lastRank; c += 1) {
      const cell = r.getCell(c);
      const col = column(c);
      const rank = ranks[c - firstRank];
      const value = row.counts?.[rank] ?? 0;
      if (row.key === "on_parade") {
        const others = otherStates.map((s) => `${col}${rowOf[s.key]}`).join(",");
        cell.value = { formula: `${col}${rowOf.strength}-SUM(${others})`, result: value };
      } else if (row.key === "total") {
        cell.value = { formula: `SUM(${stateRows.map((s) => `${col}${rowOf[s.key]}`).join(",")})`, result: value };
      } else if (row.tracked) {
        cell.value = value;
      }
    }
    if (row.tracked) {
      r.getCell(totalCol).value = {
        formula: `SUM(${column(firstRank)}${r.number}:${column(lastRank)}${r.number})`,
        result: row.total ?? 0,
      };
    }
    const bold = row.key === "strength" || row.key === "total";
    for (let c = 1; c <= width; c += 1) {
      const cell = r.getCell(c);
      cell.border = BORDER;
      if (c === 1) {
        cell.font = { bold: true, size: 9 };
      } else {
        cell.font = { bold: bold || c === totalCol, size: 10 };
        cell.alignment = { horizontal: "center" };
        cell.numFmt = COUNT_FORMAT;
      }
    }
  });

  ws.addRow([]);
  ws.addRow([]);
  const half = Math.ceil(width / 2) + 1;
  const signerRows: [string, string | undefined, string | undefined][] = [
    ["Sign:", "", ""],
    ["Name:", preparedBy?.name, endorsedBy?.name],
    ["Rank:", preparedBy?.rank, endorsedBy?.rank],
    ["Appt:", preparedBy?.appointment, endorsedBy?.appointment],
  ];
  const titles = ws.addRow([]);
  titles.getCell(1).value = "Prepared by:";
  titles.getCell(half).value = "Endorsed by:";
  titles.font = { bold: true };
  signerRows.forEach(([label, left, right]) => {
    const r = ws.addRow([]);
    r.getCell(2).value = label;
    r.getCell(3).value = (left ?? "").toUpperCase();
    r.getCell(half + 1).value = label;
    r.getCell(half + 2).value = (right ?? "").toUpperCase();
    [2, half + 1].forEach((c) => (r.getCell(c).font = { bold: true }));
    // Each value spans up to four cells, never into the other block.
    ([[3, half - 1], [half + 2, Math.max(width, half + 2)]] as const).forEach(([from, limit]) => {
      const to = Math.min(from + 3, limit);
      if (to > from) ws.mergeCells(r.number, from, r.number, to);
      r.getCell(from).border = { bottom: { style: "dotted" } };
    });
  });

  // ── Sheet 2: names by state ──────────────────────────────────────────────
  const names = workbook.addWorksheet("Names", {
    pageSetup: { orientation: "portrait", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    headerFooter: RESTRICTED,
  });
  names.columns = [{ width: 6 }, { width: 10 }, { width: 32 }, { width: 16 }, { width: 44 }];
  const namesTitle = names.addRow([`${formation} PARADE STATE AS AT ${paradeDate(state.date)}`.toUpperCase()]);
  names.mergeCells(namesTitle.number, 1, namesTitle.number, 5);
  namesTitle.getCell(1).font = { bold: true, size: 12 };

  const bordered = (r: ReturnType<Worksheet["addRow"]>) => {
    for (let c = 1; c <= 5; c += 1) {
      r.getCell(c).border = BORDER;
      r.getCell(c).alignment = { vertical: "top", wrapText: true };
    }
  };

  PARADE_SECTIONS.flat().forEach((section) => {
    names.addRow([]);
    const head = names.addRow([section.title]);
    head.getCell(1).font = { bold: true, underline: true };
    const cols = names.addRow(["S/No", "Rank", "Name", "Service No", "Details"]);
    cols.font = { bold: true, size: 9 };
    bordered(cols);

    const entries = section.list ? state.lists[section.list] : null;
    if (entries && entries.length === 0) {
      const nil = names.addRow(["", "", "NIL"]);
      nil.getCell(3).font = { bold: true };
      bordered(nil);
    } else if (entries) {
      entries.forEach((e, i) => bordered(names.addRow([i + 1, e.rank, e.name.toUpperCase(), e.service_number ?? "", e.detail ?? ""])));
    } else {
      // Not recorded in the system: blank lines to fill in.
      for (let i = 1; i <= BLANK_LINES; i += 1) bordered(names.addRow([i]));
    }
  });

  names.addRow([]);
  const osa = names.addRow([
    "\"Unauthorised disclosure, transmission, reproduction or retention of information on this sheet violates the Official Secrets Act CAP O3 LFN 2004\"",
  ]);
  names.mergeCells(osa.number, 1, osa.number, 5);
  osa.getCell(1).font = { italic: true, size: 8 };
  osa.getCell(1).alignment = { wrapText: true };

  return workbook.xlsx.writeBuffer();
};

export const downloadParadeStateExcel = async (opts: ParadeStatePdfOptions) => {
  const buffer = await buildParadeStateWorkbook(opts);
  const name = sanitizeDocumentFileName(`${opts.formation} Parade State ${opts.state.date}`);
  saveBlob(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${name}.xlsx`);
};
