// Which module items a student has finished. Lessons and announcements are
// marked by hand; a quiz counts once it has been taken.

export function itemId(item) {
  return item.quiz ? item.quiz.id : item.block.id;
}

export function isCompleted(item, completedIds) {
  if (item.quiz) return Boolean(item.quiz.lastScore);
  return completedIds.includes(item.block.id);
}

// splits the module's items into what's still to do and what's done, keeping order
export function splitByCompletion(items, completedIds) {
  const todo = [];
  const done = [];
  for (const item of items) (isCompleted(item, completedIds) ? done : todo).push(item);
  return { todo, done };
}

// moving swaps an item with its neighbour; returns the two new orders, or null at the ends
export function swapOrders(items, index, direction) {
  const otherIndex = direction === "up" ? index - 1 : index + 1;
  const current = items[index];
  const other = items[otherIndex];
  if (!current || !other) return null;
  return { [itemId(current)]: other.order, [itemId(other)]: current.order };
}

// a short line for a lesson card: what kinds of sections it has
export function lessonParts(content = []) {
  const kinds = new Set(content.map((block) => block.type));
  const parts = [kinds.has("text") && "Reading", kinds.has("pdf") && "PDF", kinds.has("video") && "Video"].filter(Boolean);
  if (!parts.length) return "Lesson";
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}
