// What an instructor sees on a module they don't teach: which modules they do
// teach, and a button to the first one.

const list = (ids) => ids.length === 1 ? `${ids[0]}` : `${ids.slice(0, -1).join(", ")} and ${ids.at(-1)}`;

// modules: the course's modules, each with `assigned` for the signed-in instructor.
// demo: the sample instructor teaches Week 2.
export function readOnlyNotice(modules, { demo = false } = {}) {
  const taught = modules.filter((module) => (demo ? module.id === 2 : module.assigned)).map((module) => module.id);
  if (taught.length === 0) {
    return {
      text: "This module is read-only. You aren't assigned to a module yet; an administrator can assign you.",
      target: null,
    };
  }
  return {
    text: `This module is read-only. You teach ${taught.length === 1 ? "Week" : "Weeks"} ${list(taught)}.`,
    target: taught[0],
    action: taught.length === 1 ? "Open my module →" : `Open Week ${taught[0]} →`,
  };
}
