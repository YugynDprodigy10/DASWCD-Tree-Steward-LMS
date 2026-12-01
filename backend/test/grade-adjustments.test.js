import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createAuthTestContext } from "../test-support/authTestContext.js";

const context = createAuthTestContext("adjustments");
const { api, pool, users } = context;

before(() => context.setup());
after(async () => {
  await pool.query("DELETE FROM moduleGradeAdjustments WHERE moduleID = $1", [context.moduleId]);
  await context.cleanup();
});

const path = () =>
  `/gradebook/modules/${context.moduleId}/students/${users.student}/adjustment`;

async function studentRow(as = "teacher") {
  const result = await api("/gradebook", { as });
  return result.body.modules
    .find((module) => module.moduleId === context.moduleId)
    ?.students?.find((student) => student.studentId === users.student);
}

async function publishedQuizTakenOnce(correct) {
  const created = await api(`/modules/${context.moduleId}/quizzes`, {
    as: "teacher",
    method: "POST",
    body: { title: "Adjusted quiz" },
  });
  const quizId = created.body.quiz.id;
  const question = (
    await api(`/quizzes/${quizId}/questions`, {
      as: "teacher",
      method: "POST",
      body: {
        text: "Which tree is native here?",
        points: 1,
        choices: [
          { text: "Desert willow", isCorrect: true },
          { text: "Tree of heaven", isCorrect: false },
        ],
      },
    })
  ).body.quiz.questions[0];
  await api(`/quizzes/${quizId}/publish`, { as: "teacher", method: "POST" });
  const choice = question.choices.find((item) => item.isCorrect === correct) ??
    question.choices[correct ? 0 : 1];
  const attempt = await api(`/quizzes/${quizId}/attempts`, {
    as: "student",
    method: "POST",
    body: { answers: [{ questionId: question.id, choiceId: choice.id }] },
  });
  assert.equal(attempt.status, 201);
}

test("a teacher's adjustment replaces the grade and keeps the calculated one", async () => {
  await publishedQuizTakenOnce(false);
  const before = await studentRow();
  assert.equal(before.grade, 0);
  assert.equal(before.calculatedGrade, 0);
  assert.equal(before.adjustment, null);

  const saved = await api(path(), {
    as: "teacher",
    method: "PUT",
    body: { grade: 87.5, note: "  Excused question 3  " },
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.adjustment.grade, 87.5);
  assert.equal(saved.body.adjustment.note, "Excused question 3");
  assert.ok(saved.body.adjustment.updatedBy);

  const teacherView = await studentRow();
  assert.equal(teacherView.grade, 87.5);
  assert.equal(teacherView.calculatedGrade, 0);
  assert.equal(teacherView.adjustment.note, "Excused question 3");

  // The student sees the adjusted grade and the note too.
  const mine = (await api("/gradebook", { as: "student" })).body.modules.find(
    (module) => module.moduleId === context.moduleId,
  );
  assert.equal(mine.grade, 87.5);
  assert.equal(mine.calculatedGrade, 0);
  assert.equal(mine.adjustment.note, "Excused question 3");

  // Admins see it on every module.
  assert.equal((await studentRow("admin")).grade, 87.5);

  // Saving again updates it; clearing brings the calculated grade back.
  await api(path(), { as: "teacher", method: "PUT", body: { grade: 90 } });
  assert.equal((await studentRow()).grade, 90);
  const cleared = await api(path(), { as: "teacher", method: "DELETE" });
  assert.equal(cleared.status, 200);
  const after = await studentRow();
  assert.equal(after.grade, 0);
  assert.equal(after.adjustment, null);
});

test("only the module's instructors and admins can adjust grades, within 0–100", async () => {
  for (const as of ["student", "otherTeacher"]) {
    const denied = await api(path(), { as, method: "PUT", body: { grade: 100 } });
    assert.equal(denied.status, 403, `${as} can't adjust`);
  }
  for (const grade of [-1, 100.5, "90", null, Number.NaN]) {
    const invalid = await api(path(), { as: "teacher", method: "PUT", body: { grade } });
    assert.equal(invalid.status, 400, `rejects ${String(grade)}`);
  }
  const longNote = await api(path(), {
    as: "teacher",
    method: "PUT",
    body: { grade: 50, note: "x".repeat(501) },
  });
  assert.equal(longNote.status, 400);

  // A person who isn't an enrolled student in this module can't be adjusted.
  const notStudent = await api(
    `/gradebook/modules/${context.moduleId}/students/${users.teacher}/adjustment`,
    { as: "teacher", method: "PUT", body: { grade: 100 } },
  );
  assert.equal(notStudent.status, 404);

  const adminSaved = await api(path(), { as: "admin", method: "PUT", body: { grade: 100 } });
  assert.equal(adminSaved.status, 200);
  await api(path(), { as: "admin", method: "DELETE" });
});
