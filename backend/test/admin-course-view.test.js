import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createAuthTestContext } from "../test-support/authTestContext.js";

// Administrators can open the course as an instructor. The admin in this test
// isn't assigned to the module, so every action relies on admin access alone.
const context = createAuthTestContext("admincourse");
const { api } = context;

before(() => context.setup());
after(() => context.cleanup());

test("admins can do everything an instructor can in any module", async () => {
  const quiz = await api(`/modules/${context.moduleId}/quizzes`, {
    as: "admin",
    method: "POST",
    body: { title: "Admin-built quiz" },
  });
  assert.equal(quiz.status, 201);
  const quizId = quiz.body.quiz.id;
  const question = await api(`/quizzes/${quizId}/questions`, {
    as: "admin",
    method: "POST",
    body: {
      text: "Which tree is native?",
      points: 1,
      choices: [
        { text: "Desert willow", isCorrect: true },
        { text: "Tree of heaven", isCorrect: false },
      ],
    },
  });
  assert.equal(question.status, 201);
  assert.equal(
    (await api(`/quizzes/${quizId}/publish`, { as: "admin", method: "POST" })).status,
    200,
  );
  const drafts = await api(`/modules/${context.moduleId}/quizzes`, { as: "admin" });
  assert.equal(drafts.status, 200);
  assert.ok(drafts.body.quizzes.some((item) => item.id === quizId));

  const announcement = await api(`/modules/${context.moduleId}/announcements`, {
    as: "admin",
    method: "POST",
    body: { title: "From the program office", description: "Welcome!", published: false },
  });
  assert.equal(announcement.status, 201);
  const listed = await api(`/modules/${context.moduleId}/announcements`, { as: "admin" });
  assert.ok(listed.body.announcements.some((item) => item.id === announcement.body.announcement.id),
    "admins see draft announcements");
  assert.equal(
    (await api(`/announcements/${announcement.body.announcement.id}`, { as: "admin", method: "DELETE" })).status,
    200,
  );

  const gradebook = await api("/gradebook", { as: "admin" });
  assert.ok(gradebook.body.modules.some((module) => module.moduleId === context.moduleId));
  const analytics = await api(`/activity/modules/${context.moduleId}/summary`, { as: "admin" });
  assert.equal(analytics.status, 200);

  const modules = await api("/modules", { as: "admin" });
  assert.ok(modules.body.modules.some((module) => module.id === context.moduleId));
});
