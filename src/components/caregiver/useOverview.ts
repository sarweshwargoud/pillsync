import { useMemo } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { caregiverOverviewQuery } from "@/lib/queries";
import { summarizePatients } from "@/lib/caregiver";

export function useCaregiverOverview(caregiverId: string) {
  const { data } = useSuspenseQuery(caregiverOverviewQuery(caregiverId));
  return useMemo(() => summarizePatients(data), [data]);
}
