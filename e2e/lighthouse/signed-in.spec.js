// Lighthouse audits of signed-in screens. Each test signs in, opens a screen,
// and runs Lighthouse in snapshot mode on the page as it is (a normal audit
// reloads the page, which would sign the test account out). Accessibility,
// best practices and SEO must each score at least 90.
//
// Performance can't be measured this way; the sign-in page's load performance
// is audited by Lighthouse CI in the frontend job (frontend/lighthouserc.json).
import { chromium } from "@playwright/test";
import puppeteer from "puppeteer-core";
import { snapshot } from "lighthouse";
import { test, expect, signIn, openModule, openPage } from "../support/fixtures.js";

const MIN_SCORE = 0.9;
const PORT = 9333;
let browser;
let context;

test.beforeAll(async () => {
  browser = await chromium.launch({ args: [`--remote-debugging-port=${PORT}`] });
});
test.afterAll(async () => {
  await browser?.close();
});
test.beforeEach(async ({ baseURL }) => {
  context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
});
test.afterEach(async () => {
  await context?.close();
});

// runs Lighthouse on the page as it is now and checks every category's score
async function audit(page, testInfo, screen) {
  const remote = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null });
  try {
    const url = page.url();
    const pages = await remote.pages();
    const target = pages.find((candidate) => candidate.url() === url);
    expect(target, `Lighthouse found the page for ${screen}`).toBeTruthy();
    const result = await snapshot(target, {
      config: { extends: "lighthouse:default", settings: { onlyCategories: ["accessibility", "best-practices", "seo"] } },
    });
    const { lhr, report } = result;
    await testInfo.attach(`lighthouse-${screen}.html`, { body: await result.generateReport?.() ?? report, contentType: "text/html" });
    const scores = Object.fromEntries(Object.values(lhr.categories).map((category) => [category.title, Math.round(category.score * 100)]));
    const failing = Object.values(lhr.categories)
      .filter((category) => category.score < MIN_SCORE)
      .map((category) => `${category.title} ${Math.round(category.score * 100)}: ${Object.values(lhr.audits)
        .filter((item) => category.auditRefs.some((ref) => ref.id === item.id && ref.weight > 0) && item.score !== null && item.score < 1)
        .map((item) => item.id).join(", ")}`);
    console.log(`Lighthouse ${screen}:`, JSON.stringify(scores));
    expect(failing, `Lighthouse scores below ${MIN_SCORE * 100} on ${screen}`).toEqual([]);
  } finally {
    await remote.disconnect();
  }
}

test("student screens", async ({ api, freshModule }, testInfo) => {
  const module = await freshModule("Lighthouse");
  const instructor = await api.as("instructor");
  await instructor.call("POST", `/modules/${module.id}/announcements`, { title: "Field walk on Saturday", description: "Meet at the gate.", published: true });
  await instructor.call("POST", `/modules/${module.id}/lessons`, { title: "Reading bark and leaves", published: true, content: [{ type: "text", html: "<p>Start with the leaf shape.</p>" }] });

  const page = await context.newPage();
  await signIn(page, "student");
  await openModule(page, module.title);
  await audit(page, testInfo, "student module home");
  await page.locator(".content-card", { hasText: "Reading bark and leaves" }).locator(".card-title").click();
  await audit(page, testInfo, "student lesson");
  await page.keyboard.press("Escape");
  await openPage(page, "Completed");
  await audit(page, testInfo, "student completed");
  await openPage(page, "My progress");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your learning progress");
  await audit(page, testInfo, "student my progress");
});

test("instructor screens", async ({ freshModule }, testInfo) => {
  const module = await freshModule("Lighthouse instructor");
  const page = await context.newPage();
  await signIn(page, "instructor");
  await openModule(page, module.title);
  await audit(page, testInfo, "instructor module home");
  await openPage(page, "Create");
  await page.locator(".create-card", { hasText: "Learning material" }).click();
  await audit(page, testInfo, "lesson editor");
  await page.getByRole("button", { name: /Back without saving/ }).click();
  await openPage(page, "Gradebook");
  await audit(page, testInfo, "gradebook");
});

test("admin screens", async ({}, testInfo) => {
  const page = await context.newPage();
  await signIn(page, "admin");
  await expect(page.getByRole("heading", { name: "Class overview" })).toBeVisible();
  await audit(page, testInfo, "admin overview");
  await page.getByRole("navigation", { name: "Administrator navigation" }).getByRole("button", { name: "Modules" }).click();
  await audit(page, testInfo, "admin modules");
});
