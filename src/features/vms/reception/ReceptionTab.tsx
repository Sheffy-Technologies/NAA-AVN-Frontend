import { useState } from "react";
import { cn } from "@/shared/utils/cn";
import { useTheme } from "@/context/ThemeContext";
import { AppTabs } from "@/shared/ui/tabs/AppTabs";
import { PrimaryButton, SecondaryButton, SqPanel, SqTable, type SqColumn } from "@/features/safety/components/sqUi";
import { useFieldClass } from "@/features/safety/components/sqHelpers";
import { apiError } from "@/features/generators/generatorHelpers";
import { VmsStatusBadge } from "../components/VmsCharts";
import { formatVmsDateTime, formatVmsTime, formatVmsWindow, vmsLabel } from "../vmsHelpers";
import { FormError } from "./formBits";
import { ReceptionVisitModal } from "./ReceptionVisitModal";
import { RegisterVisitModal } from "./RegisterVisitModal";
import { RequestModal } from "./RequestModal";
import {
  useGetReceptionDeskQuery,
  useGetRegistrationRequestsQuery,
  type DeskItem,
  type ReceptionVisit,
  type RegisterPayload,
  type RegistrationRequest,
  type RequestStatus,
  type WaitingItem,
} from "./receptionApi";

type List = "expected" | "at_kiosk" | "waiting" | "on_site" | "requests";

const POLL_MS = 60_000;

const person = (name: string | null, sub: string | null) => (
  <div>
    <div className="font-semibold">{name || "—"}</div>
    {sub && <div className="text-[11px] opacity-60">{sub}</div>}
  </div>
);

const reference = { key: "reference", label: "Reference", render: (r: { reference: string | null }) => r.reference || "—" };
const visitor = {
  key: "visitor",
  label: "Visitor",
  render: (r: { visitor: string | null; organization: string | null }) => person(r.visitor, r.organization),
};
const host = { key: "host", label: "Host", render: (r: { host: string | null }) => r.host || "—" };
const category = { key: "category", label: "Category", render: (r: { category: string | null }) => r.category || "—" };

const EXPECTED: SqColumn<DeskItem>[] = [
  reference,
  visitor,
  host,
  category,
  { key: "window", label: "Visit time", render: (r) => formatVmsWindow(r.window_start, r.window_end) },
  { key: "status", label: "Status", render: (r) => <VmsStatusBadge status={r.status} /> },
];
const AT_KIOSK: SqColumn<DeskItem>[] = [
  reference,
  visitor,
  host,
  category,
  { key: "arrived", label: "Arrived", render: (r) => formatVmsTime(r.arrived_at) },
];
const ON_SITE: SqColumn<DeskItem>[] = [
  reference,
  visitor,
  host,
  { key: "in", label: "Checked in", render: (r) => formatVmsDateTime(r.checked_in_at) },
  { key: "until", label: "Until", render: (r) => formatVmsDateTime(r.window_end) },
  { key: "pass", label: "Pass", render: (r) => r.pass_number || "—" },
  { key: "overdue", label: "", render: (r) => (r.overdue ? <VmsStatusBadge status="OVERDUE" /> : null) },
];
const WAITING: SqColumn<WaitingItem>[] = [
  reference,
  visitor,
  host,
  category,
  { key: "registered", label: "Registered", render: (r) => formatVmsDateTime(r.registered_at) },
  {
    key: "waiting",
    label: "Waiting for",
    render: (r) =>
      r.returned_for_correction ? (
        <span className="font-semibold text-amber-600 dark:text-amber-400">Your correction</span>
      ) : (
        `Approval: ${vmsLabel(r.approval_state)} · Clearance: ${vmsLabel(r.clearance_state)}`
      ),
  },
];
const REQUESTS: SqColumn<RegistrationRequest>[] = [
  { key: "name", label: "Visitor", render: (r) => person(r.full_name, r.organisation) },
  { key: "channel", label: "Sent from", render: (r) => (r.channel === "KIOSK" ? "Kiosk" : "Invitation") },
  { key: "visiting", label: "Visiting", render: (r) => r.invitation?.host || r.visiting || "—" },
  { key: "site", label: "Site", render: (r) => r.site || "—" },
  { key: "sent", label: "Sent", render: (r) => formatVmsDateTime(r.created_at) },
];

/** The reception desk: register visitors and follow today's visits at a site. Needs `vms.reception`. */
export const ReceptionTab = () => {
  const { isDark } = useTheme();
  const fieldClass = useFieldClass();
  const muted = isDark ? "text-gray-400" : "text-slate-500";
  const [chosenSite, setChosenSite] = useState("");
  const [list, setList] = useState<List>("expected");
  const [requestStatus, setRequestStatus] = useState<RequestStatus>("PENDING");
  const [registering, setRegistering] = useState<RegisterPayload["mode"] | null>(null);
  const [visitId, setVisitId] = useState<string | null>(null);
  const [editing, setEditing] = useState<ReceptionVisit | null>(null);
  const [request, setRequest] = useState<RegistrationRequest | null>(null);

  const polling = { pollingInterval: POLL_MS, skipPollingIfUnfocused: true };
  const { currentData: desk, isError, error, isFetching, refetch } = useGetReceptionDeskQuery(chosenSite || undefined, polling);
  const requests = useGetRegistrationRequestsQuery(requestStatus, polling);
  const [sites, setSites] = useState(desk?.sites ?? []);
  // Keep the site list while another site's desk loads.
  if (desk && desk.sites !== sites) setSites(desk.sites);
  const siteId = chosenSite || desk?.site?.id || (sites.length === 1 ? sites[0].id : "");

  const count = (n: number | undefined) => (n ? <span className="ml-1 text-[11px] opacity-70">({n})</span> : undefined);
  const tabs = [
    { id: "expected" as const, label: "Expected", badge: count(desk?.expected.length) },
    { id: "at_kiosk" as const, label: "At kiosk", badge: count(desk?.at_kiosk.length) },
    { id: "waiting" as const, label: "Waiting", badge: count(desk?.waiting.length) },
    { id: "on_site" as const, label: "On site", badge: count(desk?.on_site.length) },
    { id: "requests" as const, label: "Requests", badge: requestStatus === "PENDING" ? count(requests.data?.length) : undefined },
  ];
  const cut = (list === "expected" && desk?.truncated.expected) || (list === "on_site" && desk?.truncated.on_site);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="w-56">
          <span className={cn("mb-1 block text-[11px] font-semibold uppercase", muted)}>Site</span>
          <select value={siteId} onChange={(e) => setChosenSite(e.target.value)} className={fieldClass}>
            {!siteId && <option value="">Select…</option>}
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <div className="ml-auto flex flex-wrap gap-2">
          <SecondaryButton
            icon="mdi:refresh"
            disabled={isFetching}
            onClick={() => {
              void refetch();
              void requests.refetch();
            }}
          >
            Refresh
          </SecondaryButton>
          <PrimaryButton icon="mdi:walk" onClick={() => setRegistering("WALK_IN")}>
            Walk-in
          </PrimaryButton>
          <PrimaryButton icon="mdi:account-plus-outline" onClick={() => setRegistering("PRE_REGISTERED")}>
            Register visitor
          </PrimaryButton>
        </div>
      </div>

      {isError && <FormError>{apiError(error, "Could not load the reception desk.")}</FormError>}

      <SqPanel>
        <AppTabs tabs={tabs} activeTab={list} onChange={setList} size="sm" className="mb-4" />
        {cut && <p className={cn("mb-3 text-xs", muted)}>The list is long, so the VMS shows only part of it.</p>}
        {list === "requests" ? (
          <>
            <label className="mb-4 block w-44">
              <span className={cn("mb-1 block text-[11px] font-semibold uppercase", muted)}>Show</span>
              <select value={requestStatus} onChange={(e) => setRequestStatus(e.target.value as RequestStatus)} className={fieldClass}>
                <option value="PENDING">Pending</option>
                <option value="COMPLETED">Completed</option>
                <option value="REJECTED">Rejected</option>
                <option value="EXPIRED">Expired</option>
              </select>
            </label>
            {requests.isError ? (
              <FormError>{apiError(requests.error, "Could not load the requests.")}</FormError>
            ) : (
              <SqTable
                rows={requests.currentData ?? []}
                loading={!requests.currentData}
                rowKey={(r) => r.id}
                onRowClick={setRequest}
                empty="No requests from invitations or kiosks."
                columns={REQUESTS}
              />
            )}
          </>
        ) : isError ? null : list === "waiting" ? (
          <SqTable
            rows={desk?.waiting ?? []}
            loading={!desk}
            rowKey={(r) => r.id}
            onRowClick={(r) => setVisitId(r.id)}
            empty="Nothing is waiting."
            columns={WAITING}
          />
        ) : (
          <SqTable
            rows={desk?.[list] ?? []}
            loading={!desk}
            rowKey={(r) => r.id}
            onRowClick={(r) => setVisitId(r.id)}
            empty={{ expected: "No visitors are expected.", at_kiosk: "Nobody is at the kiosk.", on_site: "No visitors are on site." }[list]}
            columns={{ expected: EXPECTED, at_kiosk: AT_KIOSK, on_site: ON_SITE }[list]}
          />
        )}
        <p className={cn("mt-4 text-[11px]", muted)}>
          Check-in, check-out and passes are done at the gate, in the visitor management system itself.
        </p>
      </SqPanel>

      {registering && <RegisterVisitModal mode={registering} sites={sites} siteId={siteId} onClose={() => setRegistering(null)} />}
      {editing && <RegisterVisitModal visit={editing} sites={sites} onClose={() => setEditing(null)} />}
      {visitId && (
        <ReceptionVisitModal
          visitId={visitId}
          onClose={() => setVisitId(null)}
          onEdit={(visit) => {
            setVisitId(null);
            setEditing(visit);
          }}
        />
      )}
      {request && <RequestModal request={request} onClose={() => setRequest(null)} />}
    </div>
  );
};
