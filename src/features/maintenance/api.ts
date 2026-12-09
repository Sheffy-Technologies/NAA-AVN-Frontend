import { createApi } from "@reduxjs/toolkit/query/react";
import { axiosBaseQuery } from "@/shared/api/baseQuery";
import type { MaintenanceDueItem, MaintenanceDueStatus, MaintenanceDuePartType } from "@/features/assets/api";

export type { MaintenanceDueItem, MaintenanceDueStatus, MaintenanceDuePartType };

export type MaintenanceDueResponse = {
  count: number;
  counts_by_status: {
    overdue: number;
    due_soon: number;
    ok: number;
  };
  data: MaintenanceDueItem[];
};

export type MaintenanceDueFilters = {
  asset_type?: "aircraft" | "vehicle" | "equipment";
  unit_id?: number;
  status?: MaintenanceDueStatus;
  part_type?: MaintenanceDuePartType;
};

export type UnserviceableSpareDisposition =
  | "quarantine"
  | "awaiting_mro"
  | "in_house_repair"
  | "ber_scrap"
  | "serviceable_reclaimed";

export type UnserviceableSpare = {
  id: number;
  part_name: string;
  part_number: string;
  serial_number?: string | null;
  asset_id: number;
  asset?: { id: number; name: string; tail_number?: string };
  ata_chapter_id?: number | null;
  ata_chapter?: { id: number; code?: string; name: string };
  tsn_hours?: number | null;
  tso_hours?: number | null;
  tsi_hours?: number | null;
  csn_cycles?: number | null;
  cso_cycles?: number | null;
  date_removed: string;
  removed_by_user_id?: number | null;
  removed_by?: { id: number; firstname: string; lastname: string };
  reason_for_removal: string;
  removal_remarks?: string | null;
  disposition_status: UnserviceableSpareDisposition;
  storage_location?: string | null;
  shipment_id?: number | null;
  shipment?: { id: number; tracking_number: string; carrier_name?: string; status?: string };
  created_at?: string;
  updated_at?: string;
};

export type CreateUnserviceableSparePayload = {
  part_name: string;
  part_number: string;
  serial_number?: string | null;
  asset_id: number;
  ata_chapter_id?: number | null;
  tsn_hours?: number | null;
  tso_hours?: number | null;
  tsi_hours?: number | null;
  csn_cycles?: number | null;
  cso_cycles?: number | null;
  date_removed: string;
  reason_for_removal: string;
  removal_remarks?: string | null;
  disposition_status?: UnserviceableSpareDisposition;
  storage_location?: string | null;
};

export type InspectionItemStatus = "overdue" | "due_soon" | "ok" | "not_recorded" | "not_tracked";

/** A recurring task on one aircraft (MaintenanceDueCalculator::programItemsForAssets). */
export type InspectionItem = {
  asset_id: number;
  asset_name: string;
  asset_tail_number: string | null;
  program_id: number;
  name: string;
  category: "scheduled" | "airworthiness_directive" | "service_bulletin" | null;
  reference_number: string | null;
  ata_chapter: string | null;
  interval_type: "hours" | "cycles" | "calendar" | null;
  interval_hours: number | null;
  interval_cycles: number | null;
  interval_months: number | null;
  airframe_hours_now: number;
  last_done_date: string | null;
  last_done_airframe_hours: number | null;
  last_done_cycles: number | null;
  last_work_order_id: number | null;
  next_due_hours: number | null;
  next_due_cycles: number | null;
  next_due_date: string | null;
  hours_remaining: number | null;
  cycles_remaining: number | null;
  days_remaining: number | null;
  status: InspectionItemStatus;
};

export type InspectionItemsResponse = {
  count: number;
  counts_by_status: Record<InspectionItemStatus, number>;
  data: InspectionItem[];
};

export type MaintenanceMetricsResponse = {
  reference_date: string;
  summary: {
    total_work_orders: number;
    total_work_order_tasks: number;
    total_maintenance_programs: number;
    open_defects: number;
    resolved_defects: number;
    defect_resolution_rate: number;
    compliance_completed_this_month: number;
    compliance_due_next_30_days: number;
    compliance_overdue_count?: number;
    parts_issued_count: number;
    parts_issued_cost: number;
  };
  recent: {
    work_orders: Array<{
      id: number;
      asset_id: number | null;
      title: string | null;
      reported_by: number | null;
      created_at: string | null;
    }>;
    upcoming_compliance: Array<{
      id: number;
      work_order_task_id: number | null;
      component_id: number | null;
      engine_id: number | null;
      avionics_id: number | null;
      next_due_date: string | null;
      next_due_hours: number | string | null;
      next_due_cycles?: number | string | null;
      cycles_at_completion?: number | string | null;
      completion_date: string | null;
    }>;
  };
};

export type MaintenanceProgramCategory =
  | "scheduled"
  | "airworthiness_directive"
  | "service_bulletin";

export type MaintenanceProgram = {
  id: number;
  ata_chapter_id?: number | null;
  name: string;
  category?: MaintenanceProgramCategory;
  reference_number?: string | null;
  description?: string | null;
  asset_id?: number | null;
  interval_hours?: number | null;
  interval_cycles?: number | null;
  interval_months?: number | null;
  applicability?: "component" | "engine" | "avionics";
  interval_type?: "hours" | "cycles" | "calendar";
  created_at?: string;
  updated_at?: string;
};

export type CreateMaintenanceProgramRequest = {
  ata_chapter_id: number;
  name: string;
  category?: MaintenanceProgramCategory;
  reference_number?: string | null;
  description?: string | null;
  asset_id?: number | null;
  interval_hours?: number | null;
  interval_cycles?: number | null;
  interval_months?: number | null;
  applicability: "component" | "engine" | "avionics";
  interval_type?: "hours" | "cycles" | "calendar";
};

export type UpdateMaintenanceProgramRequest = {
  id: number;
  ata_chapter_id?: number | null;
  name?: string;
  category?: MaintenanceProgramCategory;
  reference_number?: string | null;
  description?: string | null;
  asset_id?: number | null;
  interval_hours?: number | null;
  interval_cycles?: number | null;
  interval_months?: number | null;
  applicability?: "component" | "engine" | "avionics";
  interval_type?: "hours" | "cycles" | "calendar";
};

export type CreateWorkOrderRequest = {
  asset_id?: number | null;
  title: string;
  reported_by?: number | null;
  maintenance_program_ids?: number[];
  program_applicabilities?: Array<{
    program_id: number;
    component_ids?: number[];
    engine_ids?: number[];
    avionics_ids?: number[];
  }>;
  defect_ids?: number[];
  defect_applicabilities?: Array<{
    defect_id: number;
    component_id?: number | null;
    engine_id?: number | null;
    avionics_id?: number | null;
  }>;
};

export type WorkOrderTask = {
  id: number;
  work_order_id: number;
  maintenance_program_id?: number | null;
  defect_id?: number | null;
  status?: "pending" | "completed" | string;
  personnel_id?: number | null;
  assignedPersonnel?: WorkOrderTaskPersonnel[];
  assigned_personnel?: WorkOrderTaskPersonnel[];
  component_id?: number | null;
  engine_id?: number | null;
  avionics_id?: number | null;
  description?: string | null;
  task_type?: string | null;
  actual_labour_hours?: number | string | null;
  labour_rate?: number | string | null;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  program?: MaintenanceProgram | null;
  defect?: DefectRecord | null;
  maintenanceInventories?: MaintenanceInventoryRecord[];
  /** The part the task applies to (loaded on the work order). */
  component?: { id: number; part_number?: string | null; serial_number?: string | null; component_type?: { name?: string | null } | null } | null;
  engine?: { id: number; model?: string | null; serial_number?: string | null } | null;
  avionics?: { id: number; model?: string | null; serial_number?: string | null } | null;
};

export type WorkOrderTaskPersonnel = {
  id: number;
  firstname?: string | null;
  lastname?: string | null;
  othernames?: string | null;
  full_name?: string | null;
  service_number?: string | null;
  call_sign?: string | null;
  rank?: {
    id: number;
    name?: string | null;
    abbreviation?: string | null;
  } | null;
};

export type MaintenanceInventoryRecord = {
  id: number;
  work_order_task_id: number;
  inventory_id: number;
  quantity: number;
  unit_cost_at_issue?: number | string | null;
  disposition: "installed" | "faulty";
  created_at?: string;
  updated_at?: string;
  inventory?: {
    id: number;
    part_number?: string | null;
    serial_number?: string | null;
    current_stock?: number;
    unit_cost?: number | string | null;
  } | null;
};

export type CreateMaintenanceInventoryRequest = {
  work_order_task_id: number;
  inventory_id: number;
  quantity?: number;
  unit_cost_at_issue?: number | null;
  disposition?: "installed" | "faulty";
};

export type UpdateMaintenanceInventoryRequest = {
  id: number;
  work_order_task_id?: number;
  inventory_id?: number;
  quantity?: number;
  unit_cost_at_issue?: number | null;
  disposition?: "installed" | "faulty";
};

export type UpdateWorkOrderTaskRequest = {
  id: number;
  status?: "pending" | "completed";
  description?: string | null;
  actual_labour_hours?: number | null;
  labour_rate?: number | null;
  personnel_ids?: number[];
};

export type WorkOrderAsset = {
  id: number;
  type?: string | null;
  unit_id?: number | null;
  asset_type_id?: number | null;
  image?: string | null;
  name?: string | null;
  serial_number?: string | null;
  model?: string | null;
  configuration?: string[];
  serviceability_status?: string | null;
  tail_number?: string | null;
  total_airframe_hours?: string | number | null;
  service_life_limit?: string | number | null;
  total_cycles?: string | number | null;
  cycle_limit?: string | number | null;
  last_inspection_cycles?: string | number | null;
  inspection_interval_cycle?: string | number | null;
  last_inspection_hours?: string | number | null;
  inspection_interval?: string | number | null;
  next_annual_inspection_date?: string | null;
  next_type_of_inspection?: string | null;
  last_inspection_date?: string | null;
  landings?: number | null;
  operation_status?: string | null;
  manufacturer?: string | null;
  purchase_date?: string | null;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  operations_total_hours?: number;
  operations_total_hours_label?: string;
};

export type WorkOrderReporter = {
  id: number;
  firstname?: string | null;
  lastname?: string | null;
  full_name?: string | null;
  service_number?: string | null;
  email?: string | null;
};

export type WorkOrderResponse = {
  id: number;
  asset_id?: number | null;
  reported_by?: number | WorkOrderReporter | null;
  title: string;
  status?: "pending" | "in_progress" | "completed" | string;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  asset?: WorkOrderAsset;
  tasks?: WorkOrderTask[];
  // NAAVN-005 workpack fields: the work order's description and the
  // component OFF/ON rows.
  work_order_number?: string | null;
  location?: string | null;
  work_date?: string | null;
  airframe_total_time?: number | null;
  engine_total_time?: number | null;
  task_defect?: string | null;
  action_taken?: string | null;
  engineer_name?: string | null;
  engineer_licence_number?: string | null;
  certifying_engineer_name?: string | null;
  certifying_engineer_licence_number?: string | null;
  components?: WorkOrderComponentRow[];
};

/** A COMPONENT DESCRIPTION / P/N OFF / S/N OFF / P/N ON / S/N ON row. */
export type WorkOrderComponentRow = {
  id?: number;
  description: string | null;
  part_number_off: string | null;
  serial_number_off: string | null;
  part_number_on: string | null;
  serial_number_on: string | null;
};

/** One task's changes on the Edit Work Order page. Send at most one of component/engine/avionics; sending any sets the task's part. */
export type WorkOrderTaskEdit = {
  id: number;
  description?: string | null;
  personnel_ids?: number[];
  component_id?: number | null;
  engine_id?: number | null;
  avionics_id?: number | null;
};

/** PUT /work-orders/{id}. Every field is optional; `components` replaces the rows, `tasks` edits existing tasks. */
export type UpdateWorkOrderRequest = {
  id: number | string;
  status?: string;
  title?: string;
  reported_by?: number | null;
  location?: string | null;
  work_date?: string | null;
  airframe_total_time?: number | null;
  engine_total_time?: number | null;
  task_defect?: string | null;
  action_taken?: string | null;
  engineer_name?: string | null;
  engineer_licence_number?: string | null;
  certifying_engineer_name?: string | null;
  certifying_engineer_licence_number?: string | null;
  components?: Omit<WorkOrderComponentRow, "id">[];
  tasks?: WorkOrderTaskEdit[];
};

export type MaintenanceComponent = {
  id: number;
  part_number?: string | null;
  serial_number?: string | null;
  time_since_new?: number | string | null;
  service_life_limit_hours?: number | string | null;
  last_inspection?: number | string | null;
  inspection_interval?: number | string | null;
  inspection_interval_unit?: "hours" | "months" | "cycle" | string | null;
  removed_at?: string | null;
};

export type MaintenanceEngine = {
  id: number;
  model?: string | null;
  serial_number?: string | null;
  time_since_new?: number | string | null;
  service_life_limit?: number | string | null;
  last_inspection?: number | string | null;
  inspection_interval?: number | string | null;
  inspection_interval_unit?: "hours" | "months" | "cycle" | string | null;
};

export type MaintenanceAvionics = {
  id: number;
  model?: string | null;
  serial_number?: string | null;
  time_since_new?: number | string | null;
  service_life_limit?: number | string | null;
  last_inspection?: number | string | null;
  inspection_interval?: number | string | null;
  inspection_interval_unit?: "hours" | "months" | "cycle" | string | null;
  removed_at?: string | null;
};

export type ComplianceRecord = {
  id: number;
  completion_date?: string | null;
  hours_at_completion?: number | string | null;
  cycles_at_completion?: number | string | null;
  next_due_date?: string | null;
  next_due_hours?: number | string | null;
  next_due_cycles?: number | string | null;
  remarks?: string | null;
  description?: string | null;
  component_id?: number | null;
  engine_id?: number | null;
  avionics_id?: number | null;
  work_order_task_id?: number | null;
  asset_id?: number | null;
  task?: {
    id: number;
    description?: string;
    work_order_id?: number;
    work_order?: {
      id: number;
      title?: string;
      asset_id?: number;
      asset?: WorkOrderAsset;
    };
    program?: {
      id: number;
      name?: string;
    };
    defect?: {
      id: number;
      title?: string;
    };
  };
  component?: {
    id: number;
    part_number?: string;
    serial_number?: string;
  };
  engine?: {
    id: number;
    model?: string;
    serial_number?: string;
  };
  avionics?: {
    id: number;
    model?: string;
    serial_number?: string;
  };
};

export type DefectRecord = {
  id: number;
  asset_id?: number | null;
  operation_id?: number | null;
  work_order_id?: number | null;
  reported_by?: number | null;
  title?: string | null;
  description?: string | null;
  resolution?: string | null;
  severity?: string | null;
  status?: string | null;
  reported_at?: string | null;
  reported_hours?: number | string | null;
  resolved_at?: string | null;
  remarks?: string | null;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
};

export type CreateMaintenanceDefectRequest = {
  asset_id: number;
  title: string;
  description?: string | null;
  severity?: "low" | "medium" | "high" | "critical";
  status?: "open" | "in_progress" | "resolved" | "closed";
  reported_at?: string | null;
  reported_hours?: number | string | null;
  reported_by?: number | null;
  remarks?: string | null;
};

export const maintenanceApi = createApi({
  reducerPath: "maintenanceApi",
  baseQuery: axiosBaseQuery(),
  tagTypes: ["MaintenancePrograms", "WorkOrders", "Defects", "ComplianceRecords", "UnserviceableSpares"],
  endpoints: (builder) => ({
    getMaintenanceMetrics: builder.query<
      MaintenanceMetricsResponse,
      { reference_date?: string } | void
    >({
      query: (params) => ({
        url: "/maintenance-metrics",
        method: "GET",
        params: params || undefined,
      }),
    }),
    getMaintenancePrograms: builder.query<
      MaintenanceProgram[],
      { interval_hours?: number; applicability?: string } | void
    >({
      query: (params) => ({
        url: "/maintenance-programs",
        method: "GET",
        params: params || undefined,
      }),
      providesTags: [{ type: "MaintenancePrograms", id: "LIST" }],
    }),
    createMaintenanceProgram: builder.mutation<
      MaintenanceProgram,
      CreateMaintenanceProgramRequest
    >({
      query: (body) => ({
        url: "/maintenance-programs",
        method: "POST",
        data: body,
      }),
      invalidatesTags: [{ type: "MaintenancePrograms", id: "LIST" }],
    }),
    updateMaintenanceProgram: builder.mutation<
      MaintenanceProgram,
      UpdateMaintenanceProgramRequest
    >({
      query: ({ id, ...body }) => ({
        url: `/maintenance-programs/${id}`,
        method: "PUT",
        data: body,
      }),
      invalidatesTags: [{ type: "MaintenancePrograms", id: "LIST" }],
    }),
    deleteMaintenanceProgram: builder.mutation<{ message?: string }, number>({
      query: (id) => ({
        url: `/maintenance-programs/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: [{ type: "MaintenancePrograms", id: "LIST" }],
    }),
    createWorkOrder: builder.mutation<WorkOrderResponse, CreateWorkOrderRequest>({
      query: (body) => ({
        url: "/work-orders",
        method: "POST",
        data: body,
      }),
      invalidatesTags: [{ type: "WorkOrders", id: "LIST" }, { type: "Defects", id: "LIST" }],
    }),
    completeWorkOrder: builder.mutation<WorkOrderResponse, number | string>({
      query: (id) => ({
        url: `/work-orders/${id}/complete`,
        method: "POST",
      }),
      invalidatesTags: [
        { type: "WorkOrders", id: "LIST" },
        { type: "Defects", id: "LIST" },
        { type: "ComplianceRecords", id: "LIST" },
      ],
    }),
    updateWorkOrder: builder.mutation<WorkOrderResponse, UpdateWorkOrderRequest>({
      query: ({ id, ...body }) => ({
        url: `/work-orders/${id}`,
        method: "PUT",
        data: body,
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "WorkOrders", id: Number(id) },
        { type: "WorkOrders", id: "LIST" },
        { type: "ComplianceRecords", id: "LIST" },
      ],
    }),
    getWorkOrders: builder.query<WorkOrderResponse[], { asset_id?: number } | void>({
      query: (params) => ({
        url: "/work-orders",
        method: "GET",
        params: params || undefined,
      }),
      providesTags: [{ type: "WorkOrders", id: "LIST" }],
    }),
    getWorkOrderById: builder.query<WorkOrderResponse, number>({
      query: (id) => ({
        url: `/work-orders/${id}`,
        method: "GET",
      }),
      providesTags: (_result, _error, id) => [{ type: "WorkOrders", id }],
    }),
    getComplianceRecords: builder.query<ComplianceRecord[], { asset_id?: number } | void>({
      query: (params) => ({
        url: "/compliance-history",
        method: "GET",
        params: params || undefined,
      }),
      providesTags: [{ type: "ComplianceRecords", id: "LIST" }],
    }),
    getMaintenanceDueItems: builder.query<MaintenanceDueResponse, MaintenanceDueFilters | void>({
      query: (params) => ({
        url: "/maintenance/due-items",
        method: "GET",
        params: params || undefined,
      }),
      providesTags: [{ type: "WorkOrders", id: "DUE_LIST" }],
    }),
    getInspectionItems: builder.query<
      InspectionItemsResponse,
      { asset_type?: "aircraft" | "vehicle" | "equipment"; asset_id?: number; unit_id?: number } | void
    >({
      query: (params) => ({ url: "/maintenance/inspection-items", method: "GET", params: params || undefined }),
      // Completing a work-order task changes "last done", so it shares the due-list tag.
      providesTags: [{ type: "WorkOrders", id: "DUE_LIST" }],
    }),
    getDefectRecords: builder.query<DefectRecord[], void>({
      query: () => ({
        url: "/defects",
        method: "GET",
      }),
      providesTags: [{ type: "Defects", id: "LIST" }],
    }),
    createDefect: builder.mutation<DefectRecord, CreateMaintenanceDefectRequest>({
      query: (data) => ({
        url: "/defects",
        method: "POST",
        data,
      }),
      invalidatesTags: [{ type: "Defects", id: "LIST" }],
    }),
    getComponents: builder.query<MaintenanceComponent[], void>({
      query: () => ({
        url: "/components",
        method: "GET",
      }),
    }),
    getEngines: builder.query<MaintenanceEngine[], void>({
      query: () => ({
        url: "/engines",
        method: "GET",
      }),
    }),
    getAvionics: builder.query<MaintenanceAvionics[], void>({
      query: () => ({
        url: "/avionics",
        method: "GET",
      }),
    }),
    createMaintenanceInventory: builder.mutation<
      MaintenanceInventoryRecord,
      CreateMaintenanceInventoryRequest
    >({
      query: (body) => ({
        url: "/maintenance-inventories",
        method: "POST",
        data: body,
      }),
      invalidatesTags: [{ type: "WorkOrders", id: "LIST" }],
    }),
    updateMaintenanceInventory: builder.mutation<
      MaintenanceInventoryRecord,
      UpdateMaintenanceInventoryRequest
    >({
      query: ({ id, ...body }) => ({
        url: `/maintenance-inventories/${id}`,
        method: "PUT",
        data: body,
      }),
      invalidatesTags: [{ type: "WorkOrders", id: "LIST" }],
    }),
    updateWorkOrderTask: builder.mutation<WorkOrderTask, UpdateWorkOrderTaskRequest>({
      query: ({ id, ...body }) => ({
        url: `/work-order-tasks/${id}`,
        method: "PUT",
        data: body,
      }),
      invalidatesTags: [
        { type: "WorkOrders", id: "LIST" },
        { type: "WorkOrders", id: "DUE_LIST" },
      ],
    }),
    getUnserviceableSpares: builder.query<UnserviceableSpare[], { asset_id?: string | number; disposition_status?: string; search?: string } | void>({
      query: (params) => ({ url: "/unserviceable-spares", params: params || undefined }),
      providesTags: ["UnserviceableSpares"],
    }),
    createUnserviceableSpare: builder.mutation<UnserviceableSpare, CreateUnserviceableSparePayload>({
      query: (data) => ({ url: "/unserviceable-spares", method: "POST", data }),
      invalidatesTags: ["UnserviceableSpares"],
    }),
    updateUnserviceableSpare: builder.mutation<UnserviceableSpare, { id: number; data: Partial<CreateUnserviceableSparePayload & { shipment_id?: number }> }>({
      query: ({ id, data }) => ({ url: `/unserviceable-spares/${id}`, method: "PUT", data }),
      invalidatesTags: ["UnserviceableSpares"],
    }),
    deleteUnserviceableSpare: builder.mutation<void, number>({
      query: (id) => ({ url: `/unserviceable-spares/${id}`, method: "DELETE" }),
      invalidatesTags: ["UnserviceableSpares"],
    }),
    dispatchUnserviceableSpare: builder.mutation<UnserviceableSpare, { id: number; shipment_id: number }>({
      query: ({ id, shipment_id }) => ({ url: `/unserviceable-spares/${id}/dispatch`, method: "POST", data: { shipment_id } }),
      invalidatesTags: ["UnserviceableSpares"],
    }),
  }),
});

export const {
  useGetMaintenanceMetricsQuery,
  useGetMaintenanceProgramsQuery,
  useCreateMaintenanceProgramMutation,
  useUpdateMaintenanceProgramMutation,
  useDeleteMaintenanceProgramMutation,
  useCreateWorkOrderMutation,
  useCompleteWorkOrderMutation,
  useUpdateWorkOrderMutation,
  useGetWorkOrdersQuery,
  useGetWorkOrderByIdQuery,
  useGetComplianceRecordsQuery,
  useGetMaintenanceDueItemsQuery,
  useGetInspectionItemsQuery,
  useGetDefectRecordsQuery,
  useCreateDefectMutation,
  useGetComponentsQuery,
  useGetEnginesQuery,
  useGetAvionicsQuery,
  useCreateMaintenanceInventoryMutation,
  useUpdateMaintenanceInventoryMutation,
  useUpdateWorkOrderTaskMutation,
  useGetUnserviceableSparesQuery,
  useCreateUnserviceableSpareMutation,
  useUpdateUnserviceableSpareMutation,
  useDeleteUnserviceableSpareMutation,
  useDispatchUnserviceableSpareMutation,
} = maintenanceApi;
