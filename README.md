# Steward Tree LMS

Steward Tree is a learning management system for the Doña Ana Soil and Water Conservation District (DASWCD). We are building a simple, mobile-friendly learning space for its recurring 12-week Tree Steward program, including volunteers with limited technical experience.

## What we are building

- **Students:** read weekly modules, access learning materials, submit assignments, take quizzes, view grades, and communicate with their class.
- **Instructors:** view the course, edit their assigned modules, add text and media, build quizzes with draft/publish steps, and review student results.
- **Admins:** manage accounts, roles, module assignments, and course content across program offerings.

The backend must enforce permissions; hiding a button in React is not access control.

## Current status

The React app supports Auth0 sign-in and local-only buttons for the three seeded LMS test accounts. The API verifies Auth0 access tokens and saves each Auth0 subject in `users.auth0Sub`; the database's numeric `userID` remains the LMS foreign key. Verified email is used only to link an Auth0 subject to a pre-provisioned LMS account the first time. Local test-account buttons instead use the selected seeded database row and are hard-disabled outside local development. Quiz API requests use signed bearer tokens, never browser-supplied user IDs. Persistent course content, enrollment, overall grades, most admin tools, and messaging are not connected.

[View the shared frontend preview](https://elegant-fox-d4ee0f.netlify.app). This is currently a manual deployment and may lag behind this repository. The [Netlify full-stack deployment guide](docs/netlify-deployment.md) describes the planned GitHub-connected frontend, API, and database setup.

## Install prerequisites

- **Node.js 24 LTS**, including npm: [official installer](https://nodejs.org/en/download).
- **Git:** [official downloads](https://git-scm.com/downloads).
- A browser and an editor such as VS Code.
- Access to this private repository: accept the owner's GitHub invitation first.

On Windows, you can install Node from PowerShell:

```powershell
winget install --id OpenJS.NodeJS.LTS --exact --source winget
```

Restart your terminal/editor afterward, then check:

```sh
node --version
npm --version
git --version
```

Use Node 24 for consistency with CI. If Windows still finds an old version, run `where.exe node` and `where.exe npm` to find competing installations. If you use a Node version manager, select Node 24 through that manager.

## Quick start (Docker)

With Docker Desktop running, from the repository root:

```sh
docker compose up --build
```

This starts the database, applies migrations, creates the local test accounts, and runs the API (http://localhost:3000) and the frontend (http://localhost:5173). Saving a file reloads the app automatically. Press Ctrl+C to stop; `docker compose down` removes the containers but keeps your data.

Sign in with the **Test student**, **Test instructor**, or **Test administrator** buttons. To use real Auth0 sign-in, copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env` and fill in the Auth0 values; Compose reads both files.

## Running the tests

```sh
./test.sh
```

This runs every automated check in Docker, exactly as GitHub Actions does on each pull request:

- **Backend:** migrations and all API tests against a fresh, throwaway database.
- **Frontend:** lint, unit tests, and a production build.
- **Browser:** Playwright journeys for students, instructors and admins in Chromium and Safari's engine (WebKit), at desktop and phone size, with accessibility checks on every screen and Lighthouse audits of signed-in screens. See [e2e/README.md](e2e/README.md).

The load test (40 students submitting a quiz at the same moment, with k6) runs separately with `./loadtest.sh`. See [loadtest/README.md](loadtest/README.md). CI runs it on every pull request, along with Lighthouse on the sign-in page ([docs/lighthouse.md](docs/lighthouse.md)).

## Student activity analytics

Signed-in students' visits to **My progress**, opened module content, and quizzes are recorded. The module Home screen is excluded. Time is counted only while the browser tab is visible, and pauses when it is hidden. Teachers can view analytics for their assigned modules; administrators can view all modules. Each module's analytics shows its five content pages with the highest share of that module's tracked content time. Navigation-only time is recorded but not included in content-page percentages.

## Running without Docker


## Enable/Disable Test Users (for production)

With Docker Compose, test sign-in is on automatically for local development.

When running the servers by hand, set `ENABLE_TEST_LOGIN=true` and `NODE_ENV=development` in `backend/.env`, and `VITE_ENABLE_TEST_LOGIN=true` in `frontend/.env`. Test sign-in only works when `NODE_ENV` is `development` or `test`, so it can't be enabled in a deployment by mistake.

### Configuring Auth0 for the final application

In Auth0, create a **Single Page Application** and an **API**. Set the API identifier to the audience you will use below, enable RS256 signing, and allow `http://localhost:5173` for the SPA's callback URL, logout URL, and web origin. Enable **Allow Refresh Token Rotation** in the SPA's settings. In the API settings, enable **Allow Offline Access** so the SPA can request refresh tokens.

The API access token must contain the user's verified email. Create and deploy a **Post Login** Auth0 Action in the login flow with:

```js
exports.onExecutePostLogin = async (event, api) => {
  if (event.user.email) {
    api.accessToken.setCustomClaim("https://stewardtree.app/claims/email", event.user.email);
  }
  api.accessToken.setCustomClaim(
    "https://stewardtree.app/claims/email_verified",
    event.user.email_verified === true,
  );
};
```

Copy `frontend/.env.example` to `frontend/.env.local` and `backend/.env.example` to `backend/.env`. Set the Auth0 domain, SPA client ID, and the same API audience in both files. The domain, SPA client ID, and audience are public identifiers for a browser app; they are not secrets. Never put an Auth0 client secret, Management API secret, or other credential in a `VITE_` variable or frontend file. The local env files are ignored by Git. Vite reads its settings when it starts, so restart the frontend after changing them.

The SPA caches Auth0 tokens in local storage and uses refresh-token rotation to restore the login after a reload and renew access tokens. This improves session persistence when browser privacy settings block silent authentication, but local-storage tokens are accessible to JavaScript on the origin; keep dependencies updated and prevent cross-site scripting. Refresh tokens expire according to the Auth0 application policy, so users may eventually need to sign in again.

An LMS user must exist in the database with an assigned student, teacher, or administrator role. Accounts are created through the admin invitation flow below or provisioned directly in the database. On first Auth0 sign-in, the API requires Auth0 to mark the email verified and permanently stores the token subject (Auth0 user ID) in `users.auth0Sub`; later requests look up that stable ID rather than matching email again. The numeric `users.userID` remains the LMS identifier referenced by quiz and enrollment tables. Unknown emails are denied. Auth0 manages passwords and password resets.

### Admin-created Auth0 accounts

The admin **Invite person** action creates the LMS and Auth0 database-connection accounts on the backend, assigns the selected LMS role and instructor modules, and asks Auth0 to email a password setup/reset link. Auth0 gives the new account a cryptographically random initial password that is never returned to the browser; the invitee must use the link sent to their email to choose a password before signing in. The Auth0 built-in email provider can send this during development; no SMTP credentials are required.

To keep account creation admin-only, open the Auth0 database connection settings (Dashboard → **Authentication → Database** → select the connection) and disable public sign-ups. The backend can still provision users through the Management API.

1. In Auth0, create a **Machine to Machine Application** and authorize it to the **Auth0 Management API** with only `create:users` and `delete:users` scopes. The delete scope is used only to clean up an Auth0 user if its corresponding LMS database transaction fails.
2. Copy the M2M application's client ID and client secret into the ignored `backend/.env` file as `AUTH0_MGMT_CLIENT_ID` and `AUTH0_MGMT_CLIENT_SECRET`. Set `AUTH0_SPA_CLIENT_ID` to the SPA application's client ID and `AUTH0_DATABASE_CONNECTION` to the exact name of the Auth0 database connection enabled for that SPA (commonly `Username-Password-Authentication`). Keep all M2M secrets in the backend only; never use `VITE_` variables for them.
3. In **Branding → Email Provider**, leave **Use my own email provider** off to use Auth0's built-in development provider. Ensure the **Change Password** email template is enabled. The built-in provider is limited to 10 emails/minute and is not for production.
4. Run `npm run migrate` from `backend`, restart the backend, and sign in to the LMS as an account whose database role is administrator. Use **Invite person**. The invitee receives an Auth0 password-reset/setup email; after setting a password they sign in through the usual Auth0 login.

The API rejects invitations from non-administrators, validates the requested role and module assignments, and never accepts a browser-supplied user ID as authority. Pending invites can be resent from **Invitations**. Signed-in administrators can create, edit, hide, release, and archive course modules; archived modules stay in the database with their learning history and can be restored. Invited accounts, role changes, and student retirement status are also saved in the database. The progress preview screen still uses sample data.

Students can open a module's quizzes and announcements only when they are enrolled in it. Invited students are enrolled in every active module unless the administrator picks specific modules, and every new module enrolls all active students automatically. Administrators change a student's modules from **People → Role & modules**; a removed module is marked inactive rather than deleted, so the student's scores are kept. Migration `011_enroll_existing_students.sql` enrolls students who were invited before enrollment existed. Archived modules and retired students are left out of the gradebook.

Signed-in instructors can create, edit, and delete announcements in the modules they are assigned to.

Administrators can also teach: **Open course as instructor** in the admin workspace switches to the course view with instructor tools on every module (quizzes, announcements, gradebook, grade adjustments, students, and analytics). **Back to admin** returns to the admin workspace. The API already allows administrators every instructor action, so this only changes which screens they see.

The database migration `004_remove_password_temp.sql` removes the unused legacy `users.passwordTemp` column and its stored values. Existing developer databases apply it the next time `npm run migrate` is run from `backend`; new databases no longer create the column.

For a new checkout:

```sh
git clone https://github.com/MarioSaenz356/DASWCD-Tree-Steward-LMS.git
cd DASWCD-Tree-Steward-LMS/frontend
npm ci
npm run dev
```

**React is installed by `npm ci`**, together with React DOM, Vite, and the other dependencies declared in `frontend/package.json`. Do not install React globally or run `create-vite` inside this existing repository.

If you already have the repository, the frontend runs on its own:

```sh
cd frontend
npm ci
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`). Leave the terminal running; edits update the page automatically. Press Ctrl+C to stop it. The sample frontend works without Docker or the backend.

### Run the backend (required for Auth0 and local test accounts)

To connect the frontend to the API and database, start Docker Desktop, then open a **second terminal** in the repository root and run:

```sh
cd backend
npm ci
npm run migrate
npm run dev
```

Check `http://localhost:3000/api/health`; it should return the database's current time. With both terminals running, the login page footer shows the same database time, which confirms the frontend, backend, and database are connected.

The Docker database is published on host port `5434` by default because a local PostgreSQL service may already use `5432`. PostgreSQL still listens on `5432` inside the container. The local API uses `DB_HOST_PORT` (or `DB_PORT`) to connect to the published host port. If you need another host port, set `DB_HOST_PORT` before running Docker Compose; the migration script automatically finds an available host port when it starts the database.

To create the sample LMS rows, run `npm run query` in `backend`. The **Test student**, **Test instructor**, and **Test administrator** buttons use those database accounts directly and do not require Auth0. To exercise Auth0 instead, create Auth0 users with matching verified emails `teststudent1@example.com`, `testteacher1@example.com`, or `testadmin1@example.com`; their LMS roles still come from the database, and their passwords are managed by Auth0.

For local test-account buttons only, set `ENABLE_TEST_LOGIN=true` and `NODE_ENV=development` in `backend/.env` and `VITE_ENABLE_TEST_LOGIN=true` in `frontend/.env`, then restart both servers. These endpoints issue two-hour local test tokens signed with a random key that exists only in backend memory, and they only work when `NODE_ENV` is `development` or `test`. The buttons are not a production login method; leave both flags off for deployments. Local test tokens become invalid when the backend restarts.

### Auth0 email capabilities

Auth0 can send verification and password-reset emails for database-connection users through Universal Login. Connecting email is fairly direct if you already have a provider account and its credentials: in the Auth0 Dashboard, open **Branding → Email Provider**, enable **Use my own email provider**, choose a supported integration or **SMTP**, and enter the provider credentials plus a verified **From** address. For direct SMTP, the server must support SMTP AUTH LOGIN and TLS 1.2+; port 587 is recommended when available. Your provider may also require domain/sender verification and allowlisting Auth0's sending IP addresses. Save the settings, use **Send Test Email**, and check Auth0 logs if it fails. The configured provider is tenant-wide. Auth0's built-in provider is for development only (10 emails per minute, no custom sender or templates); production delivery needs an external provider.

After delivery is configured, customize or enable the relevant templates under **Email Templates**. Auth0's built-in provider cannot use custom templates; use an external provider if you need custom branding, higher volume, or production delivery. Never put Management API credentials in the React app.

## Try the interface

### Administrator and account-recovery preview

Choose **Test administrator** to enter the administrator workspace using the seeded LMS account. The invite form creates real LMS and Auth0 accounts and sends Auth0 password setup emails when backend Management API configuration is present. The admin module and progress screens remain illustrative local data; the People directory is backed by the database for signed-in administrators.

- **Invite person** creates a real account when authenticated as an administrator and the backend Auth0 settings above are configured. Duplicate email addresses are rejected without regard to capitalization.
- In **People**, administrators can change a user's role and instructor module assignments. Student enrollments and learning history are retained when roles change; at least one administrator must remain. Administrators can also retire students to disable their sign-in and restore them later.
- In **Invitations**, resend setup emails for pending real accounts. The sample preview workflow remains available when viewing the interface without an authenticated admin account.
- In **People**, change an email while retaining the same account and progress, add a sample person, assign student/instructor/administrator roles with confirmation for administrator access, remove/restore people, request a sample password reset, or deactivate/reactivate an account.
- In **Modules**, add/edit module details, independently toggle student and instructor visibility, preview each audience catalog, and select active assigned instructors. New modules start hidden from both audiences. Inactive instructors retain their assignments but are not displayed as active module instructors.
- Auth0 handles real sign-in and password recovery. The administrator demo's account-management examples remain local sample data only.

The people, module, and progress preview workflows use in-memory sample data and reset on refresh or sign out. Auth0 handles authentication for Auth0 users; the local test administrator button is only for local development. The existing API health check remains separate. Module visibility currently affects the admin catalog preview, not the separate student/instructor course pages. Multiple simultaneous classes are outside this preview.

### Student and instructor preview

Choose **Test student** or **Test instructor** on the login screen to use the seeded database accounts; no password or Auth0 account is needed when local test login is enabled. These requests use the real local LMS rows, quiz API, and S3 implementation for uploaded learning materials.

- As the test instructor, add a block in Week 2. Leave **Visible in student demo** unchecked to create a draft.
- Select **Preview as student** to confirm that drafts and editing controls disappear. Use **Exit preview** to return.
- Use the module selector or previous/next buttons to explore the course. Other modules are read-only in the instructor demo.
- On a phone, navigation moves to the bottom; student preview remains available above the module heading.
- If a signed-in student has no visible modules (for example, every module is hidden from students), Home shows **Your course hasn’t opened yet** with a **Check again** button instead of an empty page; **My progress** still works. Instructors with no assigned modules and administrators with no active modules see their own version of this screen. If the module list fails to load, every page shows **We couldn’t load your course** with **Try again**, and no sample modules are shown.

### Ordering content and marking it complete

- Instructors (and administrators) use **↑ Move up** and **↓ Move down** on each lesson, quiz, or announcement card to set the order students see. The order is saved for everyone.
- Students use **✓ Mark complete** on a lesson or announcement (on its card or in its details) when they've finished it. Finished items leave Home and move to the **Completed** page, where **Mark as not complete** puts them back. Quizzes move to Completed automatically once taken. Completion is saved in the database, so it follows the student to any device.
- Signed-in accounts only see real course content. The sample cards and the "sample announcements" note appear only in the demo views.

### Light and dark mode

The **Dark mode** button in the page header (and on the sign-in page) switches themes. The choice is remembered in that browser; until someone chooses, the site follows the device's light/dark setting. All colors are variables in `frontend/src/theme.css`, with a light and a dark value each. Use those variables (or add a new pair there) instead of writing a color directly in a stylesheet, so new screens work in both themes.

## Check and build

Run from `frontend`:

```sh
npm run lint
npm run build
npm run preview
```

- `lint`: checks JavaScript and React code with ESLint.
- `build`: creates the deployable site in `frontend/dist`.
- `preview`: serves the production build locally; open its printed URL.

Use `npm ci` after cloning or pulling lockfile changes. Use `npm install <package>` only when intentionally adding a dependency, and commit both package files. To run every automated check the way CI does, run `./test.sh` from the repository root (see "Running the tests" above). To run them individually: `npm test` in `frontend`, or `npm test` in `backend` with the database running and migrations applied. Backend authentication and invitation tests are in `backend/test/auth.test.js`, quiz tests in `backend/test/quizzes.test.js`, gradebook tests in `backend/test/gradebook.test.js`, and the lesson tests in `backend/test/lessons.test.js`, which cover lessons, uploads, and cleanup with S3 mocked so no AWS keys are needed. They share the Auth0 and database fixtures in `backend/test-support/authTestContext.js`.

## Repository layout

```text
.github/                CI workflow, issue and pull request templates
backend/                Express API and backend tests
  src/                  API routes, authentication, and database scripts
  netlify/functions/    Netlify function that serves the API in deployment
  databaseInstructions/ Local test data (test accounts)
  test/                 Backend tests
netlify/database/       Numbered SQL migrations (used locally and by Netlify)
frontend/               React app and frontend tests
docs/                   GitHub setup and Lighthouse guides
compose.yaml            Runs the whole app (and the tests) with Docker
test.sh                 Runs every automated check
```

The database utilities currently live under `frontend/src`; they run in Node and must never be imported into browser components. Moving them into the backend is a follow-up task to coordinate with the database owner.

## Backend and database

The database, migrations, and API run together with `docker compose up --build` (see "Quick start" above). The backend's `/api/health` endpoint queries PostgreSQL, so it needs a running database.

## Collaboration and CI

Read [CONTRIBUTING.md](CONTRIBUTING.md) before starting a branch. Open a pull request into `main`, use the provided template, and request a teammate's review.

The **CI** workflow runs on every pull request to `main` and every push to `main`. It runs `./test.sh` (backend tests on a fresh database, plus frontend lint, tests, and build), checks that the development containers build, and runs a Lighthouse audit (see [Lighthouse checks](docs/lighthouse.md)). It does not deploy.

Repository admins should follow [GitHub setup](docs/github-setup.md) to enable branch protection. Adding a workflow file alone does not prevent direct pushes or failed merges.

## Built-in quizzes

Google Forms links have been replaced with a native multiple-choice builder. As the test instructor, open Create → Quiz or use the Quizzes section in a module. Create a draft, add questions worth one point each with 2–6 choices and exactly one correct answer, and publish. Published questions are read-only until unpublished; the API rejects question changes after submissions.

Student quiz titles open a separate tab/window (browser preferences decide which). Radio-button groups support keyboard navigation, unanswered questions block submission, and successful submissions show the score. Instructor previews never submit attempts. Quiz windows expire after two hours; signing out invalidates their launch context.

Each quiz is taken once; there are no retakes. The API enforces this, including when a student submits twice at once (a double-click counts once). Migration `013_one_attempt_per_quiz.sql` set any quiz that had retakes turned on back to one attempt; every attempt already submitted is kept.

Demo quizzes use browser-local storage and local practice scoring; they are cleared on sign-out. They are not official grades. Signed-in accounts use the quiz API without falling back to sample data. Run the backend and migrations before using signed-in quiz flows. The API validates Auth0 access tokens and derives each request's identity and roles from the database; it does not trust a user ID supplied by the browser. The API decides module permissions; live accounts are not hardcoded to Week 2 for quiz operations.

Signed-in students can view quiz grades from **My progress**; instructors can view scores from **Gradebook** and their roster from **Students** for modules assigned to them, and administrators see every module's progress from **Progress** in the admin workspace. Every question is worth one point, and the module grade is total points earned divided by the total number of questions across its published quizzes. The grade appears only after every currently published quiz has been taken. Draft and unpublished quizzes do not count.

Instructors (and administrators) can adjust a student's module grade from the gradebook, with an optional note the student sees. The calculated grade is always kept and shown next to the adjustment, and **Use calculated grade** removes the adjustment. Adjustments are stored in `moduleGradeAdjustments` (migration `012_grade_adjustments.sql`).

Final exams with written answers remain disabled until the backend supports them. Weighted course grades and answer-release policy are separate work. Native quiz questions are no longer edited through the announcement/material dialog.

Validation: `node --test frontend/test/quiz.test.js`, frontend lint/build, and browser checks for draft creation, required correct answer, publication, student visibility, separate-window launch, preview-only completion, required student answers, and demo scoring. The HTTP adapter tests mock responses; they do not constitute a live database integration test.

### Integration verification (2026-10-16)

After merging main, both migrations and the seed queries ran successfully on an isolated local PostgreSQL 14 cluster without Docker. All 9 backend API tests, 2 frontend adapter/validation tests, frontend lint, and the production build passed. The browser flow verified development instructor login, draft/question creation, publishing, student login, opening a quiz in a separate window, and a submitted server score matching the persisted database record. Docker/PostgreSQL 18 remains unverified. Auth0 tenant setup and deployment configuration must be completed before enabling real accounts.


### Course navigation and material upload frontend

See [the frontend handoff](docs/frontend-navigation-handoff.md) for same-tab quizzes,
URL navigation, draft recovery, and PDF/video material storage.
Run `npm test` in `frontend` for the frontend checks. Real session restoration still needs the documented backend work.
Lessons are made of text, PDF and video sections, are saved through the lessons API, store files in S3, and are documented in [S3 setup](docs/s3-setup.md).

