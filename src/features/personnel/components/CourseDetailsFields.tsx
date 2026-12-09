import { Icon } from "@/shared/icons/Icon";
import { courseDays, isLongCourse, type Course, type CourseDocumentKind } from "../courseApi";
import { downloadCourseDocument } from "../courseDocuments";
import { useLongCourseMonths, type CourseDateValues, type CourseFiles } from "../courseForm";

const inputClass =
  "w-full rounded border border-[#0A4D66]/40 bg-[#001825] px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-[#7FD5FF]/40";

const ACCEPT = ".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,.heic";

const DurationLine = ({ label, days }: { label: string; days: number | null }) =>
  days === null ? null : (
    <div className="flex items-center gap-2 text-xs text-gray-400">
      <Icon icon="mdi:calendar-range" className="w-4 h-4" />
      <span>
        {label}: <strong className="text-white">{days} day{days !== 1 ? "s" : ""}</strong>
      </span>
    </div>
  );

const DocumentField = ({
  label,
  hint,
  file,
  onFile,
  course,
  kind,
  onRemoveExisting,
}: {
  label: string;
  hint: string;
  file: File | null;
  onFile: (file: File | null) => void;
  course?: Course | null;
  kind: CourseDocumentKind;
  onRemoveExisting?: (kind: CourseDocumentKind) => void;
}) => {
  const existing = course?.documents?.[kind];

  return (
    <div>
      <label className="block text-xs text-gray-400 mb-1">{label}</label>
      {existing && !file && course && (
        <div className="mb-1.5 flex items-center gap-2 rounded border border-[#0A4D66]/40 bg-[#001825]/60 px-3 py-1.5 text-xs text-white">
          <Icon icon="mdi:paperclip" className="w-4 h-4 text-gray-400 shrink-0" />
          <button
            type="button"
            onClick={() => void downloadCourseDocument(course, kind)}
            className="truncate text-[#7FD5FF] hover:underline text-left"
          >
            {existing.name ?? "Document"}
          </button>
          {onRemoveExisting && (
            <button
              type="button"
              onClick={() => onRemoveExisting(kind)}
              title="Remove document"
              className="ml-auto text-red-400 hover:text-red-300"
            >
              <Icon icon="mdi:close" className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
      <input
        type="file"
        accept={ACCEPT}
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
        className="block w-full text-xs text-gray-300 file:mr-3 file:rounded file:border-0 file:bg-[#0A4D66]/60 file:px-3 file:py-1.5 file:text-xs file:text-white hover:file:bg-[#0A4D66]"
      />
      <p className="mt-1 text-[11px] text-gray-500">
        {existing && !file ? "Choosing a file replaces the current one. " : ""}
        {hint} PDF, Word or image, up to 20 MB.
      </p>
    </div>
  );
};

/**
 * Dates, time away, and the short/long course sections of the course forms.
 * Short courses (≤ N months) never affect pass eligibility. Long courses can
 * record the pass the institution granted; only that pass counts.
 */
export const CourseDetailsFields = ({
  values,
  onChange,
  files,
  onFilesChange,
  course,
  onRemoveExisting,
}: {
  values: CourseDateValues;
  onChange: (patch: Partial<CourseDateValues>) => void;
  files: CourseFiles;
  onFilesChange: (files: CourseFiles) => void;
  course?: Course | null;
  onRemoveExisting?: (kind: CourseDocumentKind) => void;
}) => {
  const longMonths = useLongCourseMonths();
  const days = courseDays(values.start_date, values.end_date);
  const hasDates = !!values.start_date && !!values.end_date;
  const isLong = hasDates && isLongCourse(values.start_date, values.end_date, longMonths);
  const passDays = courseDays(values.institutional_pass_start_date, values.institutional_pass_end_date);
  const monthsLabel = `${longMonths} month${longMonths !== 1 ? "s" : ""}`;

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-gray-400 mb-1">Course Start Date</label>
          <input
            type="date"
            value={values.start_date}
            onChange={(e) => onChange({ start_date: e.target.value })}
            required
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1">Course End Date</label>
          <input
            type="date"
            value={values.end_date}
            min={values.start_date}
            onChange={(e) => onChange({ end_date: e.target.value })}
            required
            className={inputClass}
          />
        </div>
      </div>

      <DurationLine label="Duration (time away from unit)" days={days} />

      {hasDates && (
        <div className="rounded border border-[#0369A1]/30 bg-[#0369A1]/10 px-3 py-2 text-xs text-[#B7E6FF] flex items-start gap-2">
          <Icon icon="mdi:information-outline" className="w-4 h-4 mt-0.5 shrink-0" />
          {isLong ? (
            <span>
              <strong>Long course</strong> (more than {monthsLabel}). The course itself is not a pass. If the
              institution granted a pass during or after the course, record it below: only that pass counts
              towards the personnel's pass eligibility.
            </span>
          ) : (
            <span>
              <strong>Short course</strong> ({monthsLabel} or less). Recorded as time away from the unit only. No
              pass is registered and the personnel's pass eligibility window is unaffected.
            </span>
          )}
        </div>
      )}

      <DocumentField
        label={isLong ? "Supporting Document: Course Duration" : "Course Authority / Nomination Letter"}
        hint={isLong ? "Document confirming the course dates." : "The course authority or nomination letter."}
        file={files.course}
        onFile={(file) => onFilesChange({ ...files, course: file })}
        course={course}
        kind="course"
        onRemoveExisting={onRemoveExisting}
      />

      {isLong && (
        <div className="rounded-lg border border-[#0A4D66]/40 bg-[#001825]/40 p-3 space-y-3">
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-white">
              Institutional Pass Granted During/After Course
            </h4>
            <p className="mt-0.5 text-[11px] text-gray-500">
              Optional. Leave blank if the institution granted no pass; pass eligibility is then unaffected.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-400 mb-1">Pass Start Date</label>
              <input
                type="date"
                value={values.institutional_pass_start_date}
                min={values.start_date}
                required={!!values.institutional_pass_end_date}
                onChange={(e) => onChange({ institutional_pass_start_date: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">Pass End Date</label>
              <input
                type="date"
                value={values.institutional_pass_end_date}
                min={values.institutional_pass_start_date || values.start_date}
                required={!!values.institutional_pass_start_date}
                onChange={(e) => onChange({ institutional_pass_end_date: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
          <DurationLine label="Pass duration" days={passDays} />
          {(values.institutional_pass_start_date || values.institutional_pass_end_date) && (
            <button
              type="button"
              onClick={() => onChange({ institutional_pass_start_date: "", institutional_pass_end_date: "" })}
              className="text-[11px] text-gray-400 hover:text-white underline"
            >
              Clear institutional pass
            </button>
          )}
          <DocumentField
            label="Supporting Document: Pass Granted by the Institution"
            hint="The institution's pass authority."
            file={files.institutional_pass}
            onFile={(file) => onFilesChange({ ...files, institutional_pass: file })}
            course={course}
            kind="institutional_pass"
            onRemoveExisting={onRemoveExisting}
          />
        </div>
      )}
    </>
  );
};
