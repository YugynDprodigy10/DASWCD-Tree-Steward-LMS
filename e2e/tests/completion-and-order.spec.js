// Instructors reorder a module's content; students mark items complete, find
// them under Completed, and put them back.
import { test, expect, signIn, signOut, openModule, openPage, expectAccessible } from "../support/fixtures.js";

const titlesOn = (page) => page.locator(".content-stack .content-card h2");

test("instructors reorder content; students complete it and can undo", async ({ page, api, freshModule }, testInfo) => {
  const module = await freshModule("Completion");
  const instructor = await api.as("instructor");
  const announce = (title) => instructor.call("POST", `/modules/${module.id}/announcements`, { title, description: `${title}.`, published: true });
  await announce("Field walk on Saturday");
  await announce("Bring water and a hat");
  await instructor.call("POST", `/modules/${module.id}/lessons`, {
    title: "Reading bark and leaves",
    published: true,
    content: [{ type: "text", html: "<p>Start with the leaf shape.</p>" }],
  });

  // the instructor moves the lesson up one place; the new order is saved
  await signIn(page, "instructor");
  await openModule(page, module.title);
  await expect(titlesOn(page)).toHaveText(["Field walk on Saturday", "Bring water and a hat", "Reading bark and leaves"]);
  await expect(page.getByRole("button", { name: "Move up: Field walk on Saturday" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Move down: Reading bark and leaves" })).toBeDisabled();
  await page.getByRole("button", { name: "Move up: Reading bark and leaves" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Moved “Reading bark and leaves” up." })).toBeVisible();
  await expect(titlesOn(page)).toHaveText(["Field walk on Saturday", "Reading bark and leaves", "Bring water and a hat"]);
  await expectAccessible(page, testInfo, "instructor module with move buttons");
  await signOut(page);

  // the student sees the same order and works through it
  await signIn(page, "student");
  await openModule(page, module.title);
  await expect(titlesOn(page)).toHaveText(["Field walk on Saturday", "Reading bark and leaves", "Bring water and a hat"]);
  await expect(page.getByRole("button", { name: /^Move/ })).toHaveCount(0);
  await expectAccessible(page, testInfo, "student module with mark-complete buttons");

  await page.getByRole("button", { name: "Mark complete: Field walk on Saturday" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Marked “Field walk on Saturday” as complete." })).toBeVisible();
  await expect(titlesOn(page)).toHaveText(["Reading bark and leaves", "Bring water and a hat"]);

  // from the lesson's details window
  await page.locator(".content-card", { hasText: "Reading bark and leaves" }).locator(".card-title").click();
  await page.getByRole("dialog").getByRole("button", { name: "✓ Mark complete" }).click();
  await expect(titlesOn(page)).toHaveText(["Bring water and a hat"]);

  await page.getByRole("button", { name: "Mark complete: Bring water and a hat" }).click();
  await expect(page.getByRole("heading", { name: "You've completed everything in this module." })).toBeVisible();
  await expectAccessible(page, testInfo, "module with everything complete");

  await page.getByRole("button", { name: "View completed items" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Completed");
  await expect(titlesOn(page)).toHaveText(["Field walk on Saturday", "Reading bark and leaves", "Bring water and a hat"]);
  await expectAccessible(page, testInfo, "completed page");

  await page.getByRole("button", { name: "Mark as not complete: Field walk on Saturday" }).click();
  await expect(titlesOn(page)).toHaveText(["Reading bark and leaves", "Bring water and a hat"]);
  await signOut(page);

  // completion is saved on the server, so it is still there after signing in again
  await signIn(page, "student");
  await openModule(page, module.title);
  await expect(titlesOn(page)).toHaveText(["Field walk on Saturday"]);
  await openPage(page, "Completed");
  await expect(titlesOn(page)).toHaveText(["Reading bark and leaves", "Bring water and a hat"]);
});
