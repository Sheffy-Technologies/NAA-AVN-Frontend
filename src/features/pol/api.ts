import { createApi } from "@reduxjs/toolkit/query/react";
import { axiosBaseQuery } from "@/shared/api/baseQuery";

/**
 * POL (petroleum, oil and lubricants) accounts per unit: backend
 * PolTransactionController / PolLedger. Quantities are signed on the server:
 * receipts and transfers in are positive, issues and transfers out negative.
 */

export type PolTransactionType = "receipt" | "issue" | "transfer_out" | "transfer_in" | "adjustment";
export type PolIssueTarget = "aircraft" | "vehicle" | "generator" | "ground_equipment" | "other";
export type PolCategory = "fuel" | "lubricant" | "other";

export type PolProduct = {
  id: number;
  name: string;
  code: string;
  category: PolCategory;
  unit_of_measure: string;
  low_stock_level: number | null;
  is_active: boolean;
  description: string | null;
};

export type PolProductPayload = Partial<Omit<PolProduct, "id">>;

export type PolOptions = {
  products: PolProduct[];
  types: Record<PolTransactionType, string>;
  issue_targets: Record<PolIssueTarget, string>;
  units: { id: number; name: string }[];
  /** Units whose account the user may write to; null means any. */
  my_unit_ids: number[] | null;
  aircraft: { id: number; name: string; tail_number: string | null; unit_id: number | null }[];
  vehicles: { id: number; name: string; registration_number: string | null; unit_id: number | null }[];
  generators: { id: number; name: string; unit_id: number | null }[];
  operations: { id: number; name: string; status: string }[];
};

export type PolTransaction = {
  id: number;
  unit_id: number;
  unit?: { id: number; name: string } | null;
  pol_product_id: number;
  product?: Pick<PolProduct, "id" | "name" | "code" | "unit_of_measure"> | null;
  type: PolTransactionType;
  transaction_date: string;
  /** Signed. */
  quantity: number;
  counted_quantity: number | null;
  reference: string | null;
  source: string | null;
  issued_to_type: PolIssueTarget | null;
  asset_id: number | null;
  asset?: { id: number; name: string; tail_number: string | null } | null;
  vehicle_id: number | null;
  vehicle?: { id: number; name: string; registration_number: string | null } | null;
  generator_id: number | null;
  generator?: { id: number; name: string } | null;
  operation_id: number | null;
  operation?: { id: number; name: string } | null;
  issued_to_name: string | null;
  collected_by: string | null;
  counterpart_unit_id: number | null;
  counterpart_unit?: { id: number; name: string } | null;
  transfer_partner_id: number | null;
  remarks: string | null;
  recorder?: { id: number; firstname: string; lastname: string } | null;
  created_at: string;
  /** The unit's balance of this product after this entry, in ledger order. */
  balance_after: number | null;
};

export type PolTransactionPayload = {
  unit_id: number | null;
  pol_product_id: number;
  type: Exclude<PolTransactionType, "transfer_in">;
  transaction_date: string;
  /** Positive; not sent for a stock count. */
  quantity?: number;
  /** Stock counts only: what was physically counted/dipped. */
  counted_quantity?: number;
  reference?: string | null;
  source?: string | null;
  issued_to_type?: PolIssueTarget | null;
  asset_id?: number | null;
  vehicle_id?: number | null;
  generator_id?: number | null;
  operation_id?: number | null;
  issued_to_name?: string | null;
  collected_by?: string | null;
  counterpart_unit_id?: number | null;
  remarks?: string | null;
};

export type Paginated<T> = {
  data: T[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
};

export type PolTransactionFilters = {
  unit_id?: number;
  pol_product_id?: number;
  type?: string;
  from?: string;
  to?: string;
  q?: string;
  page?: number;
  per_page?: number;
};

type Figures = {
  opening: number;
  received: number;
  transferred_in: number;
  issued: number;
  transferred_out: number;
  /** Signed. */
  adjustments: number;
  closing: number;
};

export type PolSummaryLine = Figures & {
  unit_id: number;
  unit: string | null;
  pol_product_id: number;
  product_code: string;
  product: string;
  unit_of_measure: string;
  low_stock_level: number | null;
  low_stock: boolean;
  last_received_on: string | null;
  last_issued_on: string | null;
};

export type PolSummary = {
  period: { from: string | null; to: string };
  products: (Figures & {
    pol_product_id: number;
    product_code: string;
    product: string;
    unit_of_measure: string;
    units: number;
    units_low: number;
  })[];
  lines: PolSummaryLine[];
};

export const polApi = createApi({
  reducerPath: "polApi",
  baseQuery: axiosBaseQuery(),
  tagTypes: ["PolOptions", "PolProducts", "PolTransactions", "PolSummary"],
  endpoints: (builder) => ({
    getPolOptions: builder.query<PolOptions, void>({
      query: () => ({ url: "/pol/options", method: "GET" }),
      providesTags: ["PolOptions"],
    }),
    getPolSummary: builder.query<PolSummary, { from?: string; to?: string } | void>({
      query: (params) => ({ url: "/pol/summary", method: "GET", params: params ?? undefined }),
      providesTags: ["PolSummary"],
    }),
    getPolTransactions: builder.query<Paginated<PolTransaction>, PolTransactionFilters | void>({
      query: (params) => ({ url: "/pol-transactions", method: "GET", params: params ?? undefined }),
      providesTags: ["PolTransactions"],
    }),
    createPolTransaction: builder.mutation<PolTransaction, PolTransactionPayload>({
      query: (data) => ({ url: "/pol-transactions", method: "POST", data }),
      invalidatesTags: ["PolTransactions", "PolSummary"],
    }),
    updatePolTransaction: builder.mutation<PolTransaction, { id: number; data: Partial<PolTransactionPayload> }>({
      query: ({ id, data }) => ({ url: `/pol-transactions/${id}`, method: "PUT", data }),
      invalidatesTags: ["PolTransactions", "PolSummary"],
    }),
    deletePolTransaction: builder.mutation<void, number>({
      query: (id) => ({ url: `/pol-transactions/${id}`, method: "DELETE" }),
      invalidatesTags: ["PolTransactions", "PolSummary"],
    }),
    getPolProducts: builder.query<PolProduct[], void>({
      query: () => ({ url: "/pol-products", method: "GET" }),
      providesTags: ["PolProducts"],
    }),
    createPolProduct: builder.mutation<PolProduct, PolProductPayload>({
      query: (data) => ({ url: "/pol-products", method: "POST", data }),
      invalidatesTags: ["PolProducts", "PolOptions"],
    }),
    updatePolProduct: builder.mutation<PolProduct, { id: number; data: PolProductPayload }>({
      query: ({ id, data }) => ({ url: `/pol-products/${id}`, method: "PUT", data }),
      invalidatesTags: ["PolProducts", "PolOptions", "PolSummary"],
    }),
    deletePolProduct: builder.mutation<void, number>({
      query: (id) => ({ url: `/pol-products/${id}`, method: "DELETE" }),
      invalidatesTags: ["PolProducts", "PolOptions"],
    }),
  }),
});

export const {
  useGetPolOptionsQuery,
  useGetPolSummaryQuery,
  useGetPolTransactionsQuery,
  useCreatePolTransactionMutation,
  useUpdatePolTransactionMutation,
  useDeletePolTransactionMutation,
  useGetPolProductsQuery,
  useCreatePolProductMutation,
  useUpdatePolProductMutation,
  useDeletePolProductMutation,
} = polApi;
