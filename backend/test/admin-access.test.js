import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createAuthTestContext } from "../test-support/authTestContext.js";

const context = createAuthTestContext("adminaccess");
const { api, pool, users } = context;

before(() => context.setup());
after(() => context.cleanup());

test("admins can change roles and instructor assignments while preserving student enrollment", async () => {
  const path = `/admin/people/${users.student}/access`;
  assert.equal(
    (
      await api(path, {
        as: "teacher",
        method: "PATCH",
        body: { role: "instructor", moduleIds: [context.moduleId] },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await api(path, {
        as: "admin",
        method: "PATCH",
        body: { role: "administrator", moduleIds: [context.moduleId] },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await api(path, {
        as: "admin",
        method: "PATCH",
        body: { role: "unknown", moduleIds: [] },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await api(path, {
        as: "admin",
        method: "PATCH",
        body: { role: "instructor", moduleIds: [2147483647] },
      })
    ).status,
    400,
  );

  const promoted = await api(path, {
    as: "admin",
    method: "PATCH",
    body: { role: "instructor", moduleIds: [context.moduleId] },
  });
  assert.equal(promoted.status, 200);
  assert.deepEqual(promoted.body.person, {
    id: users.student,
    role: "Instructor",
    student: false,
    status: "Active",
    modules: [context.moduleId],
  });

  const instructor = await pool.query(
    "SELECT student, teacher, administrator FROM users WHERE userID = $1",
    [users.student],
  );
  assert.deepEqual(instructor.rows[0], {
    student: false,
    teacher: true,
    administrator: false,
  });
  const assigned = await pool.query(
    "SELECT moduleID FROM moduleTeachers WHERE userID = $1",
    [users.student],
  );
  assert.deepEqual(assigned.rows.map((row) => row.moduleid), [context.moduleId]);
  const enrollment = await pool.query(
    "SELECT status FROM moduleStudents WHERE moduleID = $1 AND userID = $2",
    [context.moduleId, users.student],
  );
  assert.equal(enrollment.rows[0].status, "active");

  const restored = await api(path, {
    as: "admin",
    method: "PATCH",
    body: { role: "student", moduleIds: [] },
  });
  assert.equal(restored.status, 200);
  assert.deepEqual(restored.body.person, {
    id: users.student,
    role: "Student",
    student: true,
    status: "Active",
    modules: [context.moduleId],
  });
  assert.equal((await api("/gradebook", { as: "student" })).status, 200);
  const removedAssignments = await pool.query(
    "SELECT 1 FROM moduleTeachers WHERE userID = $1",
    [users.student],
  );
  assert.equal(removedAssignments.rowCount, 0);

  const promotedToAdmin = await api(`/admin/people/${users.teacher}/access`, {
    as: "admin",
    method: "PATCH",
    body: { role: "administrator", moduleIds: [] },
  });
  assert.equal(promotedToAdmin.status, 200);
  assert.equal(promotedToAdmin.body.person.role, "Administrator");
  assert.equal(promotedToAdmin.body.person.modules.length, 0);
});

test("role changes cannot remove the acting administrator's own access", async () => {
  const selfDemotion = await api(`/admin/people/${users.admin}/access`, {
    as: "admin",
    method: "PATCH",
    body: { role: "student", moduleIds: [] },
  });
  assert.equal(selfDemotion.status, 409);

  const notFound = await api("/admin/people/2147483647/access", {
    as: "admin",
    method: "PATCH",
    body: { role: "student", moduleIds: [] },
  });
  assert.equal(notFound.status, 404);
});
