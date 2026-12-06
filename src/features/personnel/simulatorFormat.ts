import { downloadCsvFile } from "@/shared/utils/csv";
import type { SimulatorSession } from "./simulatorApi";

export const formatSimDate = (d: string | null | undefined) =>
  d ? new Date(d.slice(0, 10) + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";

export const simHours = (h: number | null | undefined) => `${Number(h ?? 0).toFixed(1)} h`;

/** CSV of the rows shown, in the simulator log's column order. */
export const exportSimulatorCsv = (rows: SimulatorSession[], filename: string) =>
  downloadCsvFile(filename, [
    ["Date", "Aircrew Name", "Service No", "Instructor", "Aircraft Category", "Aircraft", "Simulator Device Type", "Training Type", "Exercise Type", "Simulated Conditions", "Crew Role", "Hours", "Authenticated By", "Authenticated At", "Remarks"],
    ...rows.map((s) => [
      s.session_date?.slice(0, 10) ?? "",
      s.personnel?.name ?? "",
      s.personnel?.service_number ?? "",
      s.instructor_display ?? "",
      s.labels.aircraft_category,
      s.labels.aircraft_type,
      s.labels.device_type,
      s.labels.training_type,
      s.labels.exercise_type,
      s.labels.simulated_conditions,
      s.labels.crew_role,
      String(s.duration_hours),
      s.authenticated_by ?? "",
      s.authenticated_at ?? "",
      s.remarks ?? "",
    ]),
  ]);
