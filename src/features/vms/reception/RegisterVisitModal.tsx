import { useState } from "react";
import { cn } from "@/shared/utils/cn";
import { useTheme } from "@/context/ThemeContext";
import { useAppDispatch } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import { Modal } from "@/shared/ui/modal";
import { PrimaryButton, SecondaryButton } from "@/features/safety/components/sqUi";
import { useFieldClass } from "@/features/safety/components/sqHelpers";
import { apiError } from "@/features/generators/generatorHelpers";
import { formatMinutes } from "../vmsHelpers";
import {
  useAmendVisitMutation,
  useGetReceptionOptionsQuery,
  useRegisterVisitMutation,
  type AmendPayload,
  type ReceptionVisit,
  type RegisterPayload,
  type VmsRef,
} from "./receptionApi";
import { FormError, FormField, HostPicker, ZonePicker } from "./formBits";
import { VisitorFields } from "./VisitorFields";
import { emptyVisitor, missingFromVisit, missingFromVisitor, visitorPayload, type VisitorForm } from "./visitorForm";
import { fromLocalInput, toLocalInput, useIdempotencyKey } from "./receptionHelpers";

type Mode = RegisterPayload["mode"];

const MAX_VISITORS = 50;
const hoursFromNow = (hours: number) => toLocalInput(new Date(Date.now() + hours * 3_600_000));

const visitorFromVisit = ({ visitor }: ReceptionVisit): VisitorForm => ({
  full_name: visitor.full_name ?? "",
  id_document_type_id: visitor.id_document_type_id ?? "",
  id_document_number: "",
  phone: visitor.phone ?? "",
  organisation: visitor.organisation ?? "",
  nationality: visitor.nationality ?? "",
  vehicle_registration: visitor.vehicle_registration ?? "",
  photo_id: visitor.photo_id,
});

/** Register a visitor or a group in the VMS, or correct a registration (`visit`). */
export const RegisterVisitModal = ({
  mode: initialMode = "PRE_REGISTERED",
  sites,
  siteId: initialSiteId = "",
  visit,
  onClose,
}: {
  mode?: Mode;
  sites: VmsRef[];
  siteId?: string;
  visit?: ReceptionVisit;
  onClose: () => void;
}) => {
  const { isDark } = useTheme();
  const dispatch = useAppDispatch();
  const fieldClass = useFieldClass();
  const idempotencyKey = useIdempotencyKey();
  const [register, { isLoading: registering }] = useRegisterVisitMutation();
  const [amend, { isLoading: amending }] = useAmendVisitMutation();
  const saving = registering || amending;
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<Mode>(visit?.mode ?? initialMode);
  const [siteId, setSiteId] = useState(visit?.site_id ?? initialSiteId);
  const [categoryId, setCategoryId] = useState(visit?.category_id ?? "");
  const [host, setHost] = useState(visit ? { id: visit.host_id, name: visit.host ?? "Officer" } : null);
  const [v, setV] = useState({
    purpose: visit?.purpose ?? "",
    category_detail: visit?.category_detail ?? "",
    zone_ids: visit?.zones.map((z) => z.id) ?? [],
    window_start: visit ? toLocalInput(visit.window_start) : hoursFromNow(1),
    window_end: visit ? toLocalInput(visit.window_end) : hoursFromNow(3),
    group_name: "",
  });
  const set = (changes: Partial<typeof v>) => setV((p) => ({ ...p, ...changes }));
  const [visitors, setVisitors] = useState<VisitorForm[]>([visit ? visitorFromVisit(visit) : emptyVisitor()]);

  const { data: options, isFetching, isError, error: optionsError } = useGetReceptionOptionsQuery(siteId, { skip: !siteId });
  const categories = (options?.categories ?? []).filter((c) => visit || mode === "PRE_REGISTERED" || c.walk_in_allowed);
  const category = categories.find((c) => c.id === categoryId);
  const walkIn = mode === "WALK_IN";

  /** What still has to be put right before sending. A draft only needs the basics. */
  const problem = (draft: boolean, now: number): string | null => {
    if (!siteId) return "Choose a site.";
    if (!category) return "Choose a visitor category.";
    if (!host) return "Choose the host being visited.";
    if (!v.window_end || (!walkIn && !v.window_start)) return "Give the time of the visit.";
    const start = walkIn && !visit ? now : new Date(v.window_start).getTime();
    const end = new Date(v.window_end).getTime();
    if (end <= start) return "The visit must end after it starts.";
    if (end <= now) return "The visit's end time has already passed.";
    if (category.max_visit_minutes && (end - start) / 60_000 > category.max_visit_minutes) {
      return `${category.name} visits can last ${formatMinutes(category.max_visit_minutes)} at most.`;
    }
    for (const [i, visitor] of visitors.entries()) {
      const who = visitors.length > 1 ? `Visitor ${i + 1}: ` : "";
      if (!visitor.full_name.trim()) return `${who}Enter the visitor's full name.`;
      const missing = !draft && missingFromVisitor(visitor, category, Boolean(visit?.visitor.id_last4));
      if (missing) return who + missing;
    }
    return draft ? null : missingFromVisit(v, category);
  };

  const save = async (submit: boolean) => {
    const found = problem(!submit, new Date().getTime());
    setError(found);
    if (found || !host) return;

    try {
      if (visit) {
        const body = changes(visit, host.id, v, visitors[0]);
        await amend({ id: visit.id, body: { ...body, idempotency_key: idempotencyKey(body) } }).unwrap();
        dispatch(showToast({ type: "success", message: `Visit ${visit.reference ?? ""} updated.` }));
      } else {
        const body: RegisterPayload = {
          mode,
          category_id: categoryId,
          site_id: siteId,
          host_id: host.id,
          purpose: v.purpose.trim() || null,
          category_detail: v.category_detail.trim() || null,
          zone_ids: v.zone_ids,
          window_start: walkIn ? null : fromLocalInput(v.window_start),
          window_end: fromLocalInput(v.window_end),
          group_name: visitors.length > 1 ? v.group_name.trim() || null : null,
          visitors: visitors.map(visitorPayload),
          submit,
        };
        const result = await register({ ...body, idempotency_key: idempotencyKey(body) }).unwrap();
        const references = result.visits.map((r) => r.reference).join(", ");
        dispatch(showToast({ type: "success", message: `${submit ? "Registered" : "Draft saved"}: ${references}` }));
      }
      onClose();
    } catch (err) {
      setError(apiError(err, "Could not save the registration."));
    }
  };

  const section = "text-xs font-bold uppercase tracking-wide text-[#0A4D66] dark:text-[#7FD5FF]";

  return (
    <Modal
      open
      onClose={onClose}
      title={visit ? `Edit visit ${visit.reference ?? ""}` : "Register visitor"}
      className="max-w-3xl max-h-[90vh] overflow-y-auto"
    >
      <form
        onChange={() => setError(null)}
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save(true);
        }}
      >
        {!visit && (
          <div className="flex gap-2">
            {(
              [
                ["PRE_REGISTERED", "Expected visitor", "Coming later"],
                ["WALK_IN", "Walk-in", "Here now"],
              ] as const
            ).map(([value, label, hint]) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
                className={cn(
                  "flex-1 rounded-lg border px-3 py-2 text-left text-xs",
                  mode === value
                    ? "border-[#0A4D66] bg-sky-50 dark:border-[#7FD5FF] dark:bg-white/10"
                    : isDark
                      ? "border-[#0A4D66]/40"
                      : "border-slate-200",
                )}
              >
                <span className="block font-semibold">{label}</span>
                <span className="block text-[11px] opacity-60">{hint}</span>
              </button>
            ))}
          </div>
        )}

        <div className="space-y-3">
          <h3 className={section}>Visit</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Site" required>
              <select
                value={siteId}
                disabled={Boolean(visit)}
                onChange={(e) => {
                  setSiteId(e.target.value);
                  // Hosts and zones belong to a site.
                  setHost(null);
                  set({ zone_ids: [] });
                }}
                className={fieldClass}
              >
                <option value="">Select…</option>
                {(visit ? [{ id: visit.site_id, name: visit.site ?? "Site" }] : sites).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Visitor category" required hint={category?.description ?? undefined}>
              <select
                value={category ? categoryId : ""}
                disabled={Boolean(visit) || !options}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  // Each category accepts its own documents.
                  setVisitors((list) => list.map((visitor) => ({ ...visitor, id_document_type_id: "" })));
                }}
                className={fieldClass}
              >
                <option value="">{isFetching && !options ? "Loading…" : "Select…"}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FormField>
            <div className="text-xs sm:col-span-2">
              <span className="mb-1 block font-semibold">
                Host (who they are visiting) <span className="text-red-500">*</span>
              </span>
              <HostPicker siteId={siteId} value={host} onChange={(picked) => { setHost(picked); setError(null); }} />
            </div>
            {(!walkIn || visit) && (
              <FormField label="From" required>
                <input type="datetime-local" value={v.window_start} onChange={(e) => set({ window_start: e.target.value })} className={fieldClass} />
              </FormField>
            )}
            <FormField
              label="Until"
              required
              hint={category?.max_visit_minutes ? `At most ${formatMinutes(category.max_visit_minutes)}` : undefined}
            >
              <input type="datetime-local" value={v.window_end} onChange={(e) => set({ window_end: e.target.value })} className={fieldClass} />
            </FormField>
            <FormField label="Purpose" required={category?.required_fields.includes("purpose")} className="sm:col-span-2">
              <input type="text" value={v.purpose} maxLength={500} onChange={(e) => set({ purpose: e.target.value })} className={fieldClass} />
            </FormField>
            <FormField label="Category details" required={category?.required_fields.includes("categoryDetail")} className="sm:col-span-2">
              <input
                type="text"
                value={v.category_detail}
                maxLength={120}
                onChange={(e) => set({ category_detail: e.target.value })}
                className={fieldClass}
              />
            </FormField>
          </div>
          {options && (
            <div className="text-xs">
              <span className="mb-1 block font-semibold">
                Zones they may enter {category?.required_fields.includes("zones") && <span className="text-red-500">*</span>}
              </span>
              <ZonePicker zones={options.zones} value={v.zone_ids} onChange={(zone_ids) => set({ zone_ids })} />
            </div>
          )}
          {category?.escort_required && <p className="text-[11px] opacity-70">Visitors in this category must be escorted.</p>}
          {isError && <FormError>{apiError(optionsError, "Could not load the visitor categories.")}</FormError>}
        </div>

        {visitors.map((visitor, index) => (
          <div key={index} className={cn("space-y-3", index > 0 && "border-t pt-4 dark:border-[#0A4D66]/40")}>
            <div className="flex items-center justify-between">
              <h3 className={section}>{visitors.length > 1 ? `Visitor ${index + 1}` : "Visitor"}</h3>
              {visitors.length > 1 && (
                <SecondaryButton icon="mdi:close" onClick={() => setVisitors((list) => list.filter((_, i) => i !== index))}>
                  Remove
                </SecondaryButton>
              )}
            </div>
            <VisitorFields
              visitor={visitor}
              category={category}
              savedLast4={visit?.visitor.id_last4}
              onChange={(changed) => setVisitors((list) => list.map((x, i) => (i === index ? { ...x, ...changed } : x)))}
            />
          </div>
        ))}

        {!visit && visitors.length > 1 && (
          <FormField label="Group name" hint="For example the delegation or company">
            <input type="text" value={v.group_name} maxLength={120} onChange={(e) => set({ group_name: e.target.value })} className={fieldClass} />
          </FormField>
        )}
        {!visit && visitors.length < MAX_VISITORS && (
          <SecondaryButton icon="mdi:account-plus-outline" onClick={() => setVisitors((list) => [...list, emptyVisitor()])}>
            Add another visitor
          </SecondaryButton>
        )}

        {error && <FormError>{error}</FormError>}

        <div className="flex flex-wrap justify-end gap-2">
          <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
          {!visit && (
            <SecondaryButton icon="mdi:content-save-outline" disabled={saving} onClick={() => void save(false)}>
              Save draft
            </SecondaryButton>
          )}
          <PrimaryButton type="submit" icon="mdi:check" disabled={saving}>
            {saving ? "Saving…" : visit ? "Save changes" : "Register"}
          </PrimaryButton>
        </div>
      </form>
    </Modal>
  );
};

/** Only what was changed: the VMS leaves the other fields as they are. */
const changes = (
  visit: ReceptionVisit,
  hostId: string,
  v: { purpose: string; category_detail: string; zone_ids: string[]; window_start: string; window_end: string },
  visitor: VisitorForm,
): AmendPayload => {
  const body: AmendPayload = { expected_version: visit.version };
  if (hostId !== visit.host_id) body.host_id = hostId;
  if (v.purpose.trim() !== (visit.purpose ?? "")) body.purpose = v.purpose.trim() || null;
  if (v.category_detail.trim() !== (visit.category_detail ?? "")) body.category_detail = v.category_detail.trim() || null;
  const zones = (ids: string[]) => [...ids].sort().join();
  if (zones(v.zone_ids) !== zones(visit.zones.map((z) => z.id))) body.zone_ids = v.zone_ids;
  if (v.window_start !== toLocalInput(visit.window_start)) body.window_start = fromLocalInput(v.window_start);
  if (v.window_end !== toLocalInput(visit.window_end)) body.window_end = fromLocalInput(v.window_end);

  const before = visitorPayload(visitorFromVisit(visit));
  // The saved document number is never shown, so an empty box means "unchanged".
  const changed = Object.entries(visitorPayload(visitor)).filter(([key, value]) => value !== before[key as keyof typeof before]);
  if (changed.length) body.visitor = Object.fromEntries(changed);
  return body;
};
