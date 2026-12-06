import { useState } from "react";
import { Icon } from "@/shared/icons/Icon";
import { useAppDispatch } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import { useDeleteMySimulatorSessionMutation, useGetMySimulatorSessionsQuery, type SimulatorSession } from "../simulatorApi";
import { SimulatorSessionModal } from "./SimulatorSessionModal";
import { SimulatorLogTable, SimulatorSummaryCards } from "./SimulatorLogTable";
import { exportSimulatorCsv } from "../simulatorFormat";

/**
 * The signed-in crew member's own simulator log (GET /auth/me/simulator-sessions).
 * Needs a personnel record linked to the account, no simulator permission.
 * Authenticated entries can be corrected (losing the signature) but not deleted.
 */
export const MySimulatorLogSection = ({ personnelName }: { personnelName?: string }) => {
  const dispatch = useAppDispatch();
  const { data, isLoading, error } = useGetMySimulatorSessionsQuery();
  const [deleteSession] = useDeleteMySimulatorSessionMutation();
  const [modal, setModal] = useState<{ open: boolean; session: SimulatorSession | null }>({ open: false, session: null });

  const notLinked = (error as { status?: number })?.status === 404;

  const remove = async (s: SimulatorSession) => {
    if (!window.confirm("Delete this simulator entry?")) return;
    try {
      await deleteSession(s.id).unwrap();
      dispatch(showToast({ message: "Simulator entry deleted", type: "success" }));
    } catch (err) {
      dispatch(showToast({ message: (err as { data?: { message?: string } })?.data?.message || "Failed to delete", type: "error" }));
    }
  };

  return (
    <section className="bg-[#001219] border border-[#0A4D66]/40 rounded-xl overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-[#0A4D66]/40">
        <div>
          <h2 className="text-sm font-semibold tracking-wide text-white uppercase">My Simulator Log</h2>
          <p className="text-xs text-gray-400 mt-0.5">Simulator hours are kept separate from your flight hours.</p>
        </div>
        {!notLinked && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => exportSimulatorCsv(data?.data ?? [], "my-simulator-log.csv")}
              disabled={!data?.data.length}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#0A4D66]/60 text-xs text-gray-200 hover:bg-white/5 disabled:opacity-50"
            >
              <Icon icon="mdi:file-delimited-outline" className="w-4 h-4" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => setModal({ open: true, session: null })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0369A1] text-xs text-white font-medium hover:bg-[#0369A1]/90"
            >
              <Icon icon="mdi:plus" className="w-4 h-4" /> Log Session
            </button>
          </div>
        )}
      </div>

      {notLinked ? (
        <div className="px-4 sm:px-6 py-6 text-sm text-gray-300 flex items-start gap-3">
          <Icon icon="mdi:link-variant-off" className="w-5 h-5 text-amber-400 shrink-0" />
          Your account isn't linked to a personnel record, so you can't log simulator sessions yet. Ask an administrator to link it.
        </div>
      ) : (
        <>
          <div className="px-4 sm:px-6 py-3 border-b border-[#0A4D66]/40">
            <SimulatorSummaryCards summary={data?.summary} />
          </div>
          <SimulatorLogTable
            rows={data?.data ?? []}
            loading={isLoading}
            hidePersonnel
            onEdit={(s) => setModal({ open: true, session: s })}
            onDelete={remove}
            canDelete={(s) => !s.authenticated}
          />
        </>
      )}

      <SimulatorSessionModal
        open={modal.open}
        session={modal.session}
        mode="self"
        personnelName={personnelName}
        onClose={() => setModal({ open: false, session: null })}
      />
    </section>
  );
};
