import { useState } from "react";
import { Icon } from "@iconify/react";
import { useAppDispatch } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import { Modal } from "@/shared/ui/modal";
import { PrimaryButton, SecondaryButton } from "@/features/safety/components/sqUi";
import { useFieldClass } from "@/features/safety/components/sqHelpers";
import { apiError } from "@/features/generators/generatorHelpers";
import { VmsStatusBadge } from "../components/VmsCharts";
import { formatVmsDateTime, formatVmsWindow, vmsLabel } from "../vmsHelpers";
import { FormError, FormField } from "./formBits";
import { useActOnVisitMutation, useGetReceptionVisitQuery, useLazyGetArrivalQrQuery, type ReceptionVisit } from "./receptionApi";
import { useIdempotencyKey, useReceptionPhoto } from "./receptionHelpers";

/** One registration at reception: its details, and what the VMS lets reception do with it now. */
export const ReceptionVisitModal = ({
  visitId,
  onEdit,
  onClose,
}: {
  visitId: string;
  onEdit: (visit: ReceptionVisit) => void;
  onClose: () => void;
}) => {
  const dispatch = useAppDispatch();
  const fieldClass = useFieldClass();
  const idempotencyKey = useIdempotencyKey();
  const { currentData: visit, isError, error } = useGetReceptionVisitQuery(visitId, { refetchOnMountOrArgChange: true });
  const [act, { isLoading: acting }] = useActOnVisitMutation();
  const [getQr, qr] = useLazyGetArrivalQrQuery();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const photo = useReceptionPhoto(visit?.visitor.photo_id ? `photos/${visit.visitor.photo_id}` : null);

  const run = async (action: "submit" | "cancel") => {
    if (!visit) return;
    setProblem(null);
    const body = { id: visit.id, action, expected_version: visit.version, ...(action === "cancel" && { reason: reason.trim() }) };
    try {
      await act({ ...body, idempotency_key: idempotencyKey(body) }).unwrap();
      dispatch(showToast({ type: "success", message: `Visit ${visit.reference ?? ""} ${action === "cancel" ? "cancelled" : "submitted"}.` }));
      onClose();
    } catch (err) {
      setProblem(apiError(err, "The visit could not be updated."));
    }
  };

  const facts: [string, string][] = visit
    ? [
        ["Organisation", visit.visitor.organisation || "—"],
        ["Phone", visit.visitor.phone || "—"],
        [
          "Identity document",
          visit.visitor.id_document_type
            ? `${visit.visitor.id_document_type}${visit.visitor.id_last4 ? `, ending ${visit.visitor.id_last4}` : ""}`
            : "—",
        ],
        ["Nationality", visit.visitor.nationality || "—"],
        ["Vehicle", visit.visitor.vehicle_registration || "—"],
        ["Host", visit.host || "—"],
        ["Category", [visit.category, visit.category_detail].filter(Boolean).join(" · ") || "—"],
        ["Purpose", visit.purpose || "—"],
        ["Site", visit.site || "—"],
        ["Zones", visit.zones.map((z) => z.name).join(", ") || "—"],
        ["Visit time", formatVmsWindow(visit.window_start, visit.window_end)],
        ["Type", vmsLabel(visit.mode)],
        ["Approval", vmsLabel(visit.approval_state)],
        ["Clearance", vmsLabel(visit.clearance_state)],
        ["Registered", formatVmsDateTime(visit.registered_at)],
      ]
    : [];

  return (
    <Modal open onClose={onClose} title={visit?.reference ? `Visit ${visit.reference}` : "Visit"} className="max-w-3xl max-h-[90vh] overflow-y-auto">
      {isError ? (
        <FormError>{apiError(error, "Could not load the visit.")}</FormError>
      ) : !visit ? (
        <div className="py-10 text-center text-xs opacity-60">
          <Icon icon="mdi:loading" className="mr-2 inline h-4 w-4 animate-spin" />
          Loading…
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-start gap-4">
            <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 dark:border-[#0A4D66]/40">
              {photo.url ? (
                <img src={photo.url} alt="Visitor" className="h-full w-full object-cover" />
              ) : (
                <Icon icon="mdi:account-box-outline" className="h-10 w-10 opacity-40" />
              )}
            </div>
            <div className="space-y-2">
              <div className="text-base font-semibold">{visit.visitor.full_name || "—"}</div>
              <VmsStatusBadge status={visit.status} />
              {visit.group && <div className="text-xs opacity-70">Group: {visit.group}</div>}
            </div>
          </div>

          {visit.correction_note && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300">
              <strong>Returned for correction:</strong> {visit.correction_note}
            </div>
          )}

          <dl className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
            {facts.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3 border-b border-slate-100 pb-1.5 dark:border-white/5">
                <dt className="opacity-60">{label}</dt>
                <dd className="text-right font-semibold">{value}</dd>
              </div>
            ))}
          </dl>

          {qr.currentData && (
            <div className="text-center text-xs">
              {/* An image, so nothing inside the SVG can run. */}
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.currentData.qr_svg)}`}
                alt={`Arrival code for visit ${qr.currentData.reference ?? ""}`}
                className="mx-auto h-44 w-44 rounded bg-white p-2"
              />
              <p className="mt-2 opacity-70">The visitor shows this on arrival. It finds the visit; it is not a pass.</p>
            </div>
          )}

          {cancelling && (
            <FormField label="Why is the visit cancelled?" required>
              <textarea value={reason} rows={2} maxLength={500} onChange={(e) => setReason(e.target.value)} className={fieldClass} />
            </FormField>
          )}
          {(problem || qr.isError) && <FormError>{problem ?? apiError(qr.error, "The arrival code isn't available.")}</FormError>}

          <div className="flex flex-wrap justify-end gap-2">
            {cancelling ? (
              <>
                <SecondaryButton onClick={() => setCancelling(false)}>Keep visit</SecondaryButton>
                <PrimaryButton icon="mdi:cancel" disabled={acting || reason.trim().length < 3} onClick={() => void run("cancel")}>
                  {acting ? "Cancelling…" : "Cancel visit"}
                </PrimaryButton>
              </>
            ) : (
              <>
                <SecondaryButton icon="mdi:qrcode" disabled={qr.isFetching} onClick={() => void getQr(visit.id)}>
                  Arrival code
                </SecondaryButton>
                {visit.actions.includes("cancel") && (
                  <SecondaryButton icon="mdi:cancel" onClick={() => setCancelling(true)}>
                    Cancel visit
                  </SecondaryButton>
                )}
                {visit.actions.includes("amend") && (
                  <SecondaryButton icon="mdi:pencil-outline" onClick={() => onEdit(visit)}>
                    Edit
                  </SecondaryButton>
                )}
                {visit.actions.includes("submit") && (
                  <PrimaryButton icon="mdi:send-outline" disabled={acting} onClick={() => void run("submit")}>
                    {acting ? "Submitting…" : "Submit for approval"}
                  </PrimaryButton>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
};
