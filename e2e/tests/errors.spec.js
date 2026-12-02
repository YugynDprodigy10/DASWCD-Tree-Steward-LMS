// What people see when something isn't available: a course with nothing
// released yet, a course that fails to load, and uploads with no file storage.
import { test, expect, signIn, openModule, openPage, expectAccessible } from "../support/fixtures.js";

test("a student with no released modules sees that the course hasn't opened", async ({ page, api }, testInfo) => {
  const admin = await api.as("admin");
  const { modules } = await admin.call("GET", "/admin/modules");
  const open = modules.filter((module) => module.studentsVisible && !module.archived);
  const setVisible = (studentsVisible) => Promise.all(open.map((module) =>
    admin.call("PATCH", `/admin/modules/${module.id}/visibility`, { studentsVisible })));
  await setVisible(false);
  try {
    await signIn(page, "student");
    await expect(page.getByRole("heading", { name: "Your course hasn’t opened yet" })).toBeVisible();
    await expect(page.locator("#module-select")).toHaveCount(0);
    await expectAccessible(page, testInfo, "course not open");
    await openPage(page, "My progress");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your learning progress");
  } finally {
    await setVisible(true);
  }
});

test("when the course can't load, students see an error and can try again", async ({ page }, testInfo) => {
  await page.route("**/api/modules", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Service unavailable. Please try again." }) }));
  await signIn(page, "student");
  await expect(page.getByRole("heading", { name: "We couldn’t load your course" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Service unavailable. Please try again." })).toBeVisible();
  await expect(page.locator("#module-select")).toHaveCount(0); // no sample modules instead
  await expectAccessible(page, testInfo, "course failed to load");

  await page.unroute("**/api/modules");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("#module-select")).toBeVisible();
});

test("uploads explain when file storage isn't set up", async ({ page, freshModule }) => {
  const module = await freshModule("Uploads");
  await page.route("**/api/modules/*/files/upload", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "File uploads aren't set up on this server yet. Ask an administrator to connect file storage." }) }));
  await signIn(page, "instructor");
  await openModule(page, module.title);
  await openPage(page, "Create");
  await page.locator(".create-card", { hasText: "Learning material" }).click();
  await page.getByLabel("Lesson title").fill("Lesson with a PDF");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "+ Add PDF" }).last().click();
  await (await chooser).setFiles(new URL("../fixtures/guide.pdf", import.meta.url).pathname);
  await page.getByRole("button", { name: "Publish to students" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "File uploads aren't set up on this server yet." })).toBeVisible();
  await expect(page.getByLabel("Lesson title")).toHaveValue("Lesson with a PDF"); // nothing is lost
});
