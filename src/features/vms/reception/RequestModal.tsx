import { useState } from "react";
import { useAppDispatch } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import { Modal } from "@/shared/ui/modal";
import { PrimaryButton, SecondaryButton } from "@/features/safety/components/sqUi";
import { useFieldClass } from "@/features/safety/components/sqHelpers";
import { apiError } from "@/features/generators/generatorHelpers";
import { formatVmsDateTime, formatVmsWindow } from "../vmsHelpers";
import { FormError, FormField, HostPicker, ZonePicker } from "./formBits";
import {
  useCompleteRequestMutation,
  useGetReceptionOptionsQuery,
  useRejectRequestMutation,
  type RegistrationRequest,
} from "./receptionApi";
import { fromLocalInput, toLocalInput, useReceptionPhoto } from "./receptionHelpers";

/** Turn what a visitor sent into a visit, or reject it. An invitation already has its host, category and time. */
export const RequestModal = ({ request, onClose }: { request: RegistrationRequest; onClose: () => void }) => {
  const dispatch = useAppDispatch();
  const fieldClass = useFieldClass();
  const pending = request.status === "PENDING";
  const invited = request.invitation;
  const photo = useReceptionPhoto(request.has_photo ? `requests/${request.id}/photo` : null);
  const { data: options, isError, error: optionsError } = useGetReceptionOptionsQuery(request.site_id, { skip: !pending || Boolean(invited) });
  const [complete, { isLoading: completing }] = useCompleteRequestMutation();
  const [reject, { isLoading: rejecting }] = useRejectRequestMutation();
  const [host, setHost] = useState<{ id: string; name: string } | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [until, setUntil] = useState(() => toLocalInput(new Date(Date.now() + 2 * 3_600_000)));
  const [purpose, setPurpose] = useState("");
  const [detail, setDetail] = useState("");
  const [zoneIds, setZoneIds] = useState<string[]>([]);
  const [rejectingNow, setRejectingNow] = useState(false);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const finish = async (action: () => Promise<string>) => {
    setProblem(null);
    try {
      dispatch(showToast({ type: "success", message: await action() }));
      onClose();
    } catch (err) {
      setProblem(apiError(err, "The request could not be updated."));
    }
  };

  const register = () => {
    if (!invited && (!host || !categoryId || !until)) {
      setProblem("Choose the host, category and end time.");
      return;
    }
    void finish(async () => {
      const body = invited
        ? {}
        : {
            host_id: host!.id,
            category_id: categoryId,
            window_end: fromLocalInput(until),
            ...(zoneIds.length && { zone_ids: zoneIds }),
            ...(purpose.trim() && { purpose: purpose.trim() }),
            ...(detail.trim() && { category_detail: detail.trim() }),
          };
      const visit = await complete({ id: request.id, body }).unwrap();
      return `Registered: ${visit.reference ?? "visit"}`;
    });
  };

  const facts: [string, string | null | undefined][] = [
    ["Organisation", request.organisation],
    ["Phone", request.phone],
    ["Identity document", request.id_document_type && `${request.id_document_type}${request.id_last4 ? `, ending ${request.id_last4}` : ""}`],
    ["Nationality", request.nationality],
    ["Vehicle", request.vehicle_registration],
    ["Site", request.site],
    ["Visiting", invited?.host ?? request.visiting],
    ["Category", invited?.category],
    ["Visit time", invited && formatVmsWindow(invited.window_start, invited.window_end)],
    ["Sent", formatVmsDateTime(request.created_at)],
    ["Expires", formatVmsDateTime(request.expires_at)],
    ["Rejected because", request.reject_reason],
    ["Visit", request.visit?.reference],
  ];

  return (
    <Modal open onClose={onClose} title={request.full_name || "Registration request"} className="max-w-2xl max-h-[90vh] overflow-y-auto">
      <div className="space-y-4 text-xs">
        <div className="flex gap-4">
          {photo.url && <img src={photo.url} alt="Visitor" className="h-24 w-24 shrink-0 rounded-lg object-cover" />}
          <dl className="grid flex-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {facts
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label}>
                  <dt className="opacity-60">{label}</dt>
                  <dd className="font-semibold">{value}</dd>
                </div>
              ))}
          </dl>
        </div>

        {pending && !invited && !rejectingNow && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <span className="mb-1 block font-semibold">
                Host <span className="text-red-500">*</span>
              </span>
              <HostPicker siteId={request.site_id} value={host} onChange={setHost} />
            </div>
            <FormField label="Visitor category" required>
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={fieldClass}>
                <option value="">Select…</option>
                {options?.categories
                  .filter((c) => c.walk_in_allowed)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </FormField>
            <FormField label="Until" required>
              <input type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} className={fieldClass} />
            </FormField>
            <FormField label="Purpose">
              <input type="text" value={purpose} maxLength={500} onChange={(e) => setPurpose(e.target.value)} className={fieldClass} />
            </FormField>
            <FormField label="Category details">
              <input type="text" value={detail} maxLength={120} onChange={(e) => setDetail(e.target.value)} className={fieldClass} />
            </FormField>
            {options && (
              <div className="sm:col-span-2">
                <span className="mb-1 block font-semibold">Zones they may enter</span>
                <ZonePicker zones={options.zones} value={zoneIds} onChange={setZoneIds} />
              </div>
            )}
          </div>
        )}
        {rejectingNow && (
          <FormField label="Why is it rejected?" required>
            <textarea value={reason} rows={2} maxLength={500} onChange={(e) => setReason(e.target.value)} className={fieldClass} />
          </FormField>
        )}
        {(problem || isError) && <FormError>{problem ?? apiError(optionsError, "Could not load the visitor categories.")}</FormError>}

        {pending && (
          <div className="flex justify-end gap-2">
            {rejectingNow ? (
              <>
                <SecondaryButton onClick={() => setRejectingNow(false)}>Back</SecondaryButton>
                <PrimaryButton
                  icon="mdi:close"
                  disabled={rejecting || reason.trim().length < 3}
                  onClick={() =>
                    void finish(async () => {
                      await reject({ id: request.id, reason: reason.trim() }).unwrap();
                      return "Request rejected.";
                    })
                  }
                >
                  Reject request
                </PrimaryButton>
              </>
            ) : (
              <>
                <SecondaryButton icon="mdi:close" onClick={() => setRejectingNow(true)}>
                  Reject
                </SecondaryButton>
                <PrimaryButton icon="mdi:check" disabled={completing} onClick={register}>
                  {completing ? "Registering…" : "Register visit"}
                </PrimaryButton>
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
