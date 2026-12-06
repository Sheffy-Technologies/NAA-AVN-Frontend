import { createApi } from "@reduxjs/toolkit/query/react";
import { axiosBaseQuery } from "@/shared/api/baseQuery";

/**
 * Simulator log. The option lists (aircraft, device, training, exercise,
 * conditions, crew role) come from the server (SimulatorSession::options()),
 * so the dropdowns and the validation can't drift apart.
 *
 * Simulator hours are a separate total and never count as flight hours.
 */

export type SimOption = { value: string; label: string };

export type SimulatorOptions = {
  aircraft: { value: string; label: string; types: SimOption[] }[];
  device_types: SimOption[];
  training_types: SimOption[];
  exercise_types: SimOption[];
  light_conditions: SimOption[];
  met_conditions: SimOption[];
  crew_roles: SimOption[];
};

export type SimulatorSession = {
  id: number;
  personnel_id: number;
  session_date: string;
  instructor_id: number | null;
  instructor_name: string | null;
  instructor_display: string | null;
  aircraft_category: string;
  aircraft_type: string;
  device_type: string;
  training_type: string;
  exercise_type: string;
  light_condition: string;
  met_condition: string;
  crew_role: string;
  duration_hours: number;
  authenticated: boolean;
  authenticated_by: string | null;
  authenticated_at: string | null;
  signature_url_path: string | null;
  remarks: string | null;
  recorded_by_name: string | null;
  created_at: string;
  personnel: { id: number; name: string | null; service_number: string | null; unit: string | null } | null;
  labels: {
    aircraft_category: string;
    aircraft_type: string;
    device_type: string;
    training_type: string;
    exercise_type: string;
    simulated_conditions: string;
    crew_role: string;
  };
};

export type SimBreakdownRow = { value: string; label: string; sessions: number; hours: number };

export type SimulatorSummary = {
  sessions: number;
  hours: number;
  authenticated: number;
  by_device_type: SimBreakdownRow[];
  by_aircraft_category: SimBreakdownRow[];
  by_aircraft_type: SimBreakdownRow[];
  by_training_type: SimBreakdownRow[];
};

export type SimulatorFilters = {
  personnel_id?: number;
  units?: number[];
  q?: string;
  from?: string;
  to?: string;
  aircraft_category?: string;
  aircraft_type?: string;
  device_type?: string;
  training_type?: string;
  exercise_type?: string;
  crew_role?: string;
  authenticated?: "true" | "false";
  page?: number;
  per_page?: number;
};

export type SimulatorListResponse = {
  data: SimulatorSession[];
  summary: SimulatorSummary;
  current_page: number;
  last_page: number;
  total: number;
  per_page: number;
};

export type SimulatorSessionInput = {
  personnel_id?: number;
  session_date: string;
  instructor_id: number | null;
  instructor_name: string | null;
  aircraft_category: string;
  aircraft_type: string;
  device_type: string;
  training_type: string;
  exercise_type: string;
  light_condition: string;
  met_condition: string;
  crew_role: string;
  duration_hours: number;
  remarks: string | null;
  /** PNG data URL from the signature pad; null removes the authentication; omit to leave it. */
  authentication_signature?: string | null;
  authenticated_by?: string | null;
};

const clean = (params: SimulatorFilters) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0)));

export const simulatorApi = createApi({
  reducerPath: "simulatorApi",
  baseQuery: axiosBaseQuery(),
  tagTypes: ["SimulatorSession", "MySimulatorSession"],
  endpoints: (builder) => ({
    getSimulatorOptions: builder.query<SimulatorOptions, void>({
      query: () => ({ url: "/simulator-sessions/options", method: "GET" }),
      keepUnusedDataFor: 3600,
    }),

    getSimulatorSessions: builder.query<SimulatorListResponse, SimulatorFilters>({
      query: (params) => ({ url: "/simulator-sessions", method: "GET", params: clean(params) }),
      providesTags: [{ type: "SimulatorSession", id: "LIST" }],
    }),

    createSimulatorSession: builder.mutation<SimulatorSession, SimulatorSessionInput>({
      query: (data) => ({ url: "/simulator-sessions", method: "POST", data }),
      invalidatesTags: [{ type: "SimulatorSession", id: "LIST" }, { type: "MySimulatorSession", id: "LIST" }],
    }),

    updateSimulatorSession: builder.mutation<SimulatorSession, { id: number; data: Partial<SimulatorSessionInput> }>({
      query: ({ id, data }) => ({ url: `/simulator-sessions/${id}`, method: "PUT", data }),
      invalidatesTags: [{ type: "SimulatorSession", id: "LIST" }, { type: "MySimulatorSession", id: "LIST" }],
    }),

    deleteSimulatorSession: builder.mutation<void, number>({
      query: (id) => ({ url: `/simulator-sessions/${id}`, method: "DELETE" }),
      invalidatesTags: [{ type: "SimulatorSession", id: "LIST" }, { type: "MySimulatorSession", id: "LIST" }],
    }),

    // Self-service: the signed-in user's own log (needs a linked personnel record, no permission).
    getMySimulatorSessions: builder.query<{ data: SimulatorSession[]; summary: SimulatorSummary }, void>({
      query: () => ({ url: "/auth/me/simulator-sessions", method: "GET" }),
      providesTags: [{ type: "MySimulatorSession", id: "LIST" }],
    }),

    createMySimulatorSession: builder.mutation<SimulatorSession, SimulatorSessionInput>({
      query: (data) => ({ url: "/auth/me/simulator-sessions", method: "POST", data }),
      invalidatesTags: [{ type: "MySimulatorSession", id: "LIST" }, { type: "SimulatorSession", id: "LIST" }],
    }),

    updateMySimulatorSession: builder.mutation<SimulatorSession, { id: number; data: Partial<SimulatorSessionInput> }>({
      query: ({ id, data }) => ({ url: `/auth/me/simulator-sessions/${id}`, method: "PUT", data }),
      invalidatesTags: [{ type: "MySimulatorSession", id: "LIST" }, { type: "SimulatorSession", id: "LIST" }],
    }),

    deleteMySimulatorSession: builder.mutation<void, number>({
      query: (id) => ({ url: `/auth/me/simulator-sessions/${id}`, method: "DELETE" }),
      invalidatesTags: [{ type: "MySimulatorSession", id: "LIST" }, { type: "SimulatorSession", id: "LIST" }],
    }),
  }),
});

export const {
  useGetSimulatorOptionsQuery,
  useGetSimulatorSessionsQuery,
  useLazyGetSimulatorSessionsQuery,
  useCreateSimulatorSessionMutation,
  useUpdateSimulatorSessionMutation,
  useDeleteSimulatorSessionMutation,
  useGetMySimulatorSessionsQuery,
  useCreateMySimulatorSessionMutation,
  useUpdateMySimulatorSessionMutation,
  useDeleteMySimulatorSessionMutation,
} = simulatorApi;
