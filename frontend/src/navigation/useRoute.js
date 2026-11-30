import { useSyncExternalStore } from "react";
import { readRoute, setAvailableModuleIds } from "./route.js";

function subscribe(listener) {
  window.addEventListener("popstate", listener);
  window.addEventListener("app-navigation", listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener("app-navigation", listener);
  };
}

export function useRoute(modules) {
  const search = useSyncExternalStore(subscribe, () => window.location.search);
  setAvailableModuleIds(modules?.map((module) => module.id) ?? null);
  return readRoute(search);
}
