import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createAuthTestContext } from "../test-support/authTestContext.js";

const context = createAuthTestContext("modulepages");
const { api, pool } = context;

before(() => context.setup());
after(() => context.cleanup());

async function announcement(title, published = true) {
  const created = await api(`/modules/${context.moduleId}/announcements`, {
    as: "teacher", method: "POST", body: { title, description: `${title} text`, published },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  return created.body.announcement.id;
}

async function orderOf() {
  const result = await pool.query(
    "SELECT modulePageID FROM modulePages WHERE moduleID = $1 ORDER BY modulePageOrder",
    [context.moduleId],
  );
  return result.rows.map((row) => row.modulepageid);
}

const move = (pageId, direction, as = "teacher") =>
  api(`/pages/${pageId}/move`, { as, method: "POST", body: { direction } });
const mark = (pageId, completed, as = "student") =>
  api(`/pages/${pageId}/completion`, { as, method: "PUT", body: { completed } });
const completions = (as = "student") => api(`/modules/${context.moduleId}/completions`, { as });

test("instructors move items up and down, and the order is saved", async () => {
  const first = await announcement("First");
  const second = await announcement("Second");
  const third = await announcement("Third", false); // drafts move too
  assert.deepEqual(await orderOf(), [first, second, third]);

  const up = await move(third, "up");
  assert.equal(up.status, 200);
  assert.equal(up.body.moved, true);
  assert.deepEqual(await orderOf(), [first, third, second]);

  assert.equal((await move(first, "down", "admin")).status, 200, "admins can reorder any module");
  assert.deepEqual(await orderOf(), [third, first, second]);

  // already at the ends: nothing changes
  assert.equal((await move(third, "up")).body.moved, false);
  assert.equal((await move(second, "down")).body.moved, false);
  assert.deepEqual(await orderOf(), [third, first, second]);

  // the announcements list comes back in the new order
  const listed = await api(`/modules/${context.moduleId}/announcements`, { as: "teacher" });
  assert.deepEqual(listed.body.announcements.map((item) => item.id), [third, first, second]);
});

test("only the module's instructors can reorder, and requests are checked", async () => {
  const page = await announcement("Reorder checks");
  assert.equal((await api(`/pages/${page}/move`, { method: "POST", body: { direction: "up" } })).status, 401);
  assert.equal((await move(page, "up", "otherTeacher")).status, 403);
  assert.equal((await move(page, "up", "student")).status, 403);
  assert.equal((await move(page, "sideways")).status, 400);
  assert.equal((await move(999999999, "up")).status, 404);
});

test("students mark lessons and announcements complete, and can undo it", async () => {
  const page = await announcement("Read me");
  assert.deepEqual((await completions()).body.pageIds, []);

  assert.equal((await mark(page, true)).status, 200);
  assert.equal((await mark(page, true)).status, 200, "marking twice is fine");
  assert.deepEqual((await completions()).body.pageIds, [page]);

  const undone = await mark(page, false);
  assert.deepEqual(undone.body, { pageId: page, completed: false });
  assert.deepEqual((await completions()).body.pageIds, []);

  // completions belong to each student, and go away with the page
  await mark(page, true);
  const deleted = await api(`/announcements/${page}`, { as: "teacher", method: "DELETE" });
  assert.equal(deleted.status, 200);
  const left = await pool.query("SELECT 1 FROM pageCompletions WHERE modulePageID = $1", [page]);
  assert.equal(left.rowCount, 0);
});

test("completion is only for students, on published items they can see", async () => {
  const draft = await announcement("Draft item", false);
  const published = await announcement("Published item");
  const quiz = await pool.query(
    `INSERT INTO modulePages (moduleID, modulePageOrder, modulePageTitle, pageType, quizTitle, published)
     SELECT $1, COALESCE(MAX(modulePageOrder), 0) + 1, 'Quiz', 'quiz', 'Quiz', TRUE
     FROM modulePages WHERE moduleID = $1 RETURNING modulePageID`,
    [context.moduleId],
  );
  const quizId = quiz.rows[0].modulepageid;

  assert.equal((await api(`/pages/${published}/completion`, { method: "PUT", body: { completed: true } })).status, 401);
  assert.equal((await mark(draft, true)).status, 404, "drafts look missing");
  assert.equal((await mark(published, true, "outsider")).status, 404, "not enrolled in the module");
  assert.equal((await mark(published, true, "teacher")).status, 403);
  assert.equal((await mark(quizId, true)).status, 400, "quizzes are completed by taking them");
  assert.equal((await api(`/pages/${published}/completion`, { as: "student", method: "PUT", body: {} })).status, 400);
  assert.equal((await completions("outsider")).status, 403);

  await pool.query("UPDATE modules SET studentsVisible = FALSE WHERE moduleID = $1", [context.moduleId]);
  try {
    assert.equal((await mark(published, true)).status, 404, "hidden modules can't be marked");
  } finally {
    await pool.query("UPDATE modules SET studentsVisible = TRUE WHERE moduleID = $1", [context.moduleId]);
  }
  await pool.query("DELETE FROM modulePages WHERE modulePageID = $1", [quizId]);
});
