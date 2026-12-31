import { vmsApi } from "../api";

/**
 * Reception: registers visitors in the external VMS through the backend
 * (VmsReceptionController). Everything needs `vms.reception`.
 */

export type VmsRef = { id: string; name: string };

export type DeskItem = {
  id: string;
  reference: string | null;
  visitor: string | null;
  organization: string | null;
  host: string | null;
  category: string | null;
  status: string | null;
  mode: string | null;
  group: string | null;
  window_start: string | null;
  window_end: string | null;
  arrived_at: string | null;
  checked_in_at: string | null;
  pass_number: string | null;
  overdue: boolean;
};

export type WaitingItem = {
  id: string;
  reference: string | null;
  visitor: string | null;
  organization: string | null;
  host: string | null;
  category: string | null;
  status: string | null;
  approval_state: string | null;
  clearance_state: string | null;
  returned_for_correction: boolean;
  registered_at: string | null;
  window_end: string | null;
};

export type ReceptionDesk = {
  sites: VmsRef[];
  site: VmsRef | null;
  expected: DeskItem[];
  at_kiosk: DeskItem[];
  on_site: DeskItem[];
  waiting: WaitingItem[];
  truncated: { expected: boolean; on_site: boolean };
};

/** Field names as the VMS lists them in a category's required fields. */
export type RequiredField =
  | "fullName"
  | "idDocumentType"
  | "idDocumentNumber"
  | "phone"
  | "organisation"
  | "nationality"
  | "photoRef"
  | "vehicleRegistration"
  | "purpose"
  | "zones"
  | "categoryDetail";

export type VisitorCategory = {
  id: string;
  name: string;
  description: string | null;
  required_fields: RequiredField[];
  id_document_types: VmsRef[];
  walk_in_allowed: boolean;
  escort_required: boolean;
  max_visit_minutes: number | null;
};

export type ReceptionOptions = { categories: VisitorCategory[]; zones: VmsRef[] };

export type VmsHost = { id: string; name: string | null; appointment: string | null; unit: string | null };

export type VisitorPayload = {
  full_name?: string | null;
  id_document_type_id?: string | null;
  id_document_number?: string | null;
  phone?: string | null;
  organisation?: string | null;
  nationality?: string | null;
  vehicle_registration?: string | null;
  photo_id?: string | null;
};

export type RegisterPayload = {
  mode: "PRE_REGISTERED" | "WALK_IN";
  category_id: string;
  site_id: string;
  host_id: string;
  purpose?: string | null;
  category_detail?: string | null;
  zone_ids: string[];
  window_start: string | null;
  window_end: string;
  group_name?: string | null;
  visitors: VisitorPayload[];
  submit: boolean;
};

export type AmendPayload = {
  expected_version: number;
  host_id?: string;
  purpose?: string | null;
  category_detail?: string | null;
  zone_ids?: string[];
  window_start?: string;
  window_end?: string;
  visitor?: VisitorPayload;
};

export type VisitResult = { id: string; reference: string | null; status: string | null };

export type ReceptionVisit = {
  id: string;
  reference: string | null;
  host: string | null;
  category: string | null;
  site: string | null;
  group: string | null;
  mode: "PRE_REGISTERED" | "WALK_IN" | null;
  status: string | null;
  approval_state: string | null;
  clearance_state: string | null;
  window_start: string | null;
  window_end: string | null;
  version: number;
  category_id: string;
  site_id: string;
  host_id: string;
  visitor: {
    full_name: string | null;
    id_document_type_id: string | null;
    id_document_type: string | null;
    id_last4: string | null;
    phone: string | null;
    organisation: string | null;
    nationality: string | null;
    vehicle_registration: string | null;
    photo_id: string | null;
  };
  purpose: string | null;
  category_detail: string | null;
  zones: VmsRef[];
  registered_at: string | null;
  correction_note: string | null;
  actions: ("amend" | "submit" | "cancel")[];
};

export type RequestStatus = "PENDING" | "COMPLETED" | "REJECTED" | "EXPIRED";

export type RegistrationRequest = {
  id: string;
  channel: "KIOSK" | "SELF_SERVICE";
  status: RequestStatus;
  site_id: string;
  site: string | null;
  created_at: string;
  expires_at: string;
  full_name: string | null;
  organisation: string | null;
  phone: string | null;
  nationality: string | null;
  vehicle_registration: string | null;
  id_document_type: string | null;
  id_last4: string | null;
  has_photo: boolean;
  /** Who a kiosk visitor said they came to see. */
  visiting: string | null;
  invitation: { host: string | null; category: string | null; window_start: string; window_end: string } | null;
  visit: { id: string; reference: string } | null;
  reject_reason: string | null;
};

export type CompleteRequestPayload = {
  host_id?: string;
  category_id?: string;
  window_end?: string;
  zone_ids?: string[];
  purpose?: string | null;
  category_detail?: string | null;
};

export type ReturningVisitor = {
  full_name: string;
  organisation: string | null;
  phone: string | null;
  nationality: string | null;
  last_visit_at: string | null;
};

type Data<T> = { data: T };
const data = <T,>(response: Data<T>) => response.data;
const BASE = "/vms/reception";

const receptionApi = vmsApi.enhanceEndpoints({ addTagTypes: ["Desk", "ReceptionVisit", "Requests"] }).injectEndpoints({
  endpoints: (builder) => ({
    getReceptionDesk: builder.query<ReceptionDesk, string | undefined>({
      query: (siteId) => ({ url: `${BASE}/desk`, method: "GET", params: siteId ? { site_id: siteId } : {} }),
      transformResponse: data<ReceptionDesk>,
      providesTags: ["Desk"],
    }),
    getReceptionOptions: builder.query<ReceptionOptions, string>({
      query: (siteId) => ({ url: `${BASE}/options`, method: "GET", params: { site_id: siteId } }),
      transformResponse: data<ReceptionOptions>,
    }),
    getVmsHosts: builder.query<VmsHost[], { siteId: string; search: string }>({
      query: ({ siteId, search }) => ({
        url: `${BASE}/hosts`,
        method: "GET",
        params: { site_id: siteId, ...(search && { search }) },
      }),
      transformResponse: data<VmsHost[]>,
    }),
    lookupVisitor: builder.mutation<ReturningVisitor | null, { id_document_type_id: string; id_document_number: string }>({
      query: (body) => ({ url: `${BASE}/visitor-lookup`, method: "POST", data: body }),
      transformResponse: data<ReturningVisitor | null>,
    }),
    uploadVisitorPhoto: builder.mutation<{ id: string }, Blob>({
      query: (photo) => {
        const form = new FormData();
        form.append("photo", photo, "visitor.jpg");
        return { url: `${BASE}/photos`, method: "POST", data: form };
      },
      transformResponse: data<{ id: string }>,
    }),
    getReceptionVisit: builder.query<ReceptionVisit, string>({
      query: (id) => ({ url: `${BASE}/visits/${id}`, method: "GET" }),
      transformResponse: data<ReceptionVisit>,
      providesTags: ["ReceptionVisit"],
      // Personal details: not kept once the window is closed.
      keepUnusedDataFor: 0,
    }),
    registerVisit: builder.mutation<{ group_id: string | null; visits: VisitResult[] }, RegisterPayload & { idempotency_key: string }>({
      query: (body) => ({ url: `${BASE}/visits`, method: "POST", data: body }),
      transformResponse: data<{ group_id: string | null; visits: VisitResult[] }>,
      invalidatesTags: ["Desk"],
    }),
    amendVisit: builder.mutation<VisitResult, { id: string; body: AmendPayload & { idempotency_key: string } }>({
      query: ({ id, body }) => ({ url: `${BASE}/visits/${id}`, method: "PUT", data: body }),
      transformResponse: data<VisitResult>,
      invalidatesTags: ["Desk", "ReceptionVisit"],
    }),
    actOnVisit: builder.mutation<
      VisitResult,
      { id: string; action: "submit" | "cancel"; expected_version: number; reason?: string; idempotency_key: string }
    >({
      query: ({ id, action, ...body }) => ({ url: `${BASE}/visits/${id}/${action}`, method: "POST", data: body }),
      transformResponse: data<VisitResult>,
      invalidatesTags: ["Desk", "ReceptionVisit"],
    }),
    getArrivalQr: builder.query<
      { reference: string | null; qr_svg: string; site: string | null; window_start: string | null; window_end: string | null },
      string
    >({
      query: (id) => ({ url: `${BASE}/visits/${id}/arrival-qr`, method: "GET" }),
      transformResponse: (response: Data<{ reference: string | null; qr_svg: string; site: string | null; window_start: string | null; window_end: string | null }>) =>
        response.data,
    }),
    getRegistrationRequests: builder.query<RegistrationRequest[], RequestStatus>({
      query: (status) => ({ url: `${BASE}/requests`, method: "GET", params: { status } }),
      transformResponse: data<RegistrationRequest[]>,
      providesTags: ["Requests"],
    }),
    completeRequest: builder.mutation<VisitResult, { id: string; body: CompleteRequestPayload }>({
      query: ({ id, body }) => ({ url: `${BASE}/requests/${id}/complete`, method: "POST", data: body }),
      transformResponse: data<VisitResult>,
      invalidatesTags: ["Desk", "Requests"],
    }),
    rejectRequest: builder.mutation<{ id: string }, { id: string; reason: string }>({
      query: ({ id, reason }) => ({ url: `${BASE}/requests/${id}/reject`, method: "POST", data: { reason } }),
      transformResponse: data<{ id: string }>,
      invalidatesTags: ["Requests"],
    }),
  }),
});

export const {
  useGetReceptionDeskQuery,
  useGetReceptionOptionsQuery,
  useGetVmsHostsQuery,
  useLookupVisitorMutation,
  useUploadVisitorPhotoMutation,
  useGetReceptionVisitQuery,
  useRegisterVisitMutation,
  useAmendVisitMutation,
  useActOnVisitMutation,
  useLazyGetArrivalQrQuery,
  useGetRegistrationRequestsQuery,
  useCompleteRequestMutation,
  useRejectRequestMutation,
} = receptionApi;
