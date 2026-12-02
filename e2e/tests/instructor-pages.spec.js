// The instructor's Students roster and Analytics pages show real data, and an
// expired session sends people back to sign in with a clear message.
import { test, expect, signIn, signOut, openModule, openPage, expectAccessible } from "../support/fixtures.js";

test("the roster and analytics show a student's quiz and time on a lesson", async ({ page, api, freshModule }, testInfo) => {
  const module = await freshModule("Roster");
  const instructor = await api.as("instructor");
  await instructor.call("POST", `/modules/${module.id}/lessons`, {
    title: "Reading bark and leaves", published: true, content: [{ type: "text", html: "<p>Start with the leaf shape.</p>" }],
  });
  const { quiz } = await instructor.call("POST", `/modules/${module.id}/quizzes`, { title: "Bark check" });
  await instructor.call("POST", `/quizzes/${quiz.id}/questions`, {
    text: "Which bark is shaggy?", points: 1,
    choices: [{ text: "Juniper", isCorrect: true }, { text: "Sycamore", isCorrect: false }],
  });
  await instructor.call("POST", `/quizzes/${quiz.id}/publish`);
  const [question] = (await instructor.call("GET", `/quizzes/${quiz.id}`)).quiz.questions;
  const student = await api.as("student");
  await student.call("POST", `/quizzes/${quiz.id}/attempts`, {
    answers: [{ questionId: question.id, choiceId: question.choices.find((choice) => choice.isCorrect).id }],
  });

  // the student spends a few seconds reading the lesson; time is saved when they close it
  await signIn(page, "student");
  await openModule(page, module.title);
  await page.locator(".content-card", { hasText: "Reading bark and leaves" }).locator(".card-title").click();
  await page.waitForTimeout(3_000);
  await page.keyboard.press("Escape");
  await signOut(page);

  await signIn(page, "instructor");
  await openModule(page, module.title);
  await openPage(page, "Students");
  const roster = page.locator("section, article").filter({ has: page.getByRole("heading", { name: module.title }) }).last();
  const row = roster.getByRole("row").filter({ has: page.getByRole("rowheader") }).first();
  await expect(row).toContainText("1");        // quizzes taken
  await expect(row).toContainText("100");      // module grade
  await expectAccessible(page, testInfo, "students roster");

  await openPage(page, "Analytics");
  await expect(page.getByRole("heading", { name: "Most-viewed module pages" })).toBeVisible();
  await expect(page.getByText("Reading bark and leaves")).toBeVisible();
  await expectAccessible(page, testInfo, "student analytics");
});

test("an expired session returns to sign-in with a clear message", async ({ page }) => {
  await signIn(page, "student");
  await page.route("**/api/**", (route) =>
    route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "Sign in to continue." }) }));
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "My progress" }).click();
  await expect(page.getByText("Your session ended. Sign in again to continue where you left off.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Test student" })).toBeVisible();
});
