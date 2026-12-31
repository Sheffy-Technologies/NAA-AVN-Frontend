import { Icon } from "@iconify/react";
import { cn } from "@/shared/utils/cn";
import { useTheme } from "@/context/ThemeContext";
import { Modal } from "@/shared/ui/modal";
import { SqTable } from "@/features/safety/components/sqUi";
import { useGetVmsVisitQuery, vmsErrorMessage, type VmsVisitDetails } from "../api";
import { VmsStatusBadge } from "./VmsCharts";
import { formatMinutes, formatVmsDateTime, formatVmsWindow, visitDurationMinutes, vmsLabel } from "../vmsHelpers";

type Pass = VmsVisitDetails["passes"][number];

/** One VMS visit. Opening it is recorded in the activity log. */
export const VisitDetailsModal = ({ visitId, onClose }: { visitId: string | null; onClose: () => void }) => {
  const { isDark } = useTheme();
  // currentData, not data: never show the previous visit while the next one loads.
  const { currentData: visit, isError, error } = useGetVmsVisitQuery(visitId ?? "", { skip: !visitId });
  const muted = isDark ? "text-gray-400" : "text-slate-500";

  return (
    <Modal
      open={!!visitId}
      onClose={onClose}
      title={visit?.reference ? `Visit ${visit.reference}` : "Visit"}
      className="max-w-4xl max-h-[85vh] overflow-y-auto"
    >
      {isError ? (
        <div className="py-10 text-center text-xs text-red-500">{vmsErrorMessage(error)}</div>
      ) : visit ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <VmsStatusBadge status={visit.status} />
            <span className={muted}>
              Approval: {vmsLabel(visit.approval_state)} · Clearance: {vmsLabel(visit.clearance_state)}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Visitor" value={visit.visitor || "—"} />
            <Field label="Organisation" value={visit.organization || "Not stated"} />
            <Field label="Host" value={visit.host || "—"} />
            <Field label="Purpose" value={visit.purpose || "Not stated"} />
            <Field label="Category" value={visit.category || "—"} />
            <Field label="Type" value={vmsLabel(visit.mode)} />
            <Field label="Site" value={visit.site || "—"} />
            <Field label="Zones" value={visit.zones.join(", ") || "—"} />
            <Field label="Group" value={visit.group || "—"} />
            <Field label="Visit time" value={formatVmsWindow(visit.window_start, visit.window_end)} />
            <Field label="Registered" value={formatVmsDateTime(visit.registered_at)} />
            <Field label="Escort" value={visit.escort || "—"} />
            <Field label="Checked in" value={formatVmsDateTime(visit.checked_in_at) + (visit.gate ? ` · ${visit.gate}` : "")} />
            <Field label="Checked out" value={formatVmsDateTime(visit.checked_out_at)} />
            <Field label="Time on site" value={formatMinutes(visitDurationMinutes(visit.checked_in_at, visit.checked_out_at))} />
          </div>

          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#0A4D66] dark:text-[#7FD5FF]">
              Passes ({visit.passes.length})
            </h3>
            <SqTable<Pass>
              rows={visit.passes}
              rowKey={(p) => `${p.number}-${p.issued_at}`}
              empty="No pass issued."
              columns={[
                { key: "number", label: "Pass number", render: (p) => p.number || "—" },
                { key: "issued", label: "Issued", render: (p) => formatVmsDateTime(p.issued_at) },
                { key: "expires", label: "Expires", render: (p) => formatVmsDateTime(p.expires_at) },
                { key: "status", label: "Status", render: (p) => <VmsStatusBadge status={p.status} /> },
              ]}
            />
          </div>
          <p className={cn("text-[11px]", muted)}>
            Contact, identity-document, photo and screening details stay in the visitor management system and are not shown here.
          </p>
        </div>
      ) : (
        <div className={cn("py-10 text-center text-xs", muted)}>
          <Icon icon="mdi:loading" className="mr-2 inline h-4 w-4 animate-spin" />
          Loading from the visitor management system…
        </div>
      )}
    </Modal>
  );
};

const Field = ({ label, value }: { label: string; value: string }) => {
  const { isDark } = useTheme();
  return (
    <div className={cn("rounded-lg border px-3 py-2", isDark ? "border-[#0A4D66]/40 bg-[#001219]" : "border-slate-200 bg-slate-50")}>
      <div className={cn("text-[10px] uppercase tracking-wide", isDark ? "text-gray-400" : "text-slate-500")}>{label}</div>
      <div className={cn("mt-0.5 text-sm font-semibold", isDark ? "text-white" : "text-slate-900")}>{value}</div>
    </div>
  );
};
