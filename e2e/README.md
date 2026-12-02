# Browser tests

Playwright tests that use Steward Tree the way people do: in a real browser, through the real API and a real Postgres database. Every journey runs four times:

| Project | Browser | Screen |
| --- | --- | --- |
| `desktop` | Chromium (Chrome, Edge) | 1280 × 900 |
| `phone` | Chromium | Pixel 7 (Android) |
| `desktop-safari` | WebKit (Safari's engine) | 1280 × 900 |
| `iphone` | WebKit | iPhone 14 |

Each journey also checks the screens it visits for accessibility problems, and a separate set of tests (`lighthouse`) runs Lighthouse on signed-in screens.

## What's covered

| File | Journey |
| --- | --- |
| `tests/lessons.spec.js` | An instructor builds a lesson with text, a PDF and a video (uploaded in two parts), publishes it, edits it and deletes it; a student reads it, opens the PDF and plays the video |
| `tests/quizzes.spec.js` | An instructor builds and publishes a quiz; a student takes it once; the instructor adjusts the grade and the student sees it with the note |
| `tests/completion-and-order.spec.js` | An instructor reorders content; a student marks items complete, finds them under Completed, undoes one, and it's all still there after signing in again |
| `tests/admin.spec.js` | An admin hides a module from students and opens the course as an instructor and back |
| `tests/errors.spec.js` | No modules released yet, the course failing to load, and uploads with no file storage |
| `tests/people.spec.js` | An admin invites a student into chosen modules and an instructor into another, can't invite the same email twice, changes enrollment and a role, and retires and restores a student; an admin creates, renames, archives and restores a module |
| `tests/instructor-editing.spec.js` | An instructor writes a draft announcement, checks it with Preview as student, publishes and edits it, then deletes it; edits a question in a draft quiz and deletes the quiz |
| `tests/instructor-pages.spec.js` | The Students roster and Analytics show a student's quiz grade and time on a lesson; an expired session returns to sign-in with a message |
| `tests/keyboard.spec.js` | A student signs in, picks a module, reads a lesson and completes it with only Tab, arrow keys, Enter and Escape, with focus checked at every step |
| `tests/theme.spec.js` | Dark mode follows the device, can be switched, and is remembered |
| `lighthouse/signed-in.spec.js` | Lighthouse on 9 signed-in student, instructor and admin screens |

**Accessibility:** `expectAccessible()` (in `support/fixtures.js`) runs [axe](https://github.com/dequelabs/axe-core) on the screen and fails on any *serious* or *critical* WCAG 2.1 A/AA problem, such as low text contrast or a button whose name doesn't match its label. The full axe results are attached to each test in the report.

**Lighthouse:** each signed-in screen must score at least 90 for accessibility, best practices and SEO. A normal Lighthouse audit reloads the page, which would sign the test account out, so these use Lighthouse's snapshot mode on the page as the test left it. That mode can't measure load performance; the sign-in page's performance is audited by Lighthouse CI (see `docs/lighthouse.md`).

## How it runs

Playwright starts everything itself (see `playwright.config.js`):

1. `support/reset-db.mjs` empties the e2e database, applies every migration and creates the three test accounts. It refuses to run unless the database name contains `e2e`.
2. `support/api.mjs` starts the real API on port 3100 with test sign-in on. Two outside services are stood in for, so no keys are needed:
   - **S3** is replaced by a small in-memory bucket on port 4566, so uploads work.
   - **Auth0's** account and email requests (used by admin invitations) are answered locally. Accounts are "created" and setup emails "sent" without reaching Auth0. Tests can check what was sent through `api.auth0()`.
3. The Vite dev server starts on port 5174, pointed at that API.

Each journey makes its own module (the `freshModule` fixture), so journeys don't depend on each other's data. They run one at a time because they share the database. An invited person only joins the People list after their first Auth0 sign-in, which a test can't do, so `acceptInvitation()` marks the invitation accepted the way that sign-in would.

**Where WebKit differs:**
- Playwright's Linux build of WebKit can't decode H.264 video (real Safari can), so in WebKit the lesson journey checks the video file is served instead of playing it.
- Safari only moves Tab between buttons when "Press Tab to highlight each item" is on in its settings, so the keyboard journey runs in Chromium only. It's also skipped on phones, which have no keyboard.

## Run it

With Docker, the same way CI does (part of `./test.sh`):

```sh
docker compose --profile test run --rm --build e2e
```

On your machine, against a local Postgres (for example the one from `docker compose up database`, on port 5434):

```sh
cd e2e
npm ci
npx playwright install chromium webkit
createdb -h localhost -p 5434 -U appuser e2e    # once; the tests empty it on every run
DB_PORT=5434 npx playwright test                # everything
DB_PORT=5434 npx playwright test --project=desktop tests/quizzes.spec.js   # one journey
DB_PORT=5434 npx playwright test --project=desktop --project=phone          # Chromium only (faster)
DB_PORT=5434 npx playwright test --ui           # watch it run, step by step
```

The backend and frontend need their own `npm ci` first. Stop `docker compose up` first if it's using port 5174 or 3100, or set `E2E_WEB_PORT` / `E2E_API_PORT`.

## When a test fails

In CI, download the **playwright-report** artifact from the workflow run. Each failure has a screenshot, the axe or Lighthouse results, and a trace. Open a trace with `npx playwright show-trace <trace.zip>` to step through every action, request and console message. Locally, `npx playwright show-report` opens the same report.

Before changing a test to make it pass, check whether the app is actually wrong. These tests have already caught:
- low-contrast text across the light theme, and unclear button names
- activity being recorded against a hidden module
- the module list throwing keyboard users out after one arrow key, and focus being lost after marking an item complete
- roster and gradebook tables that scrolled sideways on phones but couldn't be reached by keyboard
- Analytics opening on a different module than the one being viewed
- demo wording ("sample") shown to real admins and instructors
