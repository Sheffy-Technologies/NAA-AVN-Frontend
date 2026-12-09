import { createApi } from "@reduxjs/toolkit/query/react";
import { axiosBaseQuery } from "@/shared/api/baseQuery";

export type PermissionName = string;

export type ActivityLog = {
  id: number;
  event?: string | null;
  action?: string | null;
  description?: string | null;
  user_type?: string | null;
  device_code?: string | null;
  causer?: {
    id?: number;
    firstname?: string | null;
    lastname?: string | null;
    username?: string | null;
    email?: string | null;
    phone_number?: string | null;
    email_verified_at?: string | null;
    otp?: string | null;
    created_at?: string | null;
    updated_at?: string | null;
  } | null;
  unit?: {
    id?: number;
    name?: string | null;
  } | null;
  user?: {
    id?: number;
    name?: string | null;
    firstname?: string | null;
    lastname?: string | null;
    othernames?: string | null;
  } | null;
  name?: string | null;
  created_at?: string | null;
  date?: string | null;
  time?: string | null;
  causer_name?: string | null;
  subject_label?: string | null;
  subject_type?: string | null;
};

export type Device = {
  id: number;
  name?: string | null;
  device_name?: string | null;
  code?: string | null;
  device_code?: string | null;
  type?: string | null;
  device_type?: string | null;
  status?: string | null;
  is_active?: number | boolean | string | null;
  unit?: {
    id?: number;
    name?: string | null;
  } | null;
  last_seen_at?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
};

export type UpdateDeviceStatusPayload = {
  id: number;
  is_active: 1 | 0;
};

export type RoleRecord = {
  id: number;
  name: string;
  guard_name?: string;
  permissions?: Array<{
    id?: number;
    name: PermissionName;
    guard_name?: string;
  }>;
};

export type PermissionCatalog = {
  guard_name: string;
  permissions: PermissionName[];
  defined_permissions: PermissionName[];
};

export type CreateRolePayload = {
  name: string;
  permissions?: PermissionName[];
};

export type SyncRolePermissionsPayload = {
  roleId: number;
  permissions: PermissionName[];
};

export type UserRoleAssignment = {
  user: {
    id: number;
    firstname?: string | null;
    lastname?: string | null;
    username?: string | null;
    email?: string | null;
    phone_number?: string | null;
  };
  roles: string[];
  permissions: PermissionName[];
};

export type SyncUserRolesPayload = {
  userId: number;
  roles: string[];
};

export type UnitRecord = {
  id: number;
  name: string;
};

export type UserUnitAssignment = {
  user: {
    id: number;
    firstname?: string | null;
    lastname?: string | null;
    username?: string | null;
    email?: string | null;
    phone_number?: string | null;
  };
  units: UnitRecord[];
};

export type SyncUserUnitsPayload = {
  userId: number;
  units: number[];
};

export type MeResponse = {
  id: string | number;
  firstname?: string | null;
  lastname?: string | null;
  username?: string | null;
  email?: string | null;
  phone_number?: string | null;
  roles: Array<{ id?: number; name: string; guard_name?: string }>;
  role_names: string[];
  permissions: string[];
  /** The personnel record linked to this login, if an admin has linked one. */
  personnel_id?: number | null;
};

export type ActivityLogFilters = {
  page?: number;
  per_page?: number;
  event?: string;
  causer_id?: number;
  subject_type?: string;
  date_from?: string;
  date_to?: string;
};

export type ActivitySubjectType = {
  value: string;
  label: string;
};

export type PaginatedActivityLogs = {
  data: ActivityLog[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
};

type ActivityLogApiResponse =
  | ActivityLog[]
  | PaginatedActivityLogs
  | {
      data?: ActivityLog[];
      results?: ActivityLog[];
      logs?: ActivityLog[];
    };

type DeviceApiResponse =
  | Device[]
  | {
      data?: Device[];
      results?: Device[];
      devices?: Device[];
    };

type RolesApiResponse =
  | RoleRecord[]
  | {
      data?: RoleRecord[];
      results?: RoleRecord[];
      roles?: RoleRecord[];
    };

export type SystemSettings = {
  otp_login_enabled?: boolean;
  pass_interval_months?: number;
  long_course_months?: number;
  [key: string]: unknown;
};

export type SystemSettingsResponse = {
  data: SystemSettings;
};

export type UpdateSystemSettingsPayload = Partial<SystemSettings>;

export const securityApi = createApi({
  reducerPath: "securityApi",
  baseQuery: axiosBaseQuery(),
  tagTypes: ["ActivityLog", "Device", "Role", "Permission", "UserRole", "UserUnit", "SystemSettings"],
  endpoints: (builder) => ({
    getActivityLogs: builder.query<PaginatedActivityLogs, ActivityLogFilters | void>({
      query: (filters) => ({
        url: "/activity/logs",
        method: "GET",
        params: filters || undefined,
      }),
      providesTags: ["ActivityLog"],
      transformResponse: (response: ActivityLogApiResponse): PaginatedActivityLogs => {
        if (Array.isArray(response)) {
          return {
            data: response,
            current_page: 1,
            last_page: 1,
            per_page: response.length,
            total: response.length,
          };
        }

        if ("current_page" in response && Array.isArray(response.data)) {
          const data = response.data;
          return {
            data,
            current_page: response.current_page ?? 1,
            last_page: response.last_page ?? 1,
            per_page: response.per_page ?? data.length,
            total: response.total ?? data.length,
          };
        }

        const fallback = response as {
          data?: ActivityLog[];
          results?: ActivityLog[];
          logs?: ActivityLog[];
        };
        const data = fallback.data || fallback.results || fallback.logs || [];
        return { data, current_page: 1, last_page: 1, per_page: data.length, total: data.length };
      },
    }),
    getActivitySubjectTypes: builder.query<ActivitySubjectType[], void>({
      query: () => ({
        url: "/activity/subject-types",
        method: "GET",
      }),
    }),
    getDevices: builder.query<Device[], void>({
      query: () => ({
        url: "/devices",
        method: "GET",
      }),
      providesTags: ["Device"],
      transformResponse: (response: DeviceApiResponse) => {
        if (Array.isArray(response)) return response;
        return response.data || response.results || response.devices || [];
      },
    }),
    updateDeviceStatus: builder.mutation<Device, UpdateDeviceStatusPayload>({
      query: ({ id, is_active }) => ({
        url: `/devices/${id}`,
        method: "PUT",
        data: { is_active },
      }),
      invalidatesTags: ["Device"],
    }),
    getRoles: builder.query<RoleRecord[], void>({
      query: () => ({
        url: "/roles",
        method: "GET",
      }),
      providesTags: ["Role"],
      transformResponse: (response: RolesApiResponse) => {
        if (Array.isArray(response)) return response;
        return response.data || response.results || response.roles || [];
      },
    }),
    createRole: builder.mutation<RoleRecord, CreateRolePayload>({
      query: (data) => ({
        url: "/roles",
        method: "POST",
        data,
      }),
      invalidatesTags: ["Role", "Permission"],
    }),
    syncRolePermissions: builder.mutation<RoleRecord, SyncRolePermissionsPayload>({
      query: ({ roleId, permissions }) => ({
        url: `/roles/${roleId}/permissions`,
        method: "PUT",
        data: { permissions },
      }),
      invalidatesTags: ["Role", "UserRole"],
    }),
    getPermissions: builder.query<PermissionCatalog, void>({
      query: () => ({
        url: "/permissions",
        method: "GET",
      }),
      providesTags: ["Permission"],
    }),
    getUserRoles: builder.query<UserRoleAssignment, number>({
      query: (userId) => ({
        url: `/users/${userId}/roles`,
        method: "GET",
      }),
      providesTags: (_result, _error, userId) => [{ type: "UserRole", id: userId }],
    }),
    syncUserRoles: builder.mutation<UserRoleAssignment, SyncUserRolesPayload>({
      query: ({ userId, roles }) => ({
        url: `/users/${userId}/roles`,
        method: "PUT",
        data: { roles },
      }),
      invalidatesTags: (_result, _error, { userId }) => [
        "Role",
        { type: "UserRole", id: userId },
      ],
    }),
    getUserUnits: builder.query<UserUnitAssignment, number>({
      query: (userId) => ({
        url: `/users/${userId}/units`,
        method: "GET",
      }),
      providesTags: (_result, _error, userId) => [{ type: "UserUnit", id: userId }],
    }),
    syncUserUnits: builder.mutation<UserUnitAssignment, SyncUserUnitsPayload>({
      query: ({ userId, units }) => ({
        url: `/users/${userId}/units`,
        method: "PUT",
        data: { units },
      }),
      invalidatesTags: (_result, _error, { userId }) => [
        { type: "UserUnit", id: userId },
      ],
    }),
    getMe: builder.query<MeResponse, void>({
      query: () => ({
        url: "/auth/me",
        method: "GET",
      }),
    }),
    getSystemSettings: builder.query<SystemSettings, void>({
      query: () => ({
        url: "/system-settings",
        method: "GET",
      }),
      providesTags: ["SystemSettings"],
      transformResponse: (response: SystemSettingsResponse | SystemSettings) => {
        if (response && typeof response === "object" && "data" in response) {
          return (response as SystemSettingsResponse).data ?? {};
        }
        return (response as SystemSettings) ?? {};
      },
    }),
    updateSystemSettings: builder.mutation<SystemSettings, UpdateSystemSettingsPayload>({
      query: (data) => ({
        url: "/system-settings",
        method: "PUT",
        data,
      }),
      invalidatesTags: ["SystemSettings"],
      transformResponse: (response: SystemSettingsResponse | SystemSettings) => {
        if (response && typeof response === "object" && "data" in response) {
          return (response as SystemSettingsResponse).data ?? {};
        }
        return (response as SystemSettings) ?? {};
      },
    }),
  }),
});

export const {
  useGetActivityLogsQuery,
  useGetActivitySubjectTypesQuery,
  useGetDevicesQuery,
  useUpdateDeviceStatusMutation,
  useGetRolesQuery,
  useCreateRoleMutation,
  useSyncRolePermissionsMutation,
  useGetPermissionsQuery,
  useGetUserRolesQuery,
  useSyncUserRolesMutation,
  useGetUserUnitsQuery,
  useSyncUserUnitsMutation,
  useGetMeQuery,
  useGetSystemSettingsQuery,
  useUpdateSystemSettingsMutation,
} = securityApi;
