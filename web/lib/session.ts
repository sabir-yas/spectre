/* Who the server thinks we are, and how much live voice is left. Nothing here is enforced here. */
import { useCallback, useEffect, useState } from "react";
import { api, type SessionInfo } from "./api";

export function useSession() {
  const [info, setInfo] = useState<SessionInfo>();
  const refresh = useCallback(() => { api.session().then(setInfo, () => setInfo(undefined)); }, []);
  useEffect(refresh, [refresh]);
  return { info, refresh };
}
export type Session = ReturnType<typeof useSession>;
