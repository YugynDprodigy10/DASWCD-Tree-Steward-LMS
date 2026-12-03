// Instructors write, edit and delete announcements in the form, keep drafts
// hidden from students, check with Preview as student, and edit and delete a
// draft quiz in the builder.
import { test, expect, signIn, signOut, openModule, openPage, expectAccessible } from "../support/fixtures.js";

const cards = (page) => page.locator(".content-stack .content-card");

test("announcements are written, kept as drafts, published, edited and deleted", async ({ page, api, freshModule }, testInfo) => {
  const module = await freshModule("Editing");
  await (await api.as("instructor")).call("POST", `/modules/${module.id}/lessons`, {
    title: "Reading bark and leaves", published: true, content: [{ type: "text", html: "<p>Start with the leaf shape.</p>" }],
  });

  await signIn(page, "instructor");
  await openModule(page, module.title);

  // a draft announcement, written in the form; the Create page only offers what exists
  await openPage(page, "Create");
  await expect(page.locator(".create-card h2")).toHaveText(["Announcement", "Learning material", "Quiz"]);
  await page.locator(".create-card", { hasText: "Announcement" }).click();
  const dialog = page.getByRole("dialog", { name: "New announcement" });
  await dialog.getByLabel("Title").fill("Workday moved to Sunday");
  await dialog.getByLabel("Announcement").fill("Rain is forecast on Saturday.");
  await expect(dialog.getByLabel("Visible to students")).not.toBeChecked();
  await expectAccessible(page, testInfo, "announcement form");
  await dialog.getByRole("button", { name: "Save announcement" }).click();
  await expect(cards(page).filter({ hasText: "Workday moved to Sunday" })).toBeVisible();

  // Preview as student shows only published content
  await page.getByRole("button", { name: /Preview as student/ }).click();
  await expect(page.getByText("Only published content is shown.")).toBeVisible();
  await expect(cards(page).filter({ hasText: "Reading bark and leaves" })).toBeVisible();
  await expect(cards(page).filter({ hasText: "Workday moved to Sunday" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(0);
  await expectAccessible(page, testInfo, "student preview");
  await page.getByRole("button", { name: "Exit preview" }).click();
  await signOut(page);

  // students don't see the draft
  await signIn(page, "student");
  await openModule(page, module.title);
  await expect(cards(page).filter({ hasText: "Workday moved to Sunday" })).toHaveCount(0);
  await signOut(page);

  // publish it with corrected text
  await signIn(page, "instructor");
  await openModule(page, module.title);
  await page.getByRole("button", { name: "Edit Workday moved to Sunday" }).click();
  const edit = page.getByRole("dialog", { name: "Edit announcement" });
  await edit.getByLabel("Announcement").fill("Rain is forecast on Saturday. Meet at 9am Sunday instead.");
  await edit.getByLabel("Visible to students").check();
  await edit.getByRole("button", { name: "Save announcement" }).click();
  await expect(edit).toHaveCount(0);
  await signOut(page);

  await signIn(page, "student");
  await openModule(page, module.title);
  await expect(cards(page).filter({ hasText: "Workday moved to Sunday" })).toContainText("Meet at 9am Sunday instead.");
  await signOut(page);

  // delete it, after confirming
  await signIn(page, "instructor");
  await openModule(page, module.title);
  await page.getByRole("button", { name: "Edit Workday moved to Sunday" }).click();
  await edit.getByRole("button", { name: "Delete" }).click();
  await expect(edit.getByRole("alert")).toContainText("Students will no longer see it");
  await edit.getByRole("button", { name: "Delete announcement" }).click();
  await expect(cards(page).filter({ hasText: "Workday moved to Sunday" })).toHaveCount(0);
});

test("a draft quiz is hidden from students, edited, and deleted", async ({ page, api, freshModule }) => {
  const module = await freshModule("Quiz editing");
  const instructor = await api.as("instructor");
  const { quiz } = await instructor.call("POST", `/modules/${module.id}/quizzes`, { title: "Leaf shapes" });
  await instructor.call("POST", `/quizzes/${quiz.id}/questions`, {
    text: "Which leaf is compound?", points: 1,
    choices: [{ text: "Honey mesquite", isCorrect: true }, { text: "Desert willow", isCorrect: false }],
  });

  await signIn(page, "student");
  await openModule(page, module.title);
  await expect(cards(page).filter({ hasText: "Leaf shapes" })).toHaveCount(0);
  await signOut(page);

  await signIn(page, "instructor");
  await openModule(page, module.title);
  const card = cards(page).filter({ hasText: "Leaf shapes" });
  await expect(card).toContainText("Draft · Hidden from students");
  await card.getByRole("button", { name: /Open quiz builder/ }).click();

  await page.getByRole("button", { name: "Edit question 1" }).click();
  const editor = page.getByRole("dialog", { name: "Edit question" });
  await editor.getByLabel("Question", { exact: true }).fill("Which of these has compound leaves?");
  await editor.getByRole("button", { name: "Save question" }).click();
  await expect(page.getByText("Which of these has compound leaves?")).toBeVisible();

  await page.getByRole("button", { name: "Delete quiz" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete quiz" }).click();
  // deleting returns to the module
  await expect(page.getByRole("status").filter({ hasText: "Deleted the quiz “Leaf shapes”." })).toBeVisible();
  await expect(cards(page).filter({ hasText: "Leaf shapes" })).toHaveCount(0);
});

test("on a module they don't teach, instructors are told which modules they do teach", async ({ page }) => {
  await signIn(page, "instructor");
  await openModule(page, "Welcome to tree stewardship"); // Week 1, which the test instructor doesn't teach
  const note = page.locator(".notice").filter({ hasText: "This module is read-only." });
  await expect(note).toContainText("You teach Weeks 2,"); // Week 2, plus the modules other tests created
  await note.getByRole("button", { name: /^Open Week 2 →$|^Open my module →$/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Tree identification"); // Week 2
  await expect(page.locator(".notice").filter({ hasText: "This module is read-only." })).toHaveCount(0);
});

test("on a module they don't teach, nothing on the Create page can be started", async ({ page }) => {
  await signIn(page, "instructor");
  await openModule(page, "Welcome to tree stewardship"); // Week 1, not theirs
  await openPage(page, "Create");
  for (const card of await page.locator(".create-card").all()) await expect(card).toBeDisabled();
  await expect(page.locator(".create-card", { hasText: "Quiz" })).toBeDisabled();
});

test("signed-in instructors don't see the demo note in the lesson editor", async ({ page, freshModule }) => {
  const module = await freshModule("Lesson note");
  await signIn(page, "instructor");
  await openModule(page, module.title);
  await openPage(page, "Create");
  await page.locator(".create-card", { hasText: "Learning material" }).click();
  await expect(page.getByLabel("Lesson title")).toBeVisible();
  await expect(page.getByText("In this demo, lessons are saved in this browser only.")).toHaveCount(0);
});

test("students start in Week 1; instructors start in the first module they teach", async ({ page }) => {
  await signIn(page, "student");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Welcome to tree stewardship"); // Week 1
  await signOut(page);
  await signIn(page, "instructor");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Tree identification"); // Week 2, which they teach
  await expect(page.locator(".notice").filter({ hasText: "This module is read-only." })).toHaveCount(0);
  await expect(page.getByText("Rooted in community")).toHaveCount(0); // no footer slogan for signed-in users
});
