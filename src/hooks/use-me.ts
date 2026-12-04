import { useQuery } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { currentUserQuery } from "@/lib/auth";
import { browserTz } from "@/lib/time";

export function useMe() {
  const { me } = useRouteContext({ from: "/_authenticated" });
  const { data } = useQuery({ ...currentUserQuery(me.id), initialData: me });
  return data;
}

export function useMyTz() {
  const me = useMe();
  return me.profile?.timezone || browserTz();
}
