// Administrators invite people into chosen modules, change their access, and
// retire and restore students. Auth0 is answered by the test API's stand-in
// (support/api.mjs), so accounts are "created" and setup emails "sent" locally.
import { test, expect, signIn, signOut, expectAccessible, acceptInvitation } from "../support/fixtures.js";

const nav = (page) => page.getByRole("navigation", { name: "Administrator navigation" });
const card = (page, email) => page.locator(".people-grid article").filter({ hasText: email });

test("an admin invites people into chosen modules, edits access, and retires a student", async ({ page, api, freshModule }, testInfo) => {
  const first = await freshModule("People A");
  const second = await freshModule("People B");
  const tag = `${testInfo.project.name}-${Date.now().toString(36)}`;
  const studentEmail = `rosa.${tag}@example.com`;
  const instructorEmail = `ken.${tag}@example.com`;

  await signIn(page, "admin");
  await nav(page).getByRole("button", { name: "People" }).click();
  await expectAccessible(page, testInfo, "admin people");

  // invite a student into the first module only
  await page.getByRole("button", { name: "+ Invite person" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Full name").fill("Rosa Field");
  await dialog.getByLabel("Email address").fill(studentEmail);
  await dialog.getByLabel("Role").selectOption("Student");
  for (const box of await dialog.getByRole("checkbox").all()) await box.uncheck();
  await dialog.getByLabel(`Week ${first.id}: ${first.title}`).check();
  await expectAccessible(page, testInfo, "invite dialog");
  await dialog.getByRole("button", { name: "Send account setup email" }).click();
  await expect(page.getByText(`Account created and setup email sent to ${studentEmail}.`)).toBeVisible();
  expect((await api.auth0()).setupEmails).toContain(studentEmail);
  const pending = page.getByRole("region", { name: "Pending invitations" }).locator(".invite-row");
  await expect(pending.filter({ hasText: studentEmail })).toContainText("Student");
  await expect(card(page, studentEmail)).toHaveCount(0); // people join the list after first sign-in

  // invite an instructor for the second module
  await page.getByRole("button", { name: "+ Invite person" }).click();
  await dialog.getByLabel("Full name").fill("Ken Branch");
  await dialog.getByLabel("Email address").fill(instructorEmail);
  await dialog.getByLabel("Role").selectOption("Instructor");
  for (const box of await dialog.getByRole("checkbox").all()) await box.uncheck();
  await dialog.getByLabel(`Week ${second.id}: ${second.title}`).check();
  await dialog.getByRole("button", { name: "Send account setup email" }).click();
  await expect(page.getByText(`Account created and setup email sent to ${instructorEmail}.`)).toBeVisible();
  await expect(pending.filter({ hasText: instructorEmail })).toContainText("Instructor · 1 assigned modules");
  expect((await api.auth0()).users).toEqual(expect.arrayContaining([studentEmail, instructorEmail]));

  // the same email can't be invited twice
  await page.getByRole("button", { name: "+ Invite person" }).click();
  await dialog.getByLabel("Full name").fill("Rosa Again");
  await dialog.getByLabel("Email address").fill(studentEmail);
  await dialog.getByRole("button", { name: /Send account setup email|Creating/ }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  // both sign in for the first time and join the People list with the access they were given
  await acceptInvitation(studentEmail);
  await acceptInvitation(instructorEmail);
  await signOut(page); // the People list loads when the admin workspace opens
  await signIn(page, "admin");
  await nav(page).getByRole("button", { name: "People" }).click();
  await expect(card(page, studentEmail)).toContainText(`Assigned weeks: ${first.id}`);
  await expect(card(page, instructorEmail)).toContainText("Instructor");
  await expect(card(page, instructorEmail)).toContainText(`Assigned weeks: ${second.id}`);

  // add the second module to the student's enrollment
  await card(page, studentEmail).getByRole("button", { name: "Role & modules" }).click();
  await dialog.getByLabel(`Week ${second.id}: ${second.title}`).check();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Rosa Field's role and module access were updated.")).toBeVisible();
  await expect(card(page, studentEmail)).toContainText(`Assigned weeks: ${first.id}, ${second.id}`);

  // change the instructor's role to student
  await card(page, instructorEmail).getByRole("button", { name: "Role & modules" }).click();
  await dialog.getByLabel("Role").selectOption("Student");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Ken Branch's role and module access were updated.")).toBeVisible();
  await expect(card(page, instructorEmail).locator(".type-tag")).toHaveText("Student");

  // retire the student, then restore them; enrollment is kept
  await card(page, studentEmail).getByRole("button", { name: "Retire student" }).click();
  await expect(dialog.getByRole("heading", { name: "Retire this student?" })).toBeVisible();
  await dialog.getByRole("button", { name: "Retire student" }).click();
  await expect(card(page, studentEmail)).toContainText("Retired");
  await card(page, studentEmail).getByRole("button", { name: "Restore student" }).click();
  await dialog.getByRole("button", { name: "Restore student" }).click();
  await expect(card(page, studentEmail)).not.toContainText("Retired");
  await expect(card(page, studentEmail)).toContainText(`Assigned weeks: ${first.id}, ${second.id}`);
});

test("an admin creates, renames, archives and restores a module", async ({ page }, testInfo) => {
  const title = `Riparian trees ${testInfo.project.name}-${Date.now().toString(36)}`;
  const moduleCard = (name) => page.locator("article.admin-panel").filter({ has: page.getByRole("heading", { name, exact: true }) });
  await signIn(page, "admin");
  await nav(page).getByRole("button", { name: "Modules" }).click();

  await page.getByRole("button", { name: "+ Add module" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Module title").fill(title);
  await dialog.getByLabel("Description").fill("Cottonwoods and willows along the Rio Grande.");
  await dialog.getByRole("button", { name: "Add module" }).click();
  await expect(moduleCard(title)).toContainText("Cottonwoods and willows along the Rio Grande.");
  // new modules start hidden from everyone
  await expect(page.getByLabel(`Visible to students: ${title}`)).not.toBeChecked();

  await moduleCard(title).getByRole("button", { name: "Edit module" }).click();
  await dialog.getByLabel("Module title").fill(`${title} (renamed)`);
  await dialog.getByRole("button", { name: "Save module" }).click();
  const renamed = moduleCard(`${title} (renamed)`);
  await expect(renamed).toBeVisible();

  await renamed.getByRole("button", { name: "Archive module" }).click();
  await expect(dialog.getByRole("heading", { name: "Archive this module?" })).toBeVisible();
  await dialog.getByRole("button", { name: "Archive module" }).click();
  await expect(renamed.locator(".eyebrow")).toContainText("ARCHIVED");
  await renamed.getByRole("button", { name: "Restore module" }).click();
  await expect(renamed.locator(".eyebrow")).not.toContainText("ARCHIVED");
  await signOut(page);

  // it's still hidden from students until an admin releases it
  await signIn(page, "student");
  await expect(page.locator("#module-select option", { hasText: title })).toHaveCount(0);
});
