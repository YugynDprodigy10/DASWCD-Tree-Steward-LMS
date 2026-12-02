import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../api/client.js";

const DEMO_KEY = "steward-demo-completed";

function demoIds() {
  try {
    return JSON.parse(sessionStorage.getItem(DEMO_KEY)) || [];
  } catch {
    return [];
  }
}

// The lessons and announcements a student has marked complete in a module.
// Signed in: saved in the database. Demo: kept for this browser session.
export function useCompletions(user, moduleId, enabled) {
  const key = `${user?.id ?? "demo"}:${moduleId}`;
  const [state, setState] = useState({ key: null, ids: [], error: "" });

  useEffect(() => {
    if (!enabled || !user) return undefined;
    let active = true;
    apiRequest(user, `/modules/${moduleId}/completions`)
      .then(({ pageIds }) => { if (active) setState({ key, ids: pageIds, error: "" }); })
      .catch((error) => { if (active) setState({ key, ids: [], error: error.message }); });
    return () => { active = false; };
  }, [user, moduleId, enabled, key]);

  const [demo, setDemo] = useState(demoIds);
  const ids = !enabled ? [] : user ? (state.key === key ? state.ids : []) : demo;

  const setCompleted = useCallback(async (id, completed) => {
    if (!user) {
      const next = completed ? [...new Set([...demoIds(), id])] : demoIds().filter((item) => item !== id);
      try { sessionStorage.setItem(DEMO_KEY, JSON.stringify(next)); } catch { /* still works for this page */ }
      setDemo(next);
      return;
    }
    await apiRequest(user, `/pages/${id}/completion`, "PUT", { completed });
    setState((current) => ({
      key,
      error: "",
      ids: completed
        ? [...new Set([...(current.key === key ? current.ids : []), id])]
        : (current.key === key ? current.ids : []).filter((item) => item !== id),
    }));
  }, [user, key]);

  return { ids, error: user && state.key === key ? state.error : "", setCompleted };
}
