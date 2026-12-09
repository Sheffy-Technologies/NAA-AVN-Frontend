import axios from "axios";
import { store } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import type { Course, CourseDocumentKind } from "./courseApi";

/** Downloads a course document through the API (private file, needs the token). */
export const downloadCourseDocument = async (course: Course, kind: CourseDocumentKind) => {
  try {
    const token = store.getState().auth.token;
    const res = await axios.get(`${import.meta.env.VITE_API_BASE_URL}/courses/${course.id}/documents/${kind}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      responseType: "blob",
    });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = course.documents?.[kind]?.name || `course-${course.id}-${kind}`;
    a.click();
    URL.revokeObjectURL(url);
  } catch {
    store.dispatch(showToast({ type: "error", message: "The document could not be downloaded." }));
  }
};
