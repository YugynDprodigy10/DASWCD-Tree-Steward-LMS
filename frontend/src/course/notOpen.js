// Rules and wording for the screen a signed-in person sees when they have no
// modules to open: none released yet, none assigned, or the list couldn't load.

export function courseNotOpen({ signedIn, ready, moduleCount }) {
  return Boolean(signedIn) && Boolean(ready) && moduleCount === 0;
}

// The empty screen replaces the Home page. A load error replaces every page,
// so nobody works from a stale or sample module list.
export function showCourseNotOpen({ notOpen, page, error }) {
  return Boolean(notOpen) && (page === "Home" || Boolean(error));
}

export function courseNotOpenCopy(audience, error) {
  if (error) {
    return {
      title: "We couldn’t load your course",
      body: "Something went wrong while loading your modules. Check your connection and try again.",
      action: "Try again",
    };
  }
  if (audience === "admin") {
    return {
      title: "There are no active modules",
      body: "Create a module, or restore an archived one, from the admin workspace. It will appear here as soon as it exists.",
      action: "Check again",
    };
  }
  if (audience === "instructor") {
    return {
      title: "No modules are available to you yet",
      body: "An administrator hasn’t assigned you to a module or released one to instructors. Once they do, it will appear here.",
      action: "Check again",
    };
  }
  return {
    title: "Your course hasn’t opened yet",
    body: "You’re enrolled in the Tree Steward Program. Your instructors haven’t released any modules yet. New modules appear here as soon as they open.",
    action: "Check again",
  };
}
