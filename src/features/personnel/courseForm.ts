import { isLongCourse, useGetCourseOptionsQuery, type CourseDocumentKind } from "./courseApi";

export type CourseDateValues = {
  start_date: string;
  end_date: string;
  institutional_pass_start_date: string;
  institutional_pass_end_date: string;
};

export type CourseFiles = Record<CourseDocumentKind, File | null>;

export const EMPTY_COURSE_FILES: CourseFiles = { course: null, institutional_pass: null };

/** The long-course threshold in months, from the server (system setting), defaulting to 2. */
export const useLongCourseMonths = () => {
  const { data } = useGetCourseOptionsQuery();
  return data?.long_course_months ?? 2;
};

/** Payload fields for the institutional pass: cleared on a short course. */
export const institutionalPassPayload = (values: CourseDateValues, longMonths: number) => {
  const isLong = isLongCourse(values.start_date, values.end_date, longMonths);
  return {
    institutional_pass_start_date: isLong ? values.institutional_pass_start_date || null : null,
    institutional_pass_end_date: isLong ? values.institutional_pass_end_date || null : null,
  };
};
