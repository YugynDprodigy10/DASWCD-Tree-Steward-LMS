import { useCallback, useEffect, useState } from "react";
import { quizRequest } from "../quiz/service.js";

// Loads /api/gradebook for a signed-in user. Students get their own grades;
// instructors get their assigned modules; admins get every module.
export function useGradebook(user) {
  const [state, setState] = useState({ user: null, modules: [], error: "", loading: true });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!user) return undefined;
    let active = true;
    quizRequest(user, "/gradebook")
      .then(({ modules }) => {
        if (active) setState({ user, modules, error: "", loading: false });
      })
      .catch((error) => {
        if (active) setState({ user, modules: [], error: error.message, loading: false });
      });
    return () => {
      active = false;
    };
  }, [user, version]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  const current = state.user === user
    ? state
    : { modules: [], error: "", loading: Boolean(user) };
  return { ...current, reload };
}

export { formatPercent, moduleComplete, summarizeProgress } from "./summary.js";
