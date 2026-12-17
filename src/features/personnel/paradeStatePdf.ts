import type { jsPDF } from "jspdf";
import type { ParadeState, ParadeStateEntry, ParadeStateListKey } from "./passApi";

/**
 * The Daily Parade State on the paper form's layout.
 *  - Page 1 (landscape): counts by rank for every state, then "Prepared by"
 *    and "Endorsed by" blocks.
 *  - Page 2 on (portrait, two columns): the names under each state.
 * Rows and sections the system doesn't record (on/off duty, hosp adm, ex duty,
 * attached, guard room, out-station) are printed blank for filling in by hand.
 */
export type ParadeStateSigner = { name?: string; rank?: string; appointment?: string };

export type ParadeStatePdfOptions = {
  state: ParadeState;
  /** Printed before "DAILY PARADE STATE", e.g. "HQ NA AVN COMD". */
  formation: string;
  preparedBy?: ParadeStateSigner;
  endorsedBy?: ParadeStateSigner;
};

const MARKING = "RESTRICTED";
const OSA_LINE =
  "\"Unauthorised disclosure, transmission, reproduction or retention of information on this sheet violates the Official Secrets Act CAP O3 LFN 2004\"";

/** "2026-12-17" → "17 DEC 26", as the form writes it. */
export const paradeDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  return `${String(d).padStart(2, "0")} ${months[m - 1]} ${String(y).slice(-2)}`;
};

/** The built-in PDF fonts only cover Latin-1. */
const pdfText = (value: unknown) => String(value ?? "").replace(/[^\x20-\xFF\n]/g, "");

export const entryLine = (e: ParadeStateEntry) =>
  pdfText(`${e.rank ? `${e.rank} ` : ""}${e.name}${e.service_number ? ` (${e.service_number})` : ""}`.toUpperCase());

/** Second-page sections, as the form arranges them. `list` null = not recorded, printed blank. */
export const PARADE_SECTIONS: { title: string; list: ParadeStateListKey | null }[][] = [
  [
    { title: "PASSES", list: "pass" },
    { title: "LEAVE", list: "leave" },
    { title: "ATTACH", list: null },
    { title: "OUT-STATION", list: null },
    { title: "HOSP ADM", list: null },
  ],
  [
    { title: "COURSES", list: "course" },
    { title: "SICK RPT", list: "sick" },
    { title: "G/ROOM", list: null },
    { title: "ABSENT", list: "absent" },
  ],
];

export const BLANK_LINES = 3;

export const downloadParadeStatePdf = async (opts: ParadeStatePdfOptions) => {
  const { jsPDF } = await import("jspdf");
  const pdf: jsPDF = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const { state } = opts;
  const dateLabel = paradeDate(state.date);

  const font = (size: number, style: "normal" | "bold" | "italic" = "normal") => {
    pdf.setFont("helvetica", style);
    pdf.setFontSize(size);
  };

  const marking = (w: number, h: number, osa: boolean) => {
    font(8, "bold");
    pdf.text(MARKING, w / 2, 7, { align: "center" });
    pdf.text(MARKING, w / 2, h - 5, { align: "center" });
    if (osa) {
      font(6, "italic");
      pdf.text(pdfText(OSA_LINE), w / 2, h - 9, { align: "center", maxWidth: w - 20 });
    }
  };

  // ── Page 1: the summary table ────────────────────────────────────────────
  {
    const W = 297;
    const H = 210;
    const marginX = 10;
    marking(W, H, false);

    const heading = pdfText(`${opts.formation} DAILY PARADE STATE AS AT ${dateLabel}`.toUpperCase());
    font(11, "bold");
    const top = 18;
    pdf.text(heading, marginX, top);
    pdf.setLineWidth(0.3);
    pdf.line(marginX, top + 1, marginX + pdf.getTextWidth(heading), top + 1);

    const cols = [...state.columns, "TOTAL", "RMK"];
    const labelW = 30;
    const rmkW = 18;
    const totalW = 16;
    const rankW = (W - marginX * 2 - labelW - rmkW - totalW) / state.columns.length;
    const widths = [labelW, ...state.columns.map(() => rankW), totalW, rmkW];
    const xs = widths.reduce<number[]>((acc, _w, i) => [...acc, i === 0 ? marginX : acc[i - 1] + widths[i - 1]], []);
    const headH = 9;
    const rowH = 8.5;
    let y = top + 5;

    pdf.setLineWidth(0.25);
    pdf.setDrawColor(0, 0, 0);
    // Header row
    pdf.rect(xs[0], y, widths[0], headH);
    cols.forEach((label, i) => {
      const c = i + 1;
      pdf.rect(xs[c], y, widths[c], headH);
      font(label.length > 5 ? 6.5 : 7.5, "bold");
      const lines = pdf.splitTextToSize(pdfText(label), widths[c] - 1.5) as string[];
      const lineH = 2.8;
      const startY = y + headH / 2 - ((lines.length - 1) * lineH) / 2 + 1;
      lines.forEach((ln, k) => pdf.text(ln, xs[c] + widths[c] / 2, startY + k * lineH, { align: "center" }));
    });
    y += headH;

    // Body rows
    state.rows.forEach((row) => {
      const isTotal = row.key === "total" || row.key === "strength";
      pdf.rect(xs[0], y, widths[0], rowH);
      font(8, "bold");
      pdf.text(pdfText(row.label), xs[0] + 1.5, y + rowH / 2 + 1.2);
      cols.forEach((col, i) => {
        const c = i + 1;
        pdf.rect(xs[c], y, widths[c], rowH);
        if (!row.tracked || col === "RMK") return;
        const value = col === "TOTAL" ? row.total : row.counts?.[col];
        // Zeros print as "-", the way the form is filled in.
        const text = value ? String(value) : "-";
        font(9, isTotal || col === "TOTAL" ? "bold" : "normal");
        pdf.text(text, xs[c] + widths[c] / 2, y + rowH / 2 + 1.3, { align: "center" });
      });
      y += rowH;
    });

    // Signature blocks
    y += 12;
    const block = (x: number, title: string, s?: ParadeStateSigner) => {
      font(9, "bold");
      pdf.text(title, x, y);
      const fields: [string, string][] = [
        ["Sign:", ""],
        ["Name:", s?.name ?? ""],
        ["Rank:", s?.rank ?? ""],
        ["Appt:", s?.appointment ?? ""],
      ];
      fields.forEach(([label, value], k) => {
        const ly = y + 7 + k * 7;
        font(9, "bold");
        pdf.text(label, x + 28, ly);
        pdf.setLineDashPattern([0.6, 0.8], 0);
        pdf.setLineWidth(0.2);
        pdf.line(x + 40, ly + 0.8, x + 95, ly + 0.8);
        pdf.setLineDashPattern([], 0);
        if (value) {
          font(9, "normal");
          pdf.text(pdfText(value).toUpperCase(), x + 41, ly);
        }
      });
    };
    block(marginX, "Prepared by:", opts.preparedBy);
    block(W / 2 + 20, "Endorsed by:", opts.endorsedBy);
  }

  // ── Page 2 on: names grouped by state, two columns ───────────────────────
  {
    const W = 210;
    const H = 297;
    const marginX = 12;
    const gutter = 8;
    const colW = (W - marginX * 2 - gutter) / 2;
    const top = 16;
    const bottom = H - 16;
    const lineH = 4.4;

    let column = 0;
    let y = top;
    const newPage = () => {
      pdf.addPage("a4", "portrait");
      marking(W, H, true);
      column = 0;
      y = top;
    };
    const ensure = (needed: number) => {
      if (y + needed <= bottom) return;
      if (column === 0) {
        column = 1;
        y = top;
      } else {
        newPage();
      }
    };
    const x = () => marginX + column * (colW + gutter);

    newPage();
    font(10, "bold");
    pdf.text(pdfText(`${opts.formation} PARADE STATE AS AT ${dateLabel}`.toUpperCase()), W / 2, top - 3, { align: "center" });
    y = top + 4;

    const sections = PARADE_SECTIONS.flat();
    // Lay out as the form does: left-column sections first, then the right
    // column, spilling onto further pages when the names run long.
    const leftCount = PARADE_SECTIONS[0].length;
    sections.forEach((section, index) => {
      if (index === leftCount && column === 0) {
        column = 1;
        y = top + 4;
      }
      ensure(lineH * 3);
      font(9, "bold");
      pdf.text(section.title, x(), y);
      pdf.setLineWidth(0.25);
      pdf.line(x(), y + 0.8, x() + pdf.getTextWidth(section.title), y + 0.8);
      y += lineH + 1;

      const entries = section.list ? state.lists[section.list] : null;
      if (entries && entries.length === 0) {
        font(9, "bold");
        pdf.text("NIL", x() + 20, y);
        y += lineH;
      } else if (entries) {
        entries.forEach((entry, i) => {
          font(8);
          const text = pdf.splitTextToSize(entryLine(entry), colW - 7) as string[];
          font(7, "italic");
          const detail = entry.detail ? (pdf.splitTextToSize(pdfText(entry.detail), colW - 7) as string[]) : [];
          ensure((text.length + detail.length) * lineH);
          font(8);
          pdf.text(`${i + 1}`, x() + 1, y);
          text.forEach((ln, k) => pdf.text(ln, x() + 7, y + k * lineH));
          y += text.length * lineH;
          if (detail.length) {
            font(7, "italic");
            detail.forEach((ln, k) => pdf.text(ln, x() + 7, y + k * (lineH - 0.8)));
            y += detail.length * (lineH - 0.8);
          }
        });
      } else {
        // Not recorded in the system: numbered blank lines to fill in by hand.
        for (let i = 1; i <= BLANK_LINES; i += 1) {
          ensure(lineH);
          font(8);
          pdf.text(`${i}`, x() + 1, y);
          pdf.setLineDashPattern([0.6, 0.8], 0);
          pdf.setLineWidth(0.15);
          pdf.line(x() + 7, y + 0.8, x() + colW, y + 0.8);
          pdf.setLineDashPattern([], 0);
          y += lineH + 0.6;
        }
      }
      y += lineH;
    });
  }

  const safe = pdfText(opts.formation).replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "") || "Parade_State";
  pdf.save(`${safe}_Parade_State_${state.date}.pdf`);
};
