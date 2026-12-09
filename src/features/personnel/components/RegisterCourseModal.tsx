import { useEffect, useState } from "react";
import Modal from "@/shared/ui/modal/Modal";
import { isLongCourse, useRegisterCourseMutation, useUploadCourseDocumentMutation } from "../courseApi";
import { CourseDetailsFields } from "./CourseDetailsFields";
import { EMPTY_COURSE_FILES, institutionalPassPayload, useLongCourseMonths, type CourseFiles } from "../courseForm";
import { useGetPersonnelQuery } from "../api";
import { useAppDispatch } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";

type Props = {
  open: boolean;
  onClose: () => void;
  personnelId?: number;
  personnelName?: string;
};

export const RegisterCourseModal = ({
  open,
  onClose,
  personnelId,
  personnelName,
}: Props) => {
  const dispatch = useAppDispatch();
  const [registerCourse, { isLoading }] = useRegisterCourseMutation();
  const [uploadDocument, { isLoading: isUploading }] = useUploadCourseDocumentMutation();
  const longMonths = useLongCourseMonths();
  const [files, setFiles] = useState<CourseFiles>(EMPTY_COURSE_FILES);
  const { data: allPersonnel = [] } = useGetPersonnelQuery(
    { units: [], ranks: [], branches: [], specialties: [], status: [], corps: [] },
    { skip: !!personnelId },
  );

  const [form, setForm] = useState({
    personnel_id: personnelId ? String(personnelId) : "",
    title: "",
    institution: "",
    location: "",
    start_date: "",
    end_date: "",
    institutional_pass_start_date: "",
    institutional_pass_end_date: "",
    remarks: "",
  });

  useEffect(() => {
    if (personnelId) setForm((f) => ({ ...f, personnel_id: String(personnelId) }));
  }, [personnelId]);

  const resetForm = () => {
    setForm({
      personnel_id: personnelId ? String(personnelId) : "",
      title: "",
      institution: "",
      location: "",
      start_date: "",
      end_date: "",
      institutional_pass_start_date: "",
      institutional_pass_end_date: "",
      remarks: "",
    });
    setFiles(EMPTY_COURSE_FILES);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.personnel_id || !form.title || !form.start_date || !form.end_date) return;

    let courseId: number;
    try {
      const course = await registerCourse({
        personnel_id: Number(form.personnel_id),
        title: form.title,
        institution: form.institution || null,
        location: form.location || null,
        start_date: form.start_date,
        end_date: form.end_date,
        ...institutionalPassPayload(form, longMonths),
        remarks: form.remarks || null,
      }).unwrap();
      courseId = course.id;
    } catch (err) {
      const message = (err as { data?: { message?: string } })?.data?.message;
      dispatch(showToast({ message: message || "Failed to register course", type: "error" }));
      return;
    }

    // Documents go up once the course exists.
    const isLong = isLongCourse(form.start_date, form.end_date, longMonths);
    const queued = ([["course", files.course], ["institutional_pass", isLong ? files.institutional_pass : null]] as const)
      .filter((entry): entry is readonly ["course" | "institutional_pass", File] => entry[1] !== null);
    const failed: string[] = [];
    for (const [kind, file] of queued) {
      try {
        await uploadDocument({ id: courseId, kind, file }).unwrap();
      } catch {
        failed.push(file.name);
      }
    }

    dispatch(
      showToast(
        failed.length
          ? { message: `Course registered, but ${failed.join(", ")} could not be uploaded. Add it from Edit.`, type: "error" }
          : { message: "Course registered.", type: "success" },
      ),
    );
    resetForm();
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Register Course" className="max-w-xl">
      <form onSubmit={handleSubmit} className="space-y-4 mt-2">
        {!personnelId && (
          <div>
            <label className="block text-xs text-gray-400 mb-1">Personnel</label>
            <select
              value={form.personnel_id}
              onChange={(e) => setForm((f) => ({ ...f, personnel_id: e.target.value }))}
              required
              className="w-full rounded border border-[#0A4D66]/40 bg-[#001825] px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#7FD5FF]/40"
            >
              <option value="">Select personnel...</option>
              {allPersonnel.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.firstname} {p.lastname} — {p.rank?.name ?? ""}
                </option>
              ))}
            </select>
          </div>
        )}

        {personnelId && personnelName && (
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
            placeholder="e.g. Instrument Rating Course"
            className="w-full rounded border border-[#0A4D66]/40 bg-[#001825] px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-[#7FD5FF]/40"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-gray-400 mb-1">Institution</label>
            <input
              type="text"
              value={form.institution}
              onChange={(e) => setForm((f) => ({ ...f, institution: e.target.value }))}
              placeholder="Optional"
              className="w-full rounded border border-[#0A4D66]/40 bg-[#001825] px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-[#7FD5FF]/40"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-400 mb-1">Location</label>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              placeholder="Optional"
              className="w-full rounded border border-[#0A4D66]/40 bg-[#001825] px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-[#7FD5FF]/40"
            />
          </div>
        </div>

        <CourseDetailsFields
          values={form}
          onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
          files={files}
          onFilesChange={setFiles}
        />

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
            {isLoading ? "Registering..." : isUploading ? "Uploading..." : "Register Course"}
          </button>
        </div>
      </form>
    </Modal>
  );
};
