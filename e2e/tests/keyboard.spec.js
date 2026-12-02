// A student uses the course with only the keyboard: Tab to move, Enter to
// press, Escape to close. Checks that every step is reachable and that focus
// lands somewhere sensible, so keyboard and screen reader users don't get lost.
import { test, expect, openModule } from "../support/fixtures.js";

// presses Tab until the focused element has this accessible name (or fails)
async function tabTo(page, name, { max = 60 } = {}) {
  for (let presses = 0; presses < max; presses++) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => {
      const element = document.activeElement;
      return element ? (element.getAttribute("aria-label") || element.innerText || element.value || "").trim() : "";
    });
    if (typeof name === "string" ? focused === name : name.test(focused)) return;
  }
  throw new Error(`Couldn't reach “${name}” with the Tab key`);
}
const focusedName = (page) => page.evaluate(() => (document.activeElement?.getAttribute("aria-label") || document.activeElement?.innerText || "").trim());

test.skip(({ isMobile }) => isMobile, "phones have no keyboard");
// Safari only moves Tab between buttons when "Press Tab to highlight each item" is
// turned on in its settings, so the keyboard journey runs in Chromium.
test.skip(({ browserName }) => browserName === "webkit", "Safari's Tab key skips buttons by default");

test("a student signs in, reads a lesson and completes it with only the keyboard", async ({ page, api, freshModule }) => {
  const module = await freshModule("Keyboard");
  await (await api.as("instructor")).call("POST", `/modules/${module.id}/lessons`, {
    title: "Reading bark and leaves", published: true, content: [{ type: "text", html: "<p>Start with the leaf shape.</p>" }],
  });

  await page.goto("/");
  await tabTo(page, "Test student");
  await page.keyboard.press("Enter");
  await expect(page.locator("#module-select")).toBeVisible();

  // choose the module from the list with the keyboard
  await page.locator("#module-select").focus();
  const options = await page.locator("#module-select option").allInnerTexts();
  const target = options.findIndex((text) => text.includes(module.title));
  const current = await page.locator("#module-select").evaluate((select) => select.selectedIndex);
  for (let step = current; step < target; step++) await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(module.title);

  // open the lesson, then close it with Escape: focus goes into the window and back to the card
  await tabTo(page, "Reading bark and leaves");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((element) => element.contains(document.activeElement)), "focus moves into the lesson window").toBe(true);
  // Tab stays inside the open window
  for (let presses = 0; presses < 6; presses++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((element) => element.contains(document.activeElement)), "focus stays in the lesson window").toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(await focusedName(page), "focus returns to the lesson card").toBe("Reading bark and leaves");

  // mark it complete; the card leaves Home, and focus isn't dropped
  await tabTo(page, "Mark complete: Reading bark and leaves");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "You've completed everything in this module." })).toBeVisible();
  // focus moves to the confirmation, so screen readers announce it and Tab carries on from there
  expect(await focusedName(page), "focus moves to the confirmation").toMatch(/^Marked “Reading bark and leaves” as complete\./);

  // and reach the Completed page from the menu
  await tabTo(page, /^✓\s*Completed$|^Completed$/);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Completed");
  await expect(page.locator(".content-stack .content-card h2")).toHaveText(["Reading bark and leaves"]);
});
