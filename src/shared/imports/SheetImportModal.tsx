import { useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { Icon } from "@/shared/icons/Icon";
import { cn } from "@/shared/utils/cn";
import { saveBlob } from "@/shared/documents/naavnDocument";
import { useAppDispatch } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import {
  buildCsvSample,
  buildImportSample,
  readAnyImportFile,
  type SheetImportResult,
  type SheetImportRow,
  type SheetImportRowError,
  type SheetImportTemplate,
} from "./sheetImport";

type Problem = { message: string; rows: SheetImportRowError[] };

const toProblem = (error: unknown): Problem => {
  const { status, data } = (error ?? {}) as {
    status?: number;
    data?: { message?: string; row_errors?: SheetImportRowError[] };
  };
  if (status === 403) return { message: "You don't have permission to import these records.", rows: [] };
  return {
    message: data?.message || "The file could not be sent. Check your connection and try again.",
    rows: data?.row_errors ?? [],
  };
};

export type SheetImportModalProps = {
  /** e.g. "Expenses", shown as "Import Expenses". */
  label: string;
  /** Sample file name without extension, e.g. "expenses-import-sample". */
  sampleName: string;
  template: SheetImportTemplate | undefined;
  templateError: unknown;
  isFetching: boolean;
  /** Sends the rows; `dryRun` only checks them. Rejects with the API error. */
  submit: (rows: SheetImportRow[], dryRun: boolean) => Promise<SheetImportResult>;
  isSending: boolean;
  /** Extra explanation under step 1. */
  intro?: ReactNode;
  /** Called with the result after a successful import, or nothing on cancel. */
  onClose: (result?: SheetImportResult) => void;
};

/**
 * Download a sample, fill it in, upload it: every row is checked by the
 * server first (dry run) and saved all or none. Mount it only while open,
 * so each opening fetches up-to-date IDs.
 */
export const SheetImportModal = ({
  label,
  sampleName,
  template,
  templateError,
  isFetching,
  submit,
  isSending,
  intro,
  onClose,
}: SheetImportModalProps) => {
  const dispatch = useAppDispatch();
  const inputRef = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<SheetImportRow[] | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isBuilding, setIsBuilding] = useState(false);

  const isReady = Boolean(template) && !isFetching;
  const isBusy = isSending || isChecking;

  const handleDownload = async () => {
    if (!template) return;
    setIsBuilding(true);
    try {
      const buffer = await buildImportSample(template);
      saveBlob(
        new Blob([buffer], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        `${sampleName}.xlsx`,
      );
    } catch {
      dispatch(showToast({ message: "The sample file could not be created.", type: "error" }));
    } finally {
      setIsBuilding(false);
    }
  };

  const handleCsvDownload = () => {
    if (!template) return;
    saveBlob(new Blob([buildCsvSample(template)], { type: "text/csv;charset=utf-8" }), `${sampleName}.csv`);
  };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Lets the same file be chosen again after it has been corrected.
    event.target.value = "";
    if (!file || !template) return;

    setFileName(file.name);
    setRows(null);
    setSummary(null);
    setProblem(null);
    setIsChecking(true);

    try {
      let read: SheetImportRow[];
      try {
        read = await readAnyImportFile(file, template);
      } catch (error) {
        setProblem({ message: error instanceof Error ? error.message : "This file could not be read.", rows: [] });
        return;
      }
      const checked = await submit(read, true);
      setRows(read);
      setSummary(checked.summary ?? null);
    } catch (error) {
      setProblem(toProblem(error));
    } finally {
      setIsChecking(false);
    }
  };

  const handleImport = async () => {
    if (!rows) return;
    try {
      const result = await submit(rows, false);
      dispatch(
        showToast({
          message: result.summary
            ? `Imported: ${result.summary}`
            : `${result.imported} ${result.imported === 1 ? "row" : "rows"} imported into ${label}.`,
          type: "success",
        }),
      );
      onClose(result);
    } catch (error) {
      setRows(null);
      setSummary(null);
      setProblem(toProblem(error));
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Import ${label}`}
        className="w-full max-w-xl bg-[#001219] border border-[#0A4D66]/60 rounded-xl shadow-2xl max-h-[85vh] flex flex-col"
      >
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-[#0A4D66]/40">
          <span className="text-xs sm:text-sm font-semibold tracking-wide text-white uppercase">
            Import {label}
          </span>
          <button
            type="button"
            onClick={() => onClose()}
            disabled={isSending}
            aria-label="Close import dialog"
            className="inline-flex items-center justify-center w-6 h-6 rounded-full hover:bg-[#0A4D66]/40 text-slate-600 dark:text-gray-300"
          >
            <Icon icon="mdi:close" className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 sm:px-5 py-4 space-y-4 text-xs sm:text-sm text-slate-700 dark:text-gray-200 overflow-y-auto">
          {templateError && !isFetching ? (
            <p className="text-red-600 dark:text-red-400">{toProblem(templateError).message}</p>
          ) : (
            <>
              <div className="rounded-lg border border-[#0A4D66]/40 bg-[#001825] p-3 space-y-2">
                <p>
                  <span className="font-semibold">1. Download the sample</span> and fill in its first
                  sheet. The other sheets list the IDs to use for each ID column. A CSV file
                  with the same column headings works too: ID columns then take the ID or the
                  exact name.
                </p>
                {intro}
                <button
                  type="button"
                  onClick={() => void handleDownload()}
                  disabled={!isReady || isBuilding}
                  className="inline-flex items-center gap-1.5 font-medium text-sky-700 dark:text-[#7FD5FF] hover:underline disabled:opacity-60"
                >
                  <Icon icon="mdi:download" className="w-4 h-4" />
                  {!isReady ? "Preparing sample..." : isBuilding ? "Creating file..." : "Download Sample (Excel)"}
                </button>
                <button
                  type="button"
                  onClick={handleCsvDownload}
                  disabled={!isReady}
                  className="ml-4 inline-flex items-center gap-1.5 font-medium text-sky-700 dark:text-[#7FD5FF] hover:underline disabled:opacity-60"
                >
                  <Icon icon="mdi:file-delimited-outline" className="w-4 h-4" />
                  CSV headings
                </button>
              </div>

              <div className="rounded-lg border border-[#0A4D66]/40 bg-[#001825] p-3 space-y-2">
                <p>
                  <span className="font-semibold">2. Choose the completed file.</span> It is checked
                  before anything is saved.
                </p>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".xlsx,.csv,text/csv"
                  onChange={(event) => void handleFile(event)}
                  className="hidden"
                  aria-label="Choose Excel or CSV file"
                />
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={!isReady || isBusy}
                  className="inline-flex items-center gap-1.5 rounded bg-[#0369A1] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0369A1]/90 disabled:opacity-60"
                >
                  <Icon icon="mdi:file-upload-outline" className="w-4 h-4" />
                  {fileName ? "Choose another file" : "Choose file"}
                </button>
                {fileName && <p className="break-all">{fileName}</p>}
                {isChecking && <p>Checking the file...</p>}
                {rows && (
                  <p className="font-medium text-emerald-700 dark:text-emerald-400">
                    {rows.length} {rows.length === 1 ? "row" : "rows"} checked and ready to import.
                    {summary && <span className="block font-normal">{summary}</span>}
                  </p>
                )}
              </div>

              {problem && (
                <div className="space-y-2" role="alert">
                  <p className="font-medium text-red-600 dark:text-red-400">{problem.message}</p>
                  {problem.rows.length > 0 && (
                    <div className="max-h-52 overflow-y-auto rounded border border-[#0A4D66]/40">
                      <table className="w-full text-left text-[11px] sm:text-xs">
                        <thead>
                          <tr className="border-b border-[#0A4D66]/40">
                            <th className="px-3 py-1.5">Row</th>
                            <th className="px-3 py-1.5">Column</th>
                            <th className="px-3 py-1.5">Problem</th>
                          </tr>
                        </thead>
                        <tbody>
                          {problem.rows.map((error) => (
                            <tr key={`${error.row}-${error.column}`} className="border-t border-[#0A4D66]/20 align-top">
                              <td className="px-3 py-1.5">{error.row}</td>
                              <td className="px-3 py-1.5 font-mono">{error.column}</td>
                              <td className="px-3 py-1.5">{error.message}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-[#0A4D66]/40 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => onClose()}
            disabled={isSending}
            className="rounded-lg border border-slate-300 dark:border-[#0A4D66]/60 bg-white dark:bg-[#001825] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-gray-200 hover:bg-slate-100 dark:hover:bg-[#0A4D66]/30"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleImport()}
            disabled={!rows || isBusy}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md bg-[#0369A1] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0369A1]/90",
              (!rows || isBusy) && "opacity-60 cursor-not-allowed",
            )}
          >
            <Icon icon="mdi:upload" className="w-3.5 h-3.5" />
            {isSending && !isChecking ? "Importing..." : "Import"}
          </button>
        </div>
      </div>
    </div>
  );
};
