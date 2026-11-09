import {useSyncExternalStore} from "react";
import {session} from "../api";

export function useSession(){
    const token = useSyncExternalStore(session.subscribe, session.getToken)
    return {token, isAuthenticated: token !== null}
}