import { useNavigate, useParams } from "react-router-dom";
import { Icon } from "@/shared/icons/Icon";
import { useAppDispatch, useAppSelector } from "@/app/store";
import { showToast } from "@/shared/store/toastSlice";
import { BackButton } from "@/shared/ui/button/BackButton";
import { useDeleteFacilityMutation, useGetFacilityByIdQuery } from "@/features/assets/api";

const fmtDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" }) : "-";

/** /dashboard/assets/facilities/:id — one point of interest (building / infrastructure). */
export const FacilityDetailsPage = () => {
  const { id } = useParams<{ id: string }>();
  const facilityId = Number(id);
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const permissions = useAppSelector((state) => state.auth.user?.permissions ?? []);
  const { data: facility, isLoading, isError } = useGetFacilityByIdQuery(facilityId, { skip: !facilityId });
  const [deleteFacility, { isLoading: isDeleting }] = useDeleteFacilityMutation();

  if (!facilityId) return <div className="p-10 text-center text-sm text-red-300">Invalid point of interest ID.</div>;
  if (isLoading) return <div className="p-10 text-center text-sm text-gray-400">Loading point of interest…</div>;
  if (isError || !facility) return <div className="p-10 text-center text-sm text-gray-400">Point of interest not found.</div>;

  const photo = facility.image_url || facility.image;
  const hasCoords =
    facility.latitude != null &&
    facility.longitude != null &&
    facility.latitude !== "" &&
    facility.longitude !== "" &&
    !Number.isNaN(Number(facility.latitude)) &&
    !Number.isNaN(Number(facility.longitude));

  const details: Array<[string, string]> = [
    ["Name", facility.name],
    ["Type", "Point of Interest"],
    ["Status", "Active"],
    ["Latitude", hasCoords ? String(facility.latitude) : "-"],
    ["Longitude", hasCoords ? String(facility.longitude) : "-"],
    ["Added", fmtDate(facility.created_at)],
    ["Last Updated", fmtDate(facility.updated_at)],
  ];

  const remove = async () => {
    if (!window.confirm(`Delete ${facility.name}? This action cannot be undone.`)) return;
    try {
      await deleteFacility(facility.id).unwrap();
      dispatch(showToast({ type: "success", message: "Point of interest deleted." }));
      navigate("/dashboard/assets?tab=facility");
    } catch {
      dispatch(showToast({ type: "error", message: "The point of interest could not be deleted." }));
    }
  };

  return (
    <div className="px-2 sm:px-4 lg:px-8 py-4 sm:py-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <BackButton fallbackUrl="/dashboard/assets?tab=facility" />
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold text-white uppercase tracking-wide truncate">{facility.name}</h1>
            <div className="text-xs text-gray-400">Point of Interest (POI)</div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0A4D66]/40 px-2.5 py-1 text-xs text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Active
          </span>
        </div>
        {permissions.includes("facilities.delete") && (
          <button
            type="button"
            disabled={isDeleting}
            onClick={() => void remove()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border border-red-500/50 text-red-300 hover:bg-red-500/10 disabled:opacity-50"
          >
            <Icon icon="mdi:trash-can-outline" className="w-4 h-4" />
            Delete
          </button>
        )}
      </div>

      <section className="bg-[#001219] border border-[#0A4D66]/40 rounded-xl p-4 sm:p-6 grid gap-6 md:grid-cols-[260px_1fr]">
        <div className="h-48 md:h-full min-h-48 rounded-lg border border-[#0A4D66]/25 bg-[#001825] overflow-hidden flex items-center justify-center">
          {photo ? (
            <img src={photo} alt={facility.name} className="w-full h-full object-cover" />
          ) : (
            <Icon icon="mdi:office-building" className="w-16 h-16 text-[#7FD5FF]" />
          )}
        </div>
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          {details.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-[11px] uppercase text-gray-400">{label}</dt>
              <dd className="mt-0.5 text-sm text-white break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="bg-[#001219] border border-[#0A4D66]/40 rounded-xl p-4 sm:p-6">
        <h2 className="text-xs font-bold uppercase text-[#7FD5FF] mb-2">Description</h2>
        <p className="text-sm text-gray-300 whitespace-pre-line">{facility.description?.trim() || "No description."}</p>
      </section>

      {hasCoords && (
        <section className="bg-[#001219] border border-[#0A4D66]/40 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-6 py-3 border-b border-[#0A4D66]/40">
            <h2 className="text-xs font-bold uppercase text-[#7FD5FF]">Location</h2>
          </div>
          <div className="h-80">
            <iframe
              title={`${facility.name} location`}
              className="w-full h-full border-0"
              loading="lazy"
              src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(facility.longitude) - 0.01}%2C${Number(facility.latitude) - 0.01}%2C${Number(facility.longitude) + 0.01}%2C${Number(facility.latitude) + 0.01}&layer=mapnik&marker=${facility.latitude}%2C${facility.longitude}`}
            />
          </div>
        </section>
      )}
    </div>
  );
};
