import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createAuthTestContext } from "../test-support/authTestContext.js";

const context = createAuthTestContext("oneattempt");
const { api } = context;

before(() => context.setup());
after(() => context.cleanup());

async function publishedQuiz(title) {
  const created = await api(`/modules/${context.moduleId}/quizzes`, {
    as: "teacher",
    method: "POST",
    body: { title },
  });
  assert.equal(created.status, 201);
  const quizId = created.body.quiz.id;
  const added = await api(`/quizzes/${quizId}/questions`, {
    as: "teacher",
    method: "POST",
    body: {
      text: "Which tree is native to the Chihuahuan Desert?",
      points: 1,
      choices: [
        { text: "Desert willow", isCorrect: true },
        { text: "Tree of heaven", isCorrect: false },
      ],
    },
  });
  assert.equal(added.status, 201);
  assert.equal(
    (await api(`/quizzes/${quizId}/publish`, { as: "teacher", method: "POST" })).status,
    200,
  );
  return { quizId, question: added.body.quiz.questions[0] };
}

function submit({ quizId, question }, as = "student") {
  return api(`/quizzes/${quizId}/attempts`, {
    as,
    method: "POST",
    body: { answers: [{ questionId: question.id, choiceId: question.choices[0].id }] },
  });
}

test("each quiz can be taken once, and the score is kept", async () => {
  const quiz = await publishedQuiz("One try");
  assert.equal((await submit(quiz)).status, 201);
  const second = await submit(quiz);
  assert.equal(second.status, 409);
  assert.match(second.body.error, /already taken/);

  const mine = await api(`/quizzes/${quiz.quizId}/attempts/me`, { as: "student" });
  assert.equal(mine.body.attempts.length, 1);
});

test("simultaneous submissions count as one attempt", async () => {
  const quiz = await publishedQuiz("Double click");
  const results = await Promise.all([submit(quiz), submit(quiz), submit(quiz)]);
  const statuses = results.map((result) => result.status).sort();
  assert.deepEqual(statuses, [201, 409, 409]);
});

test("quizzes no longer offer retake settings", async () => {
  const quiz = await publishedQuiz("No retakes");
  const view = await api(`/quizzes/${quiz.quizId}`, { as: "teacher" });
  assert.equal("maxAttempts" in view.body.quiz, false);
  assert.equal("capabilities" in view.body.quiz, false);

  // Renaming still works; a retake limit sent along is ignored.
  const renamed = await api(`/quizzes/${quiz.quizId}`, {
    as: "teacher",
    method: "PATCH",
    body: { title: "Renamed", maxAttempts: 5 },
  });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.quiz.title, "Renamed");
  assert.equal((await submit(quiz)).status, 201);
  assert.equal((await submit(quiz)).status, 409);
});
