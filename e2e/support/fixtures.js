// Shared helpers for the journeys: signing in with the local test accounts,
// setting up data through the API, and accessibility checks.
import { test as base, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createRequire } from "node:module";

// the backend's Postgres client, for the few steps a browser can't do (see acceptInvitation)
const pg = createRequire(new URL("../../backend/package.json", import.meta.url))("pg");

const API = `http://localhost:${process.env.E2E_API_PORT || "3100"}/api`;
const ACCOUNT = { student: "Test student", instructor: "Test instructor", admin: "Test administrator" };
const LOGIN = { student: "student", instructor: "instructor", admin: "administrator" };

export const test = base.extend({
  // makes titles unique per run and per screen size, since journeys share a database
  unique: async ({}, use, testInfo) => {
    const tag = `${testInfo.project.name}-${Date.now().toString(36)}`;
    await use((title) => `${title} (${tag})`);
  },

  // calls the API as one of the test accounts, to set up data a journey needs
  api: async ({ playwright }, use) => {
    const contexts = [];
    const as = async (role) => {
      const request = await playwright.request.newContext();
      contexts.push(request);
      const login = await request.post(`${API}/auth/test-login`, { data: { account: LOGIN[role] } });
      expect(login.ok(), "test sign-in").toBeTruthy();
      const { accessToken, user } = await login.json();
      const call = async (method, path, data) => {
        const response = await request.fetch(`${API}${path}`, {
          method,
          data,
          headers: { authorization: `Bearer ${accessToken}` },
        });
        const body = response.status() === 204 ? {} : await response.json();
        expect(response.ok(), `${method} ${path}: ${JSON.stringify(body)}`).toBeTruthy();
        return body;
      };
      return { user, call };
    };
    // files in the fake S3 bucket for one module (keys look like materials/<moduleId>/<uuid>)
    const bucket = async (moduleId) => {
      const { keys } = await (await fetch(`http://localhost:${process.env.E2E_API_PORT || "3100"}/e2e/bucket`)).json();
      return keys.filter((key) => key.startsWith(`materials/${moduleId}/`));
    };
    // accounts created in the Auth0 stand-in, and who was sent a setup email
    const auth0 = async () => (await fetch(`http://localhost:${process.env.E2E_API_PORT || "3100"}/e2e/auth0`)).json();
    await use({ as, bucket, auth0 });
    await Promise.all(contexts.map((request) => request.dispose()));
  },

  // a fresh module for one journey, open to students and taught by the test instructor
  freshModule: async ({ api, unique }, use) => {
    const admin = await api.as("admin");
    const instructor = await api.as("instructor");
    const make = async (title) => {
      const { module } = await admin.call("POST", "/admin/modules", { title: unique(title), description: "Created by the browser tests." });
      await admin.call("PATCH", `/admin/modules/${module.id}/teachers`, { teacherIds: [instructor.user.id] });
      await admin.call("PATCH", `/admin/modules/${module.id}/visibility`, { studentsVisible: true, instructorsVisible: true });
      return module;
    };
    await use(make);
  },
});

export { expect };

export async function signIn(page, role) {
  await page.goto("/");
  await page.getByRole("button", { name: ACCOUNT[role], exact: true }).click();
  await expect(page.getByRole("button", { name: /Sign out/ }).first()).toBeAttached();
}

export async function signOut(page) {
  await page.getByRole("button", { name: /Sign out/ }).filter({ visible: true }).first().click();
  await expect(page.getByRole("button", { name: "Test student" })).toBeVisible();
}

// opens a module from the "Your course modules" list
export async function openModule(page, title) {
  const select = page.locator("#module-select");
  const value = await select.locator("option", { hasText: title }).getAttribute("value");
  await select.selectOption(value);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(title);
}

// opens a page from the sidebar (desktop) or the bottom bar (phone)
export async function openPage(page, name) {
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name }).click();
}

// fails on serious or critical WCAG 2.1 A/AA problems on the current screen
export async function expectAccessible(page, testInfo, screen) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const problems = results.violations.filter((violation) => ["serious", "critical"].includes(violation.impact));
  await testInfo.attach(`axe-${screen}`, { body: JSON.stringify(results.violations, null, 2), contentType: "application/json" });
  expect(
    problems.map((problem) => `${problem.id}: ${problem.help} (${problem.nodes.length}×: ${problem.nodes.slice(0, 3).map((node) => node.target.join(" ")).join(", ")})`),
    `accessibility problems on ${screen}`,
  ).toEqual([]);
}

// An invited person joins the People list after their first Auth0 sign-in. The
// tests can't sign in through Auth0, so this marks the invitation accepted the
// way that first sign-in does.
export async function acceptInvitation(email) {
  const client = new pg.Client({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 5435),
    user: process.env.POSTGRES_USER || "appuser",
    password: process.env.POSTGRES_PASSWORD || "apppassword",
    database: process.env.POSTGRES_DB || "e2e",
  });
  await client.connect();
  try {
    const result = await client.query("UPDATE users SET auth0InvitePending = FALSE WHERE email = $1", [email]);
    expect(result.rowCount, `invited account for ${email}`).toBe(1);
  } finally {
    await client.end();
  }
}
