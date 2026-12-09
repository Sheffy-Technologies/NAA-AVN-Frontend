import { useEffect, useState } from "react";
import Modal from "@/shared/ui/modal/Modal";
import {
  isLongCourse,
  useDeleteCourseDocumentMutation,
  useUpdateCourseMutation,
  useUploadCourseDocumentMutation,
  type Course,
  type CourseDocumentKind,
  type CourseStatus,
} from "../courseApi";
import { CourseDetailsFields } from "./CourseDetailsFields";
import { EMPTY_COURSE_FILES, institutionalPassPayload, useLongCourseMonths, type CourseFiles } from "../courseForm";
import { useAppDispatch } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";

type Props = {
  course: Course | null;
  onClose: () => void;
};

const statusOptions: { value: CourseStatus; label: string }[] = [
  { value: "scheduled", label: "Scheduled" },
  { value: "ongoing", label: "Ongoing" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

export const EditCourseModal = ({ course, onClose }: Props) => {
  const dispatch = useAppDispatch();
  const [updateCourse, { isLoading }] = useUpdateCourseMutation();
  const [uploadDocument, { isLoading: isUploading }] = useUploadCourseDocumentMutation();
  const [deleteDocument] = useDeleteCourseDocumentMutation();
  const longMonths = useLongCourseMonths();
  const [files, setFiles] = useState<CourseFiles>(EMPTY_COURSE_FILES);
  // The list row passed in goes stale after a document is removed here.
  const [current, setCurrent] = useState<Course | null>(course);

  const [form, setForm] = useState({
    title: "",
    institution: "",
    location: "",
    start_date: "",
    end_date: "",
    institutional_pass_start_date: "",
    institutional_pass_end_date: "",
    status: "scheduled" as CourseStatus,
    remarks: "",
  });

  useEffect(() => {
    if (course) {
      setForm({
        title: course.title,
        institution: course.institution ?? "",
        location: course.location ?? "",
        start_date: course.start_date?.slice(0, 10) ?? "",
        end_date: course.end_date?.slice(0, 10) ?? "",
        institutional_pass_start_date: course.institutional_pass_start_date?.slice(0, 10) ?? "",
        institutional_pass_end_date: course.institutional_pass_end_date?.slice(0, 10) ?? "",
        status: course.status,
        remarks: course.remarks ?? "",
      });
    }
    setFiles(EMPTY_COURSE_FILES);
    setCurrent(course);
  }, [course]);

  const handleRemoveDocument = async (kind: CourseDocumentKind) => {
    if (!current || !window.confirm("Remove this document?")) return;
    try {
      setCurrent(await deleteDocument({ id: current.id, kind }).unwrap());
      dispatch(showToast({ message: "Document removed", type: "success" }));
    } catch {
      dispatch(showToast({ message: "Failed to remove document", type: "error" }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!course || !form.title || !form.start_date || !form.end_date) return;

    try {
      await updateCourse({
        id: course.id,
        data: {
          title: form.title,
          institution: form.institution || null,
          location: form.location || null,
          start_date: form.start_date,
          end_date: form.end_date,
          ...institutionalPassPayload(form, longMonths),
          status: form.status,
          remarks: form.remarks || null,
        },
      }).unwrap();
    } catch (err) {
      const message = (err as { data?: { message?: string } })?.data?.message;
      dispatch(showToast({ message: message || "Failed to update course", type: "error" }));
      return;
    }

    const isLong = isLongCourse(form.start_date, form.end_date, longMonths);
    const queued = ([["course", files.course], ["institutional_pass", isLong ? files.institutional_pass : null]] as const)
      .filter((entry): entry is readonly ["course" | "institutional_pass", File] => entry[1] !== null);
    const failed: string[] = [];
    for (const [kind, file] of queued) {
      try {
        await uploadDocument({ id: course.id, kind, file }).unwrap();
      } catch {
        failed.push(file.name);
      }
    }

    dispatch(
      showToast(
        failed.length
          ? { message: `Course updated, but ${failed.join(", ")} could not be uploaded.`, type: "error" }
          : { message: "Course updated successfully", type: "success" },
      ),
    );
    onClose();
  };

  const personnelName = course?.personnel
    ? `${course.personnel.firstname} ${course.personnel.lastname}`
    : null;

  return (
    <Modal open={!!course} onClose={onClose} title="Edit Course" className="max-w-xl">
      <form onSubmit={handleSubmit} className="space-y-4 mt-2">
        {personnelName && (
          <div className="rounded border border-[#0A4D66]/40 bg-[#001825]/60 px-3 py-2 text-sm text-white">
            <span className="text-gray-400 text-xs">Personnel: </span>
            {personnelName}
          </div>
        )}

        <div>
          <label className="block text-xs text-gray-400 mb-1">Course Title</label>
          <input
            type="text"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            required
            className="w-full rounded border border-[#0A4D66]/40 bg-[#001825] px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#7FD5FF]/40"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-gray-400 mb-1">Institution</label>
            <input
              type="text"
              value={form.institution}
              onChange={(e) => setForm((f) => ({ ...f, institution: e.target.value }))}
              className="w-full rounded border border-[#0A4D66]/40 bg-[#001825] px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#7FD5FF]/40"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Location</label>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              className="w-full rounded border border-[#0A4D66]/40 bg-[#001825] px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#7FD5FF]/40"
            />
          </div>
        </div>

        <CourseDetailsFields
          values={form}
          onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
          files={files}
          onFilesChange={setFiles}
          course={current}
          onRemoveExisting={handleRemoveDocument}
        />

        <div>
          <label className="block text-xs text-gray-400 mb-1">Status</label>
          <select
            value={form.status}
            onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as CourseStatus }))}
            className="w-full rounded border border-[#0A4D66]/40 bg-[#001825] px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#7FD5FF]/40"
          >
            {statusOptions.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11px] text-gray-500">
            Moves to Ongoing on the start date and to Completed after the end date automatically.
          </p>
          {form.status === "cancelled" && course?.pass && (
            <p className="mt-1 text-xs text-amber-400">
              Cancelling removes the institutional pass recorded on this course from the pass records.
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs text-gray-400 mb-1">Remarks</label>
          <textarea
            value={form.remarks}
            onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))}
            rows={3}
            placeholder="Optional remarks..."
            className="w-full rounded border border-[#0A4D66]/40 bg-[#001825] px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-[#7FD5FF]/40 resize-none"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-[#0A4D66]/60 bg-white dark:bg-[#001825] text-xs font-semibold text-slate-700 dark:text-gray-200 hover:bg-slate-100 dark:hover:bg-[#0A4D66]/30 hover:text-slate-900 dark:hover:text-white shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isLoading || isUploading}
            className="px-4 py-2 rounded bg-[#0369A1] text-xs text-white font-medium hover:bg-[#0369A1]/90 disabled:opacity-50"
          >
            {isLoading ? "Saving..." : isUploading ? "Uploading..." : "Save Changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
};
