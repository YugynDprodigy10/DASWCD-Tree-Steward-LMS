// Starts the real API for the k6 load test and sets up the scenario from the
// test plan: 40 students enrolled in one module with a published 10-question
// quiz. It writes their sign-in tokens to loadtest/.scenario.json for k6, then
// keeps the API running until it is stopped.
//
// Uses a throwaway database: POSTGRES_DB must contain "loadtest", and the
// database is emptied first. Test sign-in is turned on only inside this process.
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const STUDENTS = Number(process.env.LOADTEST_STUDENTS || 40);
const QUESTIONS = 10;
const PORT = Number(process.env.LOADTEST_PORT || 3200);
const backend = fileURLToPath(new URL("../backend/", import.meta.url));

if (!(process.env.POSTGRES_DB || "").includes("loadtest")) {
  console.error('Set POSTGRES_DB to a throwaway database whose name contains "loadtest". It is emptied first.');
  process.exit(1);
}
process.env.NODE_ENV = "development";
process.env.ENABLE_TEST_LOGIN = "true";

const { default: pool } = await import("../backend/src/db/pool.js");
await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
execFileSync("npm", ["run", "--silent", "migrate"], { cwd: backend, stdio: ["ignore", "ignore", "inherit"] });

const { default: app } = await import("../backend/src/app.js");
const { createLocalTestToken } = await import("../backend/src/auth/localTestAuth.js");
await new Promise((resolve) => app.listen(PORT, resolve));
const base = `http://localhost:${PORT}/api`;

async function call(token, method, path, body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(`${method} ${path}: ${JSON.stringify(result)}`);
  return result;
}

const user = async (name, role) => (await pool.query(
  `INSERT INTO users (username, email, student, teacher, administrator)
   VALUES ($1, $2, $3, $4, $5) RETURNING userID`,
  [name, `${name}@example.com`, role === "student", role === "teacher", role === "admin"],
)).rows[0].userid;

// an admin creates the module (which enrolls every student) and assigns a teacher
const admin = await createLocalTestToken(await user("loadtest-admin", "admin"));
const teacherId = await user("loadtest-teacher", "teacher");
const teacher = await createLocalTestToken(teacherId);
const students = [];
for (let index = 1; index <= STUDENTS; index++) students.push(await user(`loadtest-student-${index}`, "student"));

const { module } = await call(admin, "POST", "/admin/modules", { title: "Load test module", description: "k6 scenario" });
await call(admin, "PATCH", `/admin/modules/${module.id}/teachers`, { teacherIds: [teacherId] });
await call(admin, "PATCH", `/admin/modules/${module.id}/visibility`, { studentsVisible: true, instructorsVisible: true });

// the teacher builds and publishes a 10-question quiz
const { quiz } = await call(teacher, "POST", `/modules/${module.id}/quizzes`, { title: "Load test quiz" });
for (let index = 1; index <= QUESTIONS; index++) {
  await call(teacher, "POST", `/quizzes/${quiz.id}/questions`, {
    text: `Question ${index}`,
    points: 1,
    choices: [
      { text: "Right answer", isCorrect: true },
      { text: "Wrong answer", isCorrect: false },
      { text: "Also wrong", isCorrect: false },
    ],
  });
}
await call(teacher, "POST", `/quizzes/${quiz.id}/publish`);

writeFileSync(new URL(".scenario.json", import.meta.url), JSON.stringify({
  baseUrl: base,
  quizId: quiz.id,
  tokens: await Promise.all(students.map((id) => createLocalTestToken(id))),
}));
console.log(`Load test ready: ${STUDENTS} students, quiz ${quiz.id} with ${QUESTIONS} questions, API on ${base}`);

// lets the runner check afterwards that every student has exactly one attempt
app.get("/loadtest/attempts", async (req, res) => {
  const result = await pool.query(
    `SELECT COUNT(*)::int AS attempts, COUNT(DISTINCT userID)::int AS students
     FROM quizAttempts WHERE modulePageID = $1 AND submittedAt IS NOT NULL`,
    [quiz.id],
  );
  res.json(result.rows[0]);
});
