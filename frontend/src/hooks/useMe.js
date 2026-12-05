import { useAuth } from "@/context/AuthContext";
import { browserTz } from "@/utils/time";

export function useMe() {
  const { user } = useAuth();
  return user;
}

export function useMyTz() {
  const me = useMe();
  return me?.profile?.timezone || browserTz();
}
