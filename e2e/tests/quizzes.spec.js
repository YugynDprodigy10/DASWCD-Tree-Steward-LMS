// An instructor builds and publishes a quiz in the builder; a student takes it
// once; the instructor adjusts the student's module grade and the student sees it.
import { test, expect, signIn, signOut, openModule, openPage, expectAccessible } from "../support/fixtures.js";


test("a quiz is built, taken once, graded, and the grade adjusted", async ({ page, freshModule }, testInfo) => {
  const module = await freshModule("Quizzes");
  const quizTitle = `Tree ID check ${testInfo.project.name}`;

  // the instructor builds the quiz
  await signIn(page, "instructor");
  await openModule(page, module.title);
  await openPage(page, "Create");
  await page.locator(".create-card").filter({ has: page.getByRole("heading", { name: "Quiz", exact: true }) }).click();
  await page.getByLabel("New quiz title").fill(quizTitle);
  await page.getByRole("button", { name: "Create draft quiz" }).click();
  await page.getByRole("button", { name: "Add question" }).click();
  await page.getByLabel("Question", { exact: true }).fill("Which tree is native to the Chihuahuan Desert?");
  await page.getByLabel("Choice 1 text").fill("Honey mesquite");
  await page.getByLabel("Choice 2 text").fill("Norway maple");
  await page.getByLabel("Choice 1 is correct").check();
  await expectAccessible(page, testInfo, "question editor");
  await page.getByRole("button", { name: "Save question" }).click();
  await page.getByRole("button", { name: "Publish quiz" }).click();
  await expect(page.getByText("Quiz published.")).toBeVisible();
  await expectAccessible(page, testInfo, "quiz builder");
  await page.getByRole("button", { name: "← Back to module" }).click();
  await expect(page.locator(".content-card", { hasText: quizTitle })).toContainText("Published");
  await signOut(page);

  // the student takes it, choosing the wrong answer
  await signIn(page, "student");
  await openModule(page, module.title);
  await page.locator(".content-card", { hasText: quizTitle }).getByRole("button", { name: /Take quiz/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "You can take this quiz once." })).toBeVisible();
  await expectAccessible(page, testInfo, "quiz for a student");
  await page.getByLabel("Norway maple").check();
  await page.getByRole("button", { name: "Submit quiz" }).click();
  await expect(page.getByRole("heading", { name: "Quiz submitted" })).toBeVisible();
  await expect(page.locator(".quiz-score")).toHaveText("0 / 1 points (0%)");

  // a taken quiz leaves Home, shows under Completed, and can't be taken again
  await page.getByRole("button", { name: "← Back to module" }).click();
  await expect(page.locator(".content-card", { hasText: quizTitle })).toHaveCount(0);
  await openPage(page, "Completed");
  const done = page.locator(".content-card", { hasText: quizTitle });
  await expect(done).toContainText("Completed by taking the quiz");
  await done.getByRole("button", { name: /View quiz and attempts/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "You've taken this quiz. Your score is below." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit quiz" })).toHaveCount(0);
  await page.getByRole("button", { name: "← Back to module" }).click();
  await signOut(page);

  // the instructor adjusts the module grade
  await signIn(page, "instructor");
  await openPage(page, "Gradebook");
  await page.getByRole("button", { name: `Adjust grade for test student 1 in ${module.title}` }).click();
  await page.getByLabel("Adjusted grade (%)").fill("85");
  await page.getByLabel("Note for the student (optional)").fill("Great field work");
  await expectAccessible(page, testInfo, "gradebook with grade adjuster");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: `Edit adjustment for test student 1 in ${module.title}` })).toBeVisible();
  await signOut(page);

  // the student sees the adjusted grade and the note
  await signIn(page, "student");
  await openPage(page, "My progress");
  const row = page.locator("tr, li, article, section").filter({ hasText: module.title }).last();
  await expect(row).toContainText("Module grade: 85.00%");
  await expect(row).toContainText("Adjusted by your instructor · calculated 0.00% · “Great field work”");
  await expectAccessible(page, testInfo, "my progress");
  await signOut(page);

  // the instructor deletes the taken quiz, after a warning about the student's score
  await signIn(page, "instructor");
  await openModule(page, module.title);
  await page.locator(".content-card", { hasText: quizTitle }).getByRole("button", { name: /Open quiz builder/ }).click();
  await page.getByRole("button", { name: "Delete quiz" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this quiz?" });
  await expect(dialog.getByRole("alert")).toContainText("Students have taken this quiz.");
  await expect(dialog.getByRole("alert")).toContainText("also deletes their answers and scores");
  await expectAccessible(page, testInfo, "delete taken quiz dialog");
  await dialog.getByRole("button", { name: "Delete quiz and scores" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Deleted the quiz “${quizTitle}”.` })).toBeVisible();
  await expect(page.locator(".content-card", { hasText: quizTitle })).toHaveCount(0);
});
