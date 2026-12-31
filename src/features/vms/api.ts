import { createApi } from "@reduxjs/toolkit/query/react";
import { axiosBaseQuery } from "@/shared/api/baseQuery";

/**
 * Visitor Management: read-only data from the external VMS, proxied and cached
 * by the backend (VmsController / VmsClient). Everything here needs `vms.view`;
 * reception's endpoints are in reception/receptionApi.ts.
 *
 * The VMS doesn't document its status values, so they are plain strings here.
 */

export type VmsPagination = { page: number; limit: number; total: number; total_pages: number };

export type VmsVisit = {
  id: string;
  reference: string | null;
  visitor: string | null;
  organization: string | null;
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
};

export type VmsVisitDetails = VmsVisit & {
  purpose: string | null;
  zones: string[];
  registered_at: string | null;
  checked_in_at: string | null;
  gate: string | null;
  escort: string | null;
  checked_out_at: string | null;
  passes: { number: string | null; status: string | null; issued_at: string | null; expires_at: string | null }[];
};

export type VmsOnSite = {
  id: string;
  reference: string | null;
  visitor: string | null;
  organization: string | null;
  host: string | null;
  category: string | null;
  site: string;
  checked_in_at: string | null;
  window_end: string | null;
  pass_number: string | null;
  escort: string | null;
  overdue: boolean;
};

export type VmsCount = { name: string; count: number };

export type VmsSummary = {
  fetched_at: string | null;
  /** True when the period holds more visits than the backend reads for the summary. */
  truncated: boolean;
  visits_in_vms: number;
  visits_read: number;
  timezone: string;
  /** The period actually used: the last 30 days when none was asked for. */
  filters: { from: string; to: string; site_id: string | null };
  sites: { id: string; name: string }[];
  /** The VMS's live counts, for the chosen site or all of them. */
  today: { on_site: number; expected: number; arrived: number; departed: number; overdue: number };
  by_site: {
    id: string;
    name: string;
    on_site: number;
    expected_today: number;
    arrived_today: number;
    departed_today: number;
    overdue: number;
  }[];
  on_site_now: VmsOnSite[];
  visits: number;
  unique_visitors: number;
  by_status: VmsCount[];
  by_category: VmsCount[];
  by_day: { date: string; count: number }[];
  top_hosts: VmsCount[];
  top_organizations: VmsCount[];
  recent_visits: VmsVisit[];
};

export type VmsSummaryParams = {
  from?: string;
  to?: string;
  site_id?: string;
  /** Any non-zero value (a timestamp) makes the backend re-read the VMS instead of using its cache. */
  refresh?: number;
};

export type VmsVisitsParams = {
  page?: number;
  limit?: number;
  status?: string;
  site_id?: string;
  from?: string;
  to?: string;
  search?: string;
};

type Paged<T> = { data: T[]; pagination: VmsPagination | null };

const clean = <T extends Record<string, unknown>>(params: T) =>
  Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== "" && value !== false));

export const vmsApi = createApi({
  reducerPath: "vmsApi",
  baseQuery: axiosBaseQuery(),
  // The backend caches VMS responses for a minute; no need to refetch more often.
  keepUnusedDataFor: 60,
  endpoints: (builder) => ({
    getVmsSummary: builder.query<VmsSummary, VmsSummaryParams | void>({
      query: (params) => ({
        url: "/vms/summary",
        method: "GET",
        params: clean({ ...(params ?? {}), refresh: params?.refresh ? 1 : undefined }),
      }),
      transformResponse: (response: { data: VmsSummary }) => response.data,
    }),
    getVmsVisits: builder.query<Paged<VmsVisit>, VmsVisitsParams>({
      query: (params) => ({ url: "/vms/visits", method: "GET", params: clean(params) }),
    }),
    getVmsVisit: builder.query<VmsVisitDetails, string>({
      query: (id) => ({ url: `/vms/visits/${id}`, method: "GET" }),
      transformResponse: (response: { data: VmsVisitDetails }) => response.data,
    }),
  }),
});

export const {
  useGetVmsSummaryQuery,
  useGetVmsVisitsQuery,
  useGetVmsVisitQuery,
} = vmsApi;

/** The backend's error message, e.g. "The visitor management system is unavailable right now." */
export const vmsErrorMessage = (error: unknown): string => {
  const data = (error as { data?: unknown } | undefined)?.data;
  if (data && typeof data === "object" && "message" in data && typeof data.message === "string") {
    return data.message;
  }
  return "Could not load data from the visitor management system.";
};
