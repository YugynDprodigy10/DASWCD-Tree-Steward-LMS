import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createAuthTestContext } from "../test-support/authTestContext.js";

const context = createAuthTestContext("modulemanagement");
const { api, pool } = context;
// Module titles are unique, so give this run's modules their own names.
const run = Date.now().toString(36);
const created = [];

before(() => context.setup());
after(async () => {
  if (created.length) {
    await pool.query("DELETE FROM moduleStudents WHERE moduleID = ANY($1)", [created]);
    await pool.query("DELETE FROM modules WHERE moduleID = ANY($1)", [created]);
  }
  await context.cleanup();
});

async function createModule(title, description = "") {
  const result = await api("/admin/modules", {
    as: "admin",
    method: "POST",
    body: { title, description },
  });
  if (result.status === 201) created.push(result.body.module.id);
  return result;
}

test("admins create a module that starts hidden and unarchived", async () => {
  const result = await createModule(`Soil labs ${run}`, "  Hands-on soil testing  ");
  assert.equal(result.status, 201);
  assert.equal(result.body.module.title, `Soil labs ${run}`);
  assert.equal(result.body.module.description, "Hands-on soil testing");
  assert.equal(result.body.module.studentsVisible, false);
  assert.equal(result.body.module.instructorsVisible, false);
  assert.equal(result.body.module.archived, false);

  const listed = await api("/admin/modules", { as: "admin" });
  assert.ok(listed.body.modules.some((module) => module.id === result.body.module.id));
});

test("admins can rename a module and change its description, and it is saved", async () => {
  const { body } = await createModule(`Pruning ${run}`);
  const id = body.module.id;

  const renamed = await api(`/admin/modules/${id}`, {
    as: "admin",
    method: "PATCH",
    body: { title: `Pruning basics ${run}` },
  });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.module.title, `Pruning basics ${run}`);

  const described = await api(`/admin/modules/${id}`, {
    as: "admin",
    method: "PATCH",
    body: { description: "When and how to prune" },
  });
  assert.equal(described.status, 200);
  assert.equal(described.body.module.title, `Pruning basics ${run}`, "keeps the title");
  assert.equal(described.body.module.description, "When and how to prune");

  const stored = await pool.query(
    "SELECT name, description FROM modules WHERE moduleID = $1",
    [id],
  );
  assert.deepEqual(stored.rows[0], {
    name: `Pruning basics ${run}`,
    description: "When and how to prune",
  });
});

test("archiving hides a module everywhere, and restoring brings it back", async () => {
  const { body } = await createModule(`Rainwater ${run}`);
  const id = body.module.id;
  await api(`/admin/modules/${id}/visibility`, {
    as: "admin",
    method: "PATCH",
    body: { studentsVisible: true, instructorsVisible: true },
  });
  const listedFor = async (as) =>
    (await api("/modules", { as })).body.modules.some((module) => module.id === id);
  assert.equal(await listedFor("student"), true);

  const archived = await api(`/admin/modules/${id}`, {
    as: "admin",
    method: "PATCH",
    body: { archived: true },
  });
  assert.equal(archived.status, 200);
  assert.equal(archived.body.module.archived, true);
  for (const as of ["student", "teacher", "admin"]) {
    assert.equal(await listedFor(as), false, `archived module hidden from ${as}`);
  }
  // It stays in the admin list so it can be restored.
  const adminList = await api("/admin/modules", { as: "admin" });
  assert.equal(adminList.body.modules.find((module) => module.id === id).archived, true);

  const restored = await api(`/admin/modules/${id}`, {
    as: "admin",
    method: "PATCH",
    body: { archived: false },
  });
  assert.equal(restored.status, 200);
  assert.equal(restored.body.module.archived, false);
  assert.equal(await listedFor("student"), true);
});

test("module titles are unique regardless of case", async () => {
  const first = await createModule(`Mulch ${run}`);
  assert.equal(first.status, 201);
  const duplicate = await createModule(`MULCH ${run}`);
  assert.equal(duplicate.status, 409);

  const other = await createModule(`Compost ${run}`);
  const renamed = await api(`/admin/modules/${other.body.module.id}`, {
    as: "admin",
    method: "PATCH",
    body: { title: `mulch ${run}` },
  });
  assert.equal(renamed.status, 409);
});

test("module changes are validated and limited to admins", async () => {
  assert.equal((await createModule("   ")).status, 400);
  assert.equal((await createModule("x".repeat(121))).status, 400);
  assert.equal((await createModule(`Long ${run}`, "x".repeat(1001))).status, 400);

  const { body } = await createModule(`Guarded ${run}`);
  const id = body.module.id;
  const patch = (as, patchBody) =>
    api(`/admin/modules/${id}`, { as, method: "PATCH", body: patchBody });
  assert.equal((await patch("admin", {})).status, 400);
  assert.equal((await patch("admin", { archived: "yes" })).status, 400);
  assert.equal((await patch("admin", { title: "" })).status, 400);
  assert.equal(
    (await api("/admin/modules/999999", { as: "admin", method: "PATCH", body: { title: `Missing ${run}` } })).status,
    404,
  );

  for (const as of ["teacher", "student"]) {
    assert.equal((await patch(as, { title: `Hijacked ${run}` })).status, 403);
    const createAttempt = await api("/admin/modules", {
      as,
      method: "POST",
      body: { title: `Sneaky ${run}` },
    });
    assert.equal(createAttempt.status, 403);
  }
  const unchanged = await pool.query("SELECT name FROM modules WHERE moduleID = $1", [id]);
  assert.equal(unchanged.rows[0].name, `Guarded ${run}`);
});