# Browser tests

Playwright tests that use Steward Tree the way people do: in a real browser, through the real API and a real Postgres database. Every journey runs twice, at desktop size and at phone size (Pixel 7). Each journey also checks the screens it visits for accessibility problems, and a separate set of tests runs Lighthouse on signed-in screens.

## What's covered

| File | Journey |
| --- | --- |
| `tests/lessons.spec.js` | An instructor builds a lesson with text, a PDF and a video (uploaded in two parts), publishes it, edits it and deletes it; a student reads it, opens the PDF and plays the video |
| `tests/quizzes.spec.js` | An instructor builds and publishes a quiz; a student takes it once; the instructor adjusts the grade and the student sees it with the note |
| `tests/completion-and-order.spec.js` | An instructor reorders content; a student marks items complete, finds them under Completed, undoes one, and it's all still there after signing in again |
| `tests/admin.spec.js` | An admin hides a module from students and opens the course as an instructor and back |
| `tests/errors.spec.js` | No modules released yet, the course failing to load, and uploads with no file storage |
| `tests/theme.spec.js` | Dark mode follows the device, can be switched, and is remembered |
| `lighthouse/signed-in.spec.js` | Lighthouse on 9 signed-in student, instructor and admin screens |

**Accessibility:** `expectAccessible()` (in `support/fixtures.js`) runs [axe](https://github.com/dequelabs/axe-core) on the screen and fails on any *serious* or *critical* WCAG 2.1 A/AA problem, such as low text contrast or a button whose name doesn't match its label. The full axe results are attached to each test in the report.

**Lighthouse:** each signed-in screen must score at least 90 for accessibility, best practices and SEO. A normal Lighthouse audit reloads the page, which would sign the test account out, so these use Lighthouse's snapshot mode on the page as the test left it. That mode can't measure load performance; the sign-in page's performance is audited by Lighthouse CI (see `docs/lighthouse.md`).

## How it runs

Playwright starts everything itself (see `playwright.config.js`):

1. `support/reset-db.mjs` empties the e2e database, applies every migration and creates the three test accounts. It refuses to run unless the database name contains `e2e`.
2. `support/api.mjs` starts the real API on port 3100 with test sign-in on. S3 is replaced by a small in-memory bucket on port 4566, so uploads work without AWS keys.
3. The Vite dev server starts on port 5174, pointed at that API.

Each journey makes its own module (the `freshModule` fixture), so journeys don't depend on each other's data. They run one at a time because they share the database.

## Run it

With Docker, the same way CI does (part of `./test.sh`):

```sh
docker compose --profile test run --rm --build e2e
```

On your machine, against a local Postgres (for example the one from `docker compose up database`, on port 5434):

```sh
cd e2e
npm ci
npx playwright install chromium
createdb -h localhost -p 5434 -U appuser e2e    # once; the tests empty it on every run
DB_PORT=5434 npx playwright test                # everything
DB_PORT=5434 npx playwright test --project=desktop tests/quizzes.spec.js   # one journey
DB_PORT=5434 npx playwright test --ui           # watch it run, step by step
```

The backend and frontend need their own `npm ci` first. Stop `docker compose up` first if it's using port 5174 or 3100, or set `E2E_WEB_PORT` / `E2E_API_PORT`.

## When a test fails

In CI, download the **playwright-report** artifact from the workflow run. Each failure has a screenshot, the axe or Lighthouse results, and a trace. Open a trace with `npx playwright show-trace <trace.zip>` to step through every action, request and console message. Locally, `npx playwright show-report` opens the same report.

Before changing a test to make it pass, check whether the app is actually wrong. These tests already caught low-contrast text across the light theme, unclear button names, and activity being recorded against a hidden module.
