import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createAuthTestContext } from "../test-support/authTestContext.js";

const context = createAuthTestContext("enrollment");
const { api, pool, users, invitedUserIds } = context;
const run = Date.now().toString(36);
const createdModules = [];

before(() => context.setup());
after(async () => {
  if (createdModules.length) {
    await pool.query("DELETE FROM moduleTeachers WHERE moduleID = ANY($1)", [createdModules]);
    await pool.query("DELETE FROM moduleStudents WHERE moduleID = ANY($1)", [createdModules]);
    await pool.query("DELETE FROM modules WHERE moduleID = ANY($1)", [createdModules]);
  }
  await context.cleanup();
});

async function createModule(title) {
  const result = await api("/admin/modules", { as: "admin", method: "POST", body: { title } });
  assert.equal(result.status, 201);
  createdModules.push(result.body.module.id);
  return result.body.module.id;
}

async function activeModules(userId) {
  const result = await pool.query(
    `SELECT moduleID FROM moduleStudents
     WHERE userID = $1 AND status = 'active' ORDER BY moduleID`,
    [userId],
  );
  return result.rows.map((row) => row.moduleid);
}

async function invite(body) {
  const result = await api("/admin/invitations", { as: "admin", method: "POST", body });
  if (result.status === 201) invitedUserIds.push(result.body.invitation.id);
  return result;
}

test("an invited student is enrolled in every active module by default", async () => {
  const result = await invite({
    name: "Whole Course Student",
    email: `${run}-whole@example.com`,
    role: "student",
  });
  assert.equal(result.status, 201);
  const userId = result.body.invitation.id;

  const expected = (
    await pool.query("SELECT moduleID FROM modules WHERE archived = FALSE ORDER BY moduleID")
  ).rows.map((row) => row.moduleid);
  // Other test files may add modules while this runs, so check the course is covered.
  const enrolled = await activeModules(userId);
  for (const moduleId of expected) assert.ok(enrolled.includes(moduleId), `enrolled in ${moduleId}`);
  assert.ok(enrolled.includes(context.moduleId));
  assert.ok(result.body.invitation.modules.includes(context.moduleId), "response lists the modules");

  const pending = await api("/admin/invitations", { as: "admin" });
  const listed = pending.body.invitations.find((item) => item.id === userId);
  assert.ok(listed.modules.includes(context.moduleId), "invitations list shows student modules");
});

test("an admin can invite a student into specific modules only", async () => {
  const result = await invite({
    name: "One Module Student",
    email: `${run}-one@example.com`,
    role: "student",
    moduleIds: [context.moduleId],
  });
  assert.equal(result.status, 201);
  assert.deepEqual(result.body.invitation.modules, [context.moduleId]);
  assert.deepEqual(await activeModules(result.body.invitation.id), [context.moduleId]);

  const missing = await invite({
    name: "Bad Module Student",
    email: `${run}-bad@example.com`,
    role: "student",
    moduleIds: [999999],
  });
  assert.equal(missing.status, 400);
  const adminWithModules = await invite({
    name: "Admin With Modules",
    email: `${run}-admin@example.com`,
    role: "administrator",
    moduleIds: [context.moduleId],
  });
  assert.equal(adminWithModules.status, 400);
});

test("new modules enroll every active student", async () => {
  const moduleId = await createModule(`Enrollment new ${run}`);
  const enrolled = (
    await pool.query(
      "SELECT userID FROM moduleStudents WHERE moduleID = $1 AND status = 'active'",
      [moduleId],
    )
  ).rows.map((row) => row.userid);
  assert.ok(enrolled.includes(users.student));
  assert.ok(enrolled.includes(users.outsider));
  assert.ok(!enrolled.includes(users.teacher), "instructors are not enrolled as students");
});

test("admins change a student's modules, and removed modules keep their history", async () => {
  const otherModule = await createModule(`Enrollment other ${run}`);
  const quizzes = () => api(`/modules/${context.moduleId}/quizzes`, { as: "student" });
  assert.equal((await quizzes()).status, 200);

  const narrowed = await api(`/admin/people/${users.student}/access`, {
    as: "admin",
    method: "PATCH",
    body: { role: "student", moduleIds: [otherModule] },
  });
  assert.equal(narrowed.status, 200);
  assert.deepEqual(narrowed.body.person.modules, [otherModule]);
  assert.equal((await quizzes()).status, 403, "no access once removed from the module");

  const kept = await pool.query(
    "SELECT status FROM moduleStudents WHERE moduleID = $1 AND userID = $2",
    [context.moduleId, users.student],
  );
  assert.equal(kept.rows[0].status, "inactive", "enrollment row kept, marked inactive");

  const restored = await api(`/admin/people/${users.student}/access`, {
    as: "admin",
    method: "PATCH",
    body: { role: "student", moduleIds: [context.moduleId, otherModule] },
  });
  assert.equal(restored.status, 200);
  assert.equal((await quizzes()).status, 200);

  const people = await api("/admin/people", { as: "admin" });
  const listed = people.body.people.find((person) => person.id === users.student);
  assert.ok(listed.modules.includes(context.moduleId));
  assert.ok(listed.modules.includes(otherModule));
});

test("instructors can delete announcements in their own modules only", async () => {
  const created = await api(`/modules/${context.moduleId}/announcements`, {
    as: "teacher",
    method: "POST",
    body: { title: `Field day ${run}`, description: "Bring water", published: true },
  });
  assert.equal(created.status, 201);
  const id = created.body.announcement.id;

  for (const as of ["student", "otherTeacher"]) {
    const denied = await api(`/announcements/${id}`, { as, method: "DELETE" });
    assert.equal(denied.status, 403, `${as} can't delete`);
  }
  const removed = await api(`/announcements/${id}`, { as: "teacher", method: "DELETE" });
  assert.equal(removed.status, 200);
  assert.equal(removed.body.deleted, true);
  const listed = await api(`/modules/${context.moduleId}/announcements`, { as: "teacher" });
  assert.ok(!listed.body.announcements.some((item) => item.id === id));
  assert.equal((await api(`/announcements/${id}`, { as: "teacher", method: "DELETE" })).status, 404);

  // A quiz id is not an announcement.
  const quiz = await api(`/modules/${context.moduleId}/quizzes`, {
    as: "teacher",
    method: "POST",
    body: { title: `Not an announcement ${run}` },
  });
  assert.equal(
    (await api(`/announcements/${quiz.body.quiz.id}`, { as: "teacher", method: "DELETE" })).status,
    404,
  );
});

test("archived modules and retired students leave the gradebook", async () => {
  const moduleId = await createModule(`Enrollment gradebook ${run}`);
  await api(`/admin/modules/${moduleId}/teachers`, {
    as: "admin",
    method: "PATCH",
    body: { teacherIds: [users.teacher] },
  });
  const teacherModules = async () =>
    (await api("/gradebook", { as: "teacher" })).body.modules;
  const inGradebook = async () =>
    (await teacherModules()).some((module) => module.moduleId === moduleId);
  assert.equal(await inGradebook(), true);

  // The new module enrolled every active student, including the outsider.
  const studentsIn = async (id) =>
    ((await teacherModules()).find((module) => module.moduleId === id)?.students ?? [])
      .map((student) => student.studentId);
  assert.ok((await studentsIn(moduleId)).includes(users.outsider));
  const retired = await api(`/admin/people/${users.outsider}/retirement`, {
    as: "admin",
    method: "PATCH",
    body: { retired: true },
  });
  assert.equal(retired.status, 200);
  assert.ok(!(await studentsIn(moduleId)).includes(users.outsider), "retired student hidden");

  await api(`/admin/modules/${moduleId}`, { as: "admin", method: "PATCH", body: { archived: true } });
  assert.equal(await inGradebook(), false);
});
