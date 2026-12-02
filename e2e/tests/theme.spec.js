// Dark mode follows the device until someone chooses, and the choice sticks.
import { test, expect, signIn, openPage, expectAccessible } from "../support/fixtures.js";

test.use({ colorScheme: "dark" });

test("the theme follows the device, can be switched, and is remembered", async ({ page }, testInfo) => {
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "dark");
  const toggle = page.getByRole("button", { name: /Dark mode/ });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expectAccessible(page, testInfo, "sign-in page, dark");

  await toggle.click();
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "light"); // remembered over the device setting

  await page.getByRole("button", { name: /Dark mode/ }).click();
  await signIn(page, "student");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expectAccessible(page, testInfo, "student home, dark");
  await openPage(page, "My progress");
  await expectAccessible(page, testInfo, "my progress, dark");
});
