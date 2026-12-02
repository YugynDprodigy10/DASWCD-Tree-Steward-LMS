import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../api/client.js";
import { modules as demoModules } from "../data/course";

// Signed-in users get the module list from the API, which leaves out modules
// an admin has hidden from them. The demo (no account) keeps the sample list.
// `ready` is false while a signed-in user's list is still loading, so the app
// doesn't treat a module missing from the sample list as hidden. A signed-in
// user whose list can't load gets an empty list and `error`, never the samples.
export function useCourseModules(user) {
  const [state, setState] = useState({ user: null, modules: null, error: "" });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!user?.getAccessTokenSilently) return undefined;
    let active = true;
    apiRequest(user, "/modules")
      .then(({ modules }) => {
        if (active) setState({ user, modules, error: "" });
      })
      .catch((error) => {
        if (active) {
          setState({
            user,
            modules: [],
            error: error.message || "The course could not be loaded.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [user, version]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  const signedIn = Boolean(user?.getAccessTokenSilently);
  const current = state.user === user;
  return {
    modules: signedIn ? (current ? state.modules : demoModules) : demoModules,
    ready: !signedIn || current,
    error: signedIn && current ? state.error : "",
    reload,
  };
}
