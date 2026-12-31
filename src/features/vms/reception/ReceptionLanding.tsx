import type { ReactElement } from "react";
import { Navigate } from "react-router-dom";
import { useSqPermissions } from "@/features/safety/components/sqHelpers";
import { useAppSelector } from "@/app/store";

/** The dashboard home, except for reception staff with no dashboard of their own: they start at the reception desk. */
export const ReceptionLanding = ({ children }: { children: ReactElement }) => {
  const { has } = useSqPermissions();
  const hasDashboard = useAppSelector((state) => (state.auth.user?.permissions ?? []).some((p) => p.startsWith("dashboard.")));
  return has("vms.reception") && !hasDashboard ? <Navigate to="/dashboard/visitors" replace /> : children;
};
