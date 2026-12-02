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

// Pass the module list, or "pending" while it is still loading.
// preferredModuleId: where to start when the address doesn't name a module
// (an instructor's first module); otherwise the first module in the list
export function useRoute(modules, preferredModuleId) {
  const search = useSyncExternalStore(subscribe, () => window.location.search);
  setAvailableModuleIds(
    modules === "pending" ? "pending" : modules?.map((module) => module.id) ?? null,
    preferredModuleId,
  );
  return readRoute(search);
}
