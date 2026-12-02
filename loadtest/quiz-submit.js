// k6 load test from the test plan: 40 students submit the same quiz at the
// same moment. Each student opens the quiz, then submits answers once.
// Passes when 95% of submissions answer in under 500 ms, none fail, and the
// server records exactly one attempt per student.
//
// Run loadtest/server.mjs first (see loadtest/README.md).
import http from "k6/http";
import { check } from "k6";
import exec from "k6/execution";

const scenario = JSON.parse(open("./.scenario.json"));
const STUDENTS = scenario.tokens.length;

export const options = {
  scenarios: {
    submit_at_once: {
      executor: "per-vu-iterations",
      vus: STUDENTS, // one virtual user per student, all starting together
      iterations: 1,
      maxDuration: "1m",
    },
  },
  thresholds: {
    "http_req_duration{step:submit}": ["p(95)<500"],
    "http_req_duration{step:open}": ["p(95)<500"],
    "http_req_failed": ["rate==0"],
    checks: ["rate==1"],
  },
};

export default function () {
  const token = scenario.tokens[exec.vu.idInTest - 1];
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };

  const opened = http.get(`${scenario.baseUrl}/quizzes/${scenario.quizId}`, { headers, tags: { step: "open" } });
  check(opened, { "student can open the quiz": (response) => response.status === 200 });
  const questions = opened.json("quiz.questions") || [];

  // answer the first choice of every question
  const answers = questions.map((question) => ({ questionId: question.id, choiceId: question.choices[0].id }));
  const submitted = http.post(
    `${scenario.baseUrl}/quizzes/${scenario.quizId}/attempts`,
    JSON.stringify({ answers }),
    { headers, tags: { step: "submit" } },
  );
  check(submitted, {
    "submission is accepted": (response) => response.status === 201,
    "the server scores all 10 questions": (response) => response.json("attempt.maxScore") === questions.length,
  });
}

// after the run: every student has exactly one attempt
export function teardown() {
  const totals = http.get(scenario.baseUrl.replace(/\/api$/, "/loadtest/attempts")).json();
  check(totals, {
    "one attempt per student": (result) => result.attempts === STUDENTS && result.students === STUDENTS,
  });
}
