import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createAuthTestContext } from "../test-support/authTestContext.js";

const context = createAuthTestContext("adminstudents");
const { api, pool, users } = context;

before(() => context.setup());
after(() => context.cleanup());

test("admins can retire and restore a student's account role without changing enrollment", async () => {
  const path = `/admin/people/${users.student}/retirement`;
  const denied = await api(path, {
    as: "teacher",
    method: "PATCH",
    body: { retired: true },
  });
  assert.equal(denied.status, 403);

  const invalid = await api(path, {
    as: "admin",
    method: "PATCH",
    body: { retired: "true" },
  });
  assert.equal(invalid.status, 400);

  const retired = await api(path, {
    as: "admin",
    method: "PATCH",
    body: { retired: true },
  });
  assert.equal(retired.status, 200);
  assert.deepEqual(retired.body.person, {
    id: users.student,
    student: false,
    status: "Retired",
  });
  assert.equal((await api("/gradebook", { as: "student" })).status, 403);

  const listing = await api("/admin/people", { as: "admin" });
  const person = listing.body.people.find((item) => item.id === users.student);
  const instructor = listing.body.people.find(
    (item) => item.id === users.teacher,
  );
  assert.equal(person.role, "Student");
  assert.equal(person.student, false);
  assert.equal(person.status, "Retired");
  assert.equal(instructor.status, "Active");

  const enrollment = await pool.query(
    "SELECT status FROM moduleStudents WHERE moduleID = $1 AND userID = $2",
    [context.moduleId, users.student],
  );
  assert.equal(enrollment.rows[0].status, "active");

  const restored = await api(path, {
    as: "admin",
    method: "PATCH",
    body: { retired: false },
  });
  assert.equal(restored.status, 200);
  assert.equal(restored.body.person.student, true);
  assert.equal(restored.body.person.status, "Active");
  assert.equal((await api("/gradebook", { as: "student" })).status, 200);
});

test("student retirement cannot be applied to non-student accounts", async () => {
  const result = await api(`/admin/people/${users.teacher}/retirement`, {
    as: "admin",
    method: "PATCH",
    body: { retired: true },
  });
  assert.equal(result.status, 409);

  const missing = await api("/admin/people/2147483647/retirement", {
    as: "admin",
    method: "PATCH",
    body: { retired: true },
  });
  assert.equal(missing.status, 404);
});
