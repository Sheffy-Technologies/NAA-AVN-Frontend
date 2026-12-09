import { createApi } from "@reduxjs/toolkit/query/react";
import { axiosBaseQuery } from "@/shared/api/baseQuery";
import type { Personnel } from "./api";
import type { Pass, PassUser } from "./passApi";

export type CourseStatus = "scheduled" | "ongoing" | "completed" | "cancelled";

/** Short (≤ long_course_months) or long, worked out by the server from the dates. */
export type CourseLength = "short" | "long";

/**
 * `course`: authority/nomination letter (short) or course duration document (long).
 * `institutional_pass`: the pass granted by the institution (long courses only).
 */
export type CourseDocumentKind = "course" | "institutional_pass";

export type CourseDocument = { name: string | null; mime: string | null } | null;

export type Course = {
  id: number;
  personnel_id: number;
  title: string;
  institution: string | null;
  location: string | null;
  start_date: string;
  end_date: string;
  status: CourseStatus;
  remarks: string | null;
  duration_days: number | null;
  course_length: CourseLength;
  institutional_pass_start_date: string | null;
  institutional_pass_end_date: string | null;
  institutional_pass_duration: number | null;
  documents: Record<CourseDocumentKind, CourseDocument>;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  personnel?: Personnel;
  created_by_user?: PassUser | null;
  pass?: Pass | null;
};

export type CourseFilters = {
  personnel_id?: number;
  status?: CourseStatus;
  date_from?: string;
  date_to?: string;
  unit_id?: number;
  rank_id?: number;
};

export type RegisterCourseRequest = {
  personnel_id: number;
  title: string;
  institution?: string | null;
  location?: string | null;
  start_date: string;
  end_date: string;
  status?: CourseStatus;
  remarks?: string | null;
  institutional_pass_start_date?: string | null;
  institutional_pass_end_date?: string | null;
};

export type UpdateCourseRequest = {
  title?: string;
  institution?: string | null;
  location?: string | null;
  start_date?: string;
  end_date?: string;
  status?: CourseStatus;
  remarks?: string | null;
  institutional_pass_start_date?: string | null;
  institutional_pass_end_date?: string | null;
};

export type CourseOptions = { long_course_months: number; statuses: CourseStatus[] };

/** Days away, start and end included. */
export const courseDays = (start?: string | null, end?: string | null): number | null => {
  if (!start || !end) return null;
  const ms = new Date(`${end.slice(0, 10)}T00:00:00Z`).getTime() - new Date(`${start.slice(0, 10)}T00:00:00Z`).getTime();
  return ms < 0 ? null : Math.round(ms / 86400000) + 1;
};

/** Mirrors Course::isLongPeriod(): long when the end date is past start + N months − 1 day. */
export const isLongCourse = (start: string, end: string, longMonths: number): boolean => {
  if (!start || !end) return false;
  const s = new Date(`${start.slice(0, 10)}T00:00:00Z`);
  const target = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + longMonths, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(s.getUTCDate(), lastDay) - 1);
  return new Date(`${end.slice(0, 10)}T00:00:00Z`).getTime() > target.getTime();
};

export const courseApi = createApi({
  reducerPath: "courseApi",
  baseQuery: axiosBaseQuery(),
  tagTypes: ["Course"],
  endpoints: (builder) => ({
    getCourses: builder.query<Course[], CourseFilters>({
      query: (params) => ({ url: "/courses", method: "GET", params }),
      providesTags: (result) =>
        result
          ? [
              ...result.map(({ id }) => ({ type: "Course" as const, id })),
              { type: "Course", id: "LIST" },
            ]
          : [{ type: "Course", id: "LIST" }],
    }),

    getCourseOptions: builder.query<CourseOptions, void>({
      query: () => ({ url: "/courses/options", method: "GET" }),
    }),

    registerCourse: builder.mutation<Course, RegisterCourseRequest>({
      query: (body) => ({ url: "/courses", method: "POST", data: body }),
      invalidatesTags: [{ type: "Course", id: "LIST" }],
    }),

    updateCourse: builder.mutation<Course, { id: number; data: UpdateCourseRequest }>({
      query: ({ id, data }) => ({ url: `/courses/${id}`, method: "PUT", data }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Course", id },
        { type: "Course", id: "LIST" },
      ],
    }),

    uploadCourseDocument: builder.mutation<Course, { id: number; kind: CourseDocumentKind; file: File }>({
      query: ({ id, kind, file }) => {
        const data = new FormData();
        data.append("file", file);
        return { url: `/courses/${id}/documents/${kind}`, method: "POST", data, headers: { "Content-Type": "multipart/form-data" } };
      },
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Course", id },
        { type: "Course", id: "LIST" },
      ],
    }),

    deleteCourseDocument: builder.mutation<Course, { id: number; kind: CourseDocumentKind }>({
      query: ({ id, kind }) => ({ url: `/courses/${id}/documents/${kind}`, method: "DELETE" }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Course", id },
        { type: "Course", id: "LIST" },
      ],
    }),

    deleteCourse: builder.mutation<void, number>({
      query: (id) => ({ url: `/courses/${id}`, method: "DELETE" }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Course", id },
        { type: "Course", id: "LIST" },
      ],
    }),
  }),
});

export const {
  useGetCoursesQuery,
  useGetCourseOptionsQuery,
  useUploadCourseDocumentMutation,
  useDeleteCourseDocumentMutation,
  useRegisterCourseMutation,
  useUpdateCourseMutation,
  useDeleteCourseMutation,
} = courseApi;
