import { useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Icon } from "@/shared/icons/Icon";
import { cn } from "@/shared/utils/cn";
import { onInteractiveRowClick, onInteractiveRowKeyDown } from "@/shared/utils/onInteractiveRowClick";
import { FloatingActionMenu } from "@/shared/ui/menu/FloatingActionMenu";
import { PersonnelModuleTabs } from "../components/PersonnelModuleTabs";
import { RegisterCourseModal } from "../components/RegisterCourseModal";
import { EditCourseModal } from "../components/EditCourseModal";
import {
  useGetCoursesQuery,
  useDeleteCourseMutation,
  type Course,
  type CourseStatus,
} from "../courseApi";
import { useGetPersonnelRanksQuery } from "../api";
import { useGetUnitsQuery } from "@/shared/api/units";
import { SearchableSelect } from "@/shared/ui/select/SearchableSelect";
import { useAppDispatch } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import { useAppSelector } from "@/app/store";
import { useGetActiveApprovalModulesQuery } from "@/features/approvals/api";
import { ApprovalDialog } from "@/features/approvals/components/ApprovalPanel";

const STATUS_COLORS: Record<CourseStatus, string> = {
  scheduled: "text-blue-400",
  ongoing: "text-emerald-400",
  completed: "text-gray-400",
  cancelled: "text-red-400",
};

/** "14 days" plus the institutional pass, if a long course recorded one. */
const CourseLengthCell = ({ course }: { course: Course }) => (
  <div className="flex flex-col gap-0.5">
    <span>
      {course.duration_days ?? "—"} day{course.duration_days === 1 ? "" : "s"}{" "}
      <span
        className={cn(
          "ml-1 rounded-full border px-1.5 py-px text-[10px] uppercase tracking-wide",
          course.course_length === "long"
            ? "border-amber-500/40 text-amber-300"
            : "border-sky-500/40 text-sky-300",
        )}
      >
        {course.course_length}
      </span>
    </span>
  </div>
);

const formatDate = (d: string | null | undefined) => {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

export const CoursePage = () => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);

  const [statusFilter, setStatusFilter] = useState<CourseStatus | "">("");
  const [unitFilter, setUnitFilter] = useState<number | "">("");
  const [rankFilter, setRankFilter] = useState<number | "">("");
  const [search, setSearch] = useState("");

  const [openActionId, setOpenActionId] = useState<number | null>(null);
  // ?course=ID (from the approvals inbox) opens that course's approval.
  const [searchParams, setSearchParams] = useSearchParams();
  const [approvalCourseId, setApprovalCourseId] = useState<number | null>(() => Number(searchParams.get("course")) || null);
  const canViewApprovals = useAppSelector((s) => (s.auth.user?.permissions ?? []).includes("approvals.viewAny"));
  const { data: activeApprovalModules = [] } = useGetActiveApprovalModulesQuery(undefined, { skip: !canViewApprovals });
  const coursesNeedApproval = activeApprovalModules.includes("courses");
  const actionButtonRef = useRef<HTMLButtonElement | null>(null);

  const { data: units = [] } = useGetUnitsQuery();
  const { data: ranks = [] } = useGetPersonnelRanksQuery();

  const { data: courses = [], isLoading } = useGetCoursesQuery({
    status: statusFilter || undefined,
    unit_id: unitFilter || undefined,
    rank_id: rankFilter || undefined,
  });

  const [deleteCourse] = useDeleteCourseMutation();

  const handleDeleteCourse = async (id: number) => {
    if (!window.confirm("Delete this course? An institutional pass recorded on it will also be removed from the pass records.")) return;
    try {
      await deleteCourse(id).unwrap();
      dispatch(showToast({ message: "Course deleted", type: "success" }));
    } catch {
      dispatch(showToast({ message: "Failed to delete course", type: "error" }));
    }
  };

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter((c) => {
      const name = `${c.personnel?.firstname ?? ""} ${c.personnel?.lastname ?? ""}`.toLowerCase();
      return name.includes(q) || c.title.toLowerCase().includes(q);
    });
  }, [courses, search]);

  const openActionCourse = useMemo(
    () =>
      openActionId
        ? (filteredCourses.find((c) => c.id === openActionId) ?? null)
        : null,
    [filteredCourses, openActionId],
  );

  return (
    <div className="px-2 sm:px-0">
      <section className="bg-[#001219] border border-[#0A4D66]/40 rounded-xl overflow-hidden">
        {/* Module-level tab bar */}
        <PersonnelModuleTabs />

        {/* Course page header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-[#0A4D66]/40">
          <h2 className="text-sm font-semibold tracking-wide text-white uppercase">
            Course Management
          </h2>
          <button
            type="button"
            onClick={() => setShowRegisterModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0369A1] text-xs text-white font-medium hover:bg-[#0369A1]/90"
          >
            <Icon icon="mdi:plus" className="w-4 h-4" />
            Register Course
          </button>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 px-4 sm:px-6 py-3 border-b border-[#0A4D66]/40">
          <div className="relative flex-1 min-w-48 max-w-xs">
            <Icon
              icon="mdi:magnify"
              className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search personnel or course..."
              className="w-full rounded border border-[#0A4D66]/40 bg-[#001825] pl-9 pr-3 py-1.5 text-xs text-white placeholder:text-gray-500 focus:outline-none focus:ring-1 focus:ring-[#7FD5FF]/40"
            />
          </div>

          <SearchableSelect
            placeholder="All Units"
            searchPlaceholder="Search unit..."
            buttonClassName="py-1.5 px-2 text-xs"
            className="w-36"
            options={units.map((u) => ({ value: u.id, label: u.name }))}
            value={unitFilter || null}
            onChange={(value) =>
              setUnitFilter(value === null ? "" : Number(value))
            }
          />

          <SearchableSelect
            placeholder="All Ranks"
            searchPlaceholder="Search rank..."
            buttonClassName="py-1.5 px-2 text-xs"
            className="w-36"
            options={ranks.map((r) => ({ value: r.id, label: r.name }))}
            value={rankFilter || null}
            onChange={(value) =>
              setRankFilter(value === null ? "" : Number(value))
            }
          />

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as CourseStatus | "")}
            className="rounded border border-[#0A4D66]/40 bg-[#001825] px-2 py-1.5 text-xs text-gray-200 focus:outline-none"
          >
            <option value="">All Status</option>
            {(["scheduled", "ongoing", "completed", "cancelled"] as CourseStatus[]).map((s) => (
              <option key={s} value={s}>
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </div>

        {/* Courses Table */}
        <div className="overflow-x-auto pb-2">
          <table className="min-w-max w-full text-xs text-gray-200 whitespace-nowrap">
            <thead>
              <tr className="bg-[#001219] border-b border-[#0A4D66]/40 text-[11px] text-gray-400 uppercase tracking-wide">
                <th className="px-4 sm:px-6 py-3 text-left">Personnel</th>
                <th className="px-4 py-3 text-left">Rank</th>
                <th className="px-4 py-3 text-left">Course</th>
                <th className="px-4 py-3 text-left">Institution</th>
                <th className="px-4 py-3 text-left">Start Date</th>
                <th className="px-4 py-3 text-left">End Date</th>
                <th className="px-4 py-3 text-left">Duration</th>
                <th className="px-4 py-3 text-left">Institutional Pass</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 sm:px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={10} className="px-6 py-8 text-center text-gray-400">
                    <div className="inline-flex items-center gap-2">
                      <span className="h-4 w-4 border-2 border-[#0A4D66]/60 border-t-transparent rounded-full animate-spin" />
                      Loading...
                    </div>
                  </td>
                </tr>
              ) : filteredCourses.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-8 text-center text-gray-500">
                    No courses found.
                  </td>
                </tr>
              ) : (
                filteredCourses.map((course, i) => (
                  <tr
                    key={course.id}
                    tabIndex={course.personnel_id ? 0 : undefined}
                    role={course.personnel_id ? "button" : undefined}
                    title={course.personnel_id ? "Click to view personnel profile" : undefined}
                    onClick={(e) => {
                      if (course.personnel_id) {
                        onInteractiveRowClick(e, () => navigate(`/dashboard/personnel/${course.personnel_id}`));
                      }
                    }}
                    onKeyDown={(e) => {
                      if (course.personnel_id) {
                        onInteractiveRowKeyDown(e, () => navigate(`/dashboard/personnel/${course.personnel_id}`));
                      }
                    }}
                    className={cn(
                      "border-t border-[#0A4D66]/40 transition-colors",
                      i % 2 === 0 ? "bg-[#001219]" : "bg-[#001825]",
                      course.personnel_id && "cursor-pointer hover:bg-[#0A4D66]/20 focus:outline-none focus:ring-1 focus:ring-[#7FD5FF]/50"
                    )}
                  >
                    <td className="px-4 sm:px-6 py-3 text-white">
                      {course.personnel
                        ? `${course.personnel.firstname} ${course.personnel.lastname}`
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-white">
                      {course.personnel?.rank?.name ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-white">{course.title}</td>
                    <td className="px-4 py-3 text-white">
                      {course.institution ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-white">
                      {formatDate(course.start_date)}
                    </td>
                    <td className="px-4 py-3 text-white">
                      {formatDate(course.end_date)}
                    </td>
                    <td className="px-4 py-3 text-white">
                      <CourseLengthCell course={course} />
                    </td>
                    <td className="px-4 py-3 text-white">
                      {course.institutional_pass_start_date
                        ? `${formatDate(course.institutional_pass_start_date)} – ${formatDate(course.institutional_pass_end_date)} (${course.institutional_pass_duration}d)`
                        : course.course_length === "long"
                          ? <span className="text-gray-500">None recorded</span>
                          : <span className="text-gray-500">N/A</span>}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "text-xs font-medium capitalize",
                          STATUS_COLORS[course.status],
                        )}
                      >
                        {course.status}
                      </span>
                    </td>
                    <td className="px-4 sm:px-6 py-3 text-right">
                      <button
                        type="button"
                        ref={openActionId === course.id ? actionButtonRef : undefined}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (openActionId === course.id) {
                            setOpenActionId(null);
                          } else {
                            actionButtonRef.current = e.currentTarget;
                            setOpenActionId(course.id);
                          }
                        }}
                        className="inline-flex items-center justify-center w-7 h-7 rounded-full hover:bg-[#0A4D66]/40 text-gray-300 focus:outline-none focus:ring-1 focus:ring-[#7FD5FF]/50"
                      >
                        <Icon icon="mdi:dots-vertical" className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {approvalCourseId && (
        <ApprovalDialog
          module="courses"
          recordId={approvalCourseId}
          title="Course approval"
          onClose={() => {
            setApprovalCourseId(null);
            if (searchParams.has("course")) {
              searchParams.delete("course");
              setSearchParams(searchParams, { replace: true });
            }
          }}
        />
      )}

      <RegisterCourseModal
        open={showRegisterModal}
        onClose={() => setShowRegisterModal(false)}
      />

      <EditCourseModal course={editingCourse} onClose={() => setEditingCourse(null)} />

      <FloatingActionMenu
        open={openActionId !== null && openActionCourse !== null}
        anchorRef={actionButtonRef}
        onClose={() => setOpenActionId(null)}
        widthClassName="w-40"
      >
        {openActionCourse && (
          <div className="py-1 text-xs text-gray-200">
            <button
              type="button"
              onClick={() => {
                navigate(`/dashboard/personnel/${openActionCourse.personnel_id}`);
                setOpenActionId(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[#0A4D66]/40 text-left"
            >
              <Icon icon="mdi:account-outline" className="w-4 h-4" />
              View Personnel
            </button>
            {coursesNeedApproval && (
              <button
                type="button"
                onClick={() => {
                  setApprovalCourseId(openActionCourse.id);
                  setOpenActionId(null);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[#0A4D66]/40 text-left"
              >
                <Icon icon="mdi:file-sign" className="w-4 h-4" />
                Approval
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingCourse(openActionCourse);
                setOpenActionId(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[#0A4D66]/40 text-left"
            >
              <Icon icon="mdi:pencil-outline" className="w-4 h-4" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => {
                handleDeleteCourse(openActionCourse.id);
                setOpenActionId(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-red-900/40 text-left text-red-400"
            >
              <Icon icon="mdi:trash-can-outline" className="w-4 h-4" />
              Delete
            </button>
          </div>
        )}
      </FloatingActionMenu>
    </div>
  );
};
