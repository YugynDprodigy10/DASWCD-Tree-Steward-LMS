import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createAuthTestContext } from "../test-support/authTestContext.js";

const context = createAuthTestContext("gradebook");
const { api } = context;

before(() => context.setup());
after(() => context.cleanup());

async function createPublishedQuiz(title, questionCount) {
  const created = await api(`/modules/${context.moduleId}/quizzes`, {
    as: "teacher",
    method: "POST",
    body: { title },
  });
  assert.equal(created.status, 201);
  const quizId = created.body.quiz.id;
  const questions = [];
  for (let index = 0; index < questionCount; index += 1) {
    const response = await api(`/quizzes/${quizId}/questions`, {
      as: "teacher",
      method: "POST",
      body: {
        text: `${title} question ${index + 1}`,
        choices: [
          { text: "Correct", isCorrect: true },
          { text: "Incorrect", isCorrect: false },
        ],
      },
    });
    assert.equal(response.status, 201);
    questions.push(response.body.quiz.questions.at(-1));
  }
  assert.equal(
    (await api(`/quizzes/${quizId}/publish`, {
      as: "teacher",
      method: "POST",
    })).status,
    200,
  );
  return { quizId, questions };
}

async function submitAnswers(quizId, questions, correctCount) {
  const answer = await api(`/quizzes/${quizId}/attempts`, {
    as: "student",
    method: "POST",
    body: {
      answers: questions.map((question, index) => ({
        questionId: question.id,
        choiceId: question.choices[index < correctCount ? 0 : 1].id,
      })),
    },
  });
  assert.equal(answer.status, 201);
}

test("module grades weight every question equally across published quizzes", async () => {
  const first = await createPublishedQuiz("Long quiz", 5);
  const second = await createPublishedQuiz("Short quiz", 1);
  const draft = await api(`/modules/${context.moduleId}/quizzes`, {
    as: "teacher",
    method: "POST",
    body: { title: "Draft quiz" },
  });
  assert.equal(draft.status, 201);

  await submitAnswers(first.quizId, first.questions, 1);
  let gradebook = await api("/gradebook", { as: "student" });
  assert.equal(gradebook.status, 200);
  assert.equal(gradebook.body.modules.length, 1);
  assert.equal(gradebook.body.modules[0].grade, null);
  assert.equal(gradebook.body.modules[0].completedQuizCount, 1);
  assert.equal(gradebook.body.modules[0].quizzes[1].percentage, null);

  await submitAnswers(second.quizId, second.questions, 1);
  gradebook = await api("/gradebook", { as: "student" });
  const module = gradebook.body.modules[0];
  assert.equal(module.quizCount, 2);
  assert.equal(module.grade, 33.33);
  assert.equal(module.quizCount, 2, "draft quizzes do not affect the module grade");
  assert.deepEqual(
    module.quizzes.map((quiz) => quiz.percentage),
    [20, 100],
  );
  assert.equal("email" in module, false);

  // Each quiz is taken once: a second attempt is refused and the grade stays.
  const retake = await api(`/quizzes/${first.quizId}/attempts`, {
    as: "student",
    method: "POST",
    body: {
      answers: first.questions.map((question) => ({
        questionId: question.id,
        choiceId: question.choices.find((choice) => choice.isCorrect).id,
      })),
    },
  });
  assert.equal(retake.status, 409);
  gradebook = await api("/gradebook", { as: "student" });
  assert.equal(gradebook.body.modules[0].grade, 33.33);
  assert.equal(gradebook.body.modules[0].quizzes[0].attemptCount, 1);

  const teacherGradebook = await api("/gradebook", { as: "teacher" });
  assert.equal(teacherGradebook.status, 200);
  assert.equal(teacherGradebook.body.modules.length, 1);
  assert.equal(teacherGradebook.body.modules[0].quizzes.length, 2);
  assert.equal(teacherGradebook.body.modules[0].students.length, 1);
  assert.equal(teacherGradebook.body.modules[0].students[0].grade, 33.33);
  assert.equal(
    teacherGradebook.body.modules[0].students[0].email,
    context.emails.student,
  );

  assert.deepEqual((await api("/gradebook", { as: "otherTeacher" })).body.modules, []);
  assert.deepEqual((await api("/gradebook", { as: "outsider" })).body.modules, []);
  // Admins see every module's gradebook, for the Progress screen.
  const adminGradebook = await api("/gradebook", { as: "admin" });
  assert.equal(adminGradebook.status, 200);
  const adminModule = adminGradebook.body.modules.find(
    (module) => module.moduleId === context.moduleId,
  );
  assert.equal(adminModule.students[0].grade, 33.33);
});
