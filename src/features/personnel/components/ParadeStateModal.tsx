import { useEffect, useState } from "react";
import { Modal } from "@/shared/ui/modal";
import { Icon } from "@/shared/icons/Icon";
import { useAppDispatch } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import { useGetUnitsQuery } from "@/shared/api/units";
import { useGetParadeStateQuery } from "../passApi";
import { downloadParadeStatePdf, paradeDate, type ParadeStateSigner } from "../paradeStatePdf";
import { downloadParadeStateExcel } from "../paradeStateExcel";

const DEFAULT_FORMATION = "HQ NA AVN COMD";
/** The signer blocks are the same most days, so they're remembered on this device. */
const SIGNERS_KEY = "paradeState.signers";

const inputClass =
  "w-full rounded border border-[#0A4D66]/40 bg-[#001825] px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#7FD5FF]/40";

const todayLocal = () => new Date().toLocaleDateString("en-CA");

type Signers = { formation: string; preparedBy: ParadeStateSigner; endorsedBy: ParadeStateSigner };

const loadSigners = (): Signers => {
  try {
    const saved = JSON.parse(localStorage.getItem(SIGNERS_KEY) ?? "null");
    if (saved && typeof saved === "object") {
      return { formation: saved.formation || DEFAULT_FORMATION, preparedBy: saved.preparedBy ?? {}, endorsedBy: saved.endorsedBy ?? {} };
    }
  } catch {
    // ignore a corrupt entry
  }
  return { formation: DEFAULT_FORMATION, preparedBy: {}, endorsedBy: {} };
};

type Props = {
  open: boolean;
  onClose: () => void;
  /** The unit filter on the page, used as the starting choice. */
  initialUnitId?: number | "";
};

export const ParadeStateModal = ({ open, onClose, initialUnitId = "" }: Props) => {
  const dispatch = useAppDispatch();
  const { data: units = [] } = useGetUnitsQuery();
  const [date, setDate] = useState(todayLocal);
  const [unitId, setUnitId] = useState<number | "">(initialUnitId);
  const [signers, setSigners] = useState<Signers>(loadSigners);
  const [busy, setBusy] = useState<"pdf" | "xlsx" | null>(null);

  useEffect(() => {
    if (open) setUnitId(initialUnitId);
  }, [open, initialUnitId]);

  const { data: state, isFetching, isError } = useGetParadeStateQuery(
    { date, unit_id: unitId },
    { skip: !open || !date, refetchOnMountOrArgChange: true },
  );

  const setSigner = (who: "preparedBy" | "endorsedBy", field: keyof ParadeStateSigner, value: string) =>
    setSigners((s) => ({ ...s, [who]: { ...s[who], [field]: value } }));

  const handleDownload = async (format: "pdf" | "xlsx") => {
    if (!state) return;
    setBusy(format);
    try {
      localStorage.setItem(SIGNERS_KEY, JSON.stringify(signers));
      await (format === "pdf" ? downloadParadeStatePdf : downloadParadeStateExcel)({
        state,
        formation: signers.formation.trim() || DEFAULT_FORMATION,
        preparedBy: signers.preparedBy,
        endorsedBy: signers.endorsedBy,
      });
    } catch {
      dispatch(showToast({ type: "error", message: `Could not create the parade state ${format === "pdf" ? "PDF" : "Excel file"}.` }));
    } finally {
      setBusy(null);
    }
  };

  const row = (key: string) => state?.rows.find((r) => r.key === key);
  const figures: [string, number | null | undefined][] = [
    ["Strength", row("strength")?.total],
    ["On parade", row("on_parade")?.total],
    ["Pass", row("pass")?.total],
    ["Leave", row("leave")?.total],
    ["On course", row("course")?.total],
    ["Sick", row("sick")?.total],
    ["Absent", row("absent")?.total],
  ];

  const signerFields = (who: "preparedBy" | "endorsedBy", title: string) => (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-gray-300">{title}</p>
      {(["name", "rank", "appointment"] as const).map((field) => (
        <input
          key={field}
          type="text"
          placeholder={field === "appointment" ? "Appointment" : field[0].toUpperCase() + field.slice(1)}
          value={signers[who][field] ?? ""}
          onChange={(e) => setSigner(who, field, e.target.value)}
          className={inputClass}
        />
      ))}
    </div>
  );

  return (
    <Modal open={open} onClose={onClose} title="Daily Parade State" className="max-w-2xl! max-h-[92vh] overflow-y-auto">
      <div className="space-y-4 mt-2">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-gray-400 mb-1">As at</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Unit</label>
            <select
              value={unitId}
              onChange={(e) => setUnitId(e.target.value ? Number(e.target.value) : "")}
              className={inputClass}
            >
              <option value="">All units I can see</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Heading</label>
            <input
              type="text"
              value={signers.formation}
              onChange={(e) => setSigners((s) => ({ ...s, formation: e.target.value }))}
              className={inputClass}
            />
          </div>
        </div>

        <div className="rounded border border-[#0A4D66]/40 bg-[#001825]/60 px-3 py-3">
          <p className="text-xs text-gray-400 mb-2">
            {(signers.formation || DEFAULT_FORMATION).toUpperCase()} DAILY PARADE STATE AS AT {date ? paradeDate(date) : "—"}
          </p>
          {isError ? (
            <p className="text-sm text-red-400">Could not load the parade state.</p>
          ) : (
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
              {figures.map(([label, value]) => (
                <div key={label} className="rounded bg-[#0A4D66]/20 px-2 py-1.5 text-center">
                  <p className="text-[10px] uppercase tracking-wide text-gray-400">{label}</p>
                  <p className="text-base font-semibold text-white">{isFetching ? "…" : (value ?? 0)}</p>
                </div>
              ))}
            </div>
          )}
          <p className="mt-2 text-[11px] text-gray-500">
            Pass, leave (annual passes), courses, sick (medical status) and absent (attendance) come from the records.
            On duty, off duty, hosp adm, ex duty, attached, guard room and out-station aren't recorded, so they print blank
            for filling in by hand. Strength is the current nominal roll.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {signerFields("preparedBy", "Prepared by")}
          {signerFields("endorsedBy", "Endorsed by")}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded border border-[#0A4D66]/40 text-xs text-gray-300 hover:bg-[#0A4D66]/30"
          >
            Close
          </button>
          {(["xlsx", "pdf"] as const).map((format) => (
            <button
              key={format}
              type="button"
              onClick={() => void handleDownload(format)}
              disabled={!state || isFetching || busy !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0369A1] text-xs text-white font-medium hover:bg-[#0369A1]/90 disabled:opacity-50"
            >
              <Icon
                icon={busy === format ? "mdi:loading" : format === "pdf" ? "mdi:file-pdf-box" : "mdi:file-excel-outline"}
                className={busy === format ? "w-4 h-4 animate-spin" : "w-4 h-4"}
              />
              {format === "pdf" ? "Download PDF" : "Download Excel"}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
};
