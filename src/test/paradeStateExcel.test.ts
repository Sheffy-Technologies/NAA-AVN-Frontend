// @vitest-environment node
import ExcelJS from "exceljs";
import { buildParadeStateWorkbook } from "../features/personnel/paradeStateExcel";
import type { ParadeState, ParadeStateRow } from "../features/personnel/passApi";

const columns = ["CAPT", "SGT"];
const row = (key: ParadeStateRow["key"], label: string, tracked: boolean, capt = 0, sgt = 0): ParadeStateRow => ({
  key, label, tracked, counts: tracked ? { CAPT: capt, SGT: sgt } : null, total: tracked ? capt + sgt : null,
});

const state: ParadeState = {
  date: "2026-12-17",
  columns,
  untracked: ["on_duty"],
  rows: [
    row("strength", "STR", true, 3, 2),
    row("on_parade", "ON PDE", true, 2, 1),
    row("on_duty", "ON DUTY", false),
    row("pass", "PASS", true, 1, 0),
    row("sick", "SICK", true, 0, 1),
    row("total", "G/TOTAL", true, 3, 2),
  ],
  lists: {
    pass: [{ personnel_id: 1, rank: "CAPT", rank_column: "CAPT", name: "Yusuf Sale", service_number: "N/14953", detail: "Kaduna", start_date: null, end_date: null }],
    leave: [], course: [], sick: [], absent: [],
  },
};

const load = async () => {
  const buffer = await buildParadeStateWorkbook({ state, formation: "HQ NA AVN COMD", preparedBy: { name: "Obot" } });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as ArrayBuffer);
  return wb;
};

describe("parade state Excel export", () => {
  it("writes counts by rank, with ON PDE and the totals as formulas", async () => {
    const ws = (await load()).getWorksheet("Parade State")!;
    expect(ws.getCell("A1").value).toBe("HQ NA AVN COMD DAILY PARADE STATE AS AT 17 DEC 26");
    expect(ws.getRow(3).values).toEqual([undefined, "", "CAPT", "SGT", "TOTAL", "RMK"]);

    // Rows 4..9: STR, ON PDE, ON DUTY, PASS, SICK, G/TOTAL
    expect(ws.getCell("B4").value).toBe(3);
    expect(ws.getCell("B5").value).toMatchObject({ formula: "B4-SUM(B6,B7,B8)", result: 2 });
    expect(ws.getCell("B6").value).toBeNull(); // not recorded: left blank to fill in
    expect(ws.getCell("D6").value).toBeNull();
    expect(ws.getCell("D7").value).toMatchObject({ formula: "SUM(B7:C7)", result: 1 });
    expect(ws.getCell("C9").value).toMatchObject({ formula: "SUM(C5,C6,C7,C8)", result: 2 });
  });

  it("lists names under each section, NIL when empty", async () => {
    const ws = (await load()).getWorksheet("Names")!;
    const text: string[] = [];
    ws.eachRow((r) => text.push((r.values as unknown[]).filter((v) => v !== undefined && v !== null && v !== "").join("|")));
    expect(text).toContain("1|CAPT|YUSUF SALE|N/14953|Kaduna");
    expect(text[text.indexOf("LEAVE") + 2]).toBe("NIL");
    expect(text[text.indexOf("ATTACH") + 2]).toBe("1");
  });
});
