// Administrators control which modules students see, and can open the course
// with instructor tools and come back.
import { test, expect, signIn, signOut, openModule, expectAccessible } from "../support/fixtures.js";

test("an admin hides a module from students and opens the course as an instructor", async ({ page, api, freshModule }, testInfo) => {
  const module = await freshModule("Admin");
  await (await api.as("instructor")).call("POST", `/modules/${module.id}/announcements`, {
    title: "Welcome to the module", description: "Read this first.", published: true,
  });

  await signIn(page, "admin");
  await expect(page.getByRole("heading", { name: "Class overview" })).toBeVisible();
  await expectAccessible(page, testInfo, "admin overview");

  // hide the module from students
  const adminNav = page.getByRole("navigation", { name: "Administrator navigation" });
  await adminNav.getByRole("button", { name: "Modules" }).click();
  const visible = page.getByLabel(`Visible to students: ${module.title}`);
  await expect(visible).toBeChecked();
  await expectAccessible(page, testInfo, "admin modules");
  await visible.click(); // the switch flips once the server has saved it
  await expect(visible).not.toBeChecked();

  // open the course with instructor tools, then go back
  await page.getByRole("button", { name: "Open course as instructor" }).filter({ visible: true }).first().click();
  // the "Admin · instructor view" badge is hidden on phones like the other header
  // badges, so check for it on the page and for the way back on every screen size
  await expect(page.getByText("Admin · instructor view")).toBeAttached();
  await expect(page.getByRole("button", { name: /Back to admin/ }).filter({ visible: true }).first()).toBeVisible();
  await openModule(page, module.title);
  await expect(page.getByRole("button", { name: "Edit Welcome to the module" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Move up: Welcome to the module" })).toBeVisible();
  await page.getByRole("button", { name: /Back to admin/ }).filter({ visible: true }).first().click();
  await expect(page.getByRole("heading", { name: "Class overview" })).toBeVisible();
  await signOut(page);

  // the student no longer has the hidden module
  await signIn(page, "student");
  await expect(page.locator("#module-select option", { hasText: module.title })).toHaveCount(0);
});
