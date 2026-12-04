import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/caregiver/")({
  beforeLoad: () => {
    throw redirect({ to: "/caregiver/dashboard" });
  },
});
