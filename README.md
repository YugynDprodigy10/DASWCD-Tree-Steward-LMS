# Steward Tree

**A course website for the Doña Ana Tree Steward program, built so volunteer instructors and older students can actually use it, on a phone or a computer.**

Steward Tree is a learning management system (LMS) we built for the Doña Ana Soil and Water Conservation District (DASWCD) in southern New Mexico. Students read lessons, take quizzes and track their progress. Volunteer instructors update the weeks they teach. Administrators run the whole course.

![A student opens a lesson, takes a quiz and sees their score](docs/images/student-quiz.gif)
*A student opens a lesson in Week 2, takes the Tree ID quiz, and gets their score right away.*

**[Try the live prototype](https://elegant-fox-d4ee0f.netlify.app/)** (hosted on Netlify)

CSCI 4980 Senior Project, New Mexico State University, Fall 2026 · [Clayton Ochs](#team), [Mario Saenz](#team), [Eugene Taabazuing](#team), [Uziah Wilson](#team)

---

## The problem

DASWCD teaches a 12-week Tree Steward course for local volunteers. They were using course material borrowed from Albuquerque, which doesn’t fit our soil, water or trees, and they had no good place to put their own.

Common platforms like Canvas assume one instructor teaches all semester on a computer. This course is different:

- **A different volunteer instructor teaches each week’s module.** They need to edit their week without touching anyone else’s.
- **Some students are in their 70s** and new to online learning.
- **Some instructors work mostly from a phone.**

## Who it’s for and what it does

| Students | Instructors | Administrators |
|---|---|---|
| Read lessons with text, PDFs and videos | Edit only the modules they’re assigned | Invite people by email |
| Take auto-graded quizzes | Write lessons and build quizzes | Assign roles and modules |
| Mark items complete and find them later | Post announcements and reorder content | Show or hide modules |
| See their grades and progress | Adjust grades with a note to the student | See grades and activity for the whole course |

**Instructors** build a lesson with text and a PDF, publish it, and move it up the module:

![An instructor creates a lesson with text and a PDF, publishes it and moves it up](docs/images/instructor-lesson.gif)

**Administrators** invite a new instructor and choose which week they teach. The invite goes out by email through Auth0:

![An administrator invites a new instructor and assigns them to a module](docs/images/admin-invite.gif)

**On a phone**, everything works the same, with a tab bar at the bottom and a dark mode:

<p align="center"><img src="docs/images/phone.gif" alt="A student on a phone in dark mode marks an announcement complete and checks the Completed and My progress tabs" width="300"></p>

<details>
<summary><b>More screenshots</b></summary>

| | |
|---|---|
| ![Student home page](docs/images/student-home.png) *Student home: the current week’s announcements, lessons and quizzes* | ![Lesson viewer](docs/images/lesson.png) *Reading a lesson* |
| ![Lesson editor](docs/images/lesson-editor.png) *Lesson editor: text, PDF and video sections in any order* | ![Quiz builder](docs/images/quiz-builder.png) *Quiz builder* |
| ![Gradebook](docs/images/gradebook.png) *Instructor gradebook with grade adjustments* | ![My progress](docs/images/progress.png) *A student’s grades and progress* |
| ![People and access](docs/images/admin-people.png) *Admin: people and their access* | ![Invite dialog](docs/images/invite.png) *Inviting someone and choosing their modules* |

![Three phone screens in dark mode](docs/images/phone-screens.png)
*Phone, dark mode: Home, Completed and My progress*

</details>

## What makes it different

- **Permissions by module, not by course.** An instructor can view the whole course but only edit the weeks they teach. The server checks this on every request, so it can’t be bypassed from the browser.
- **Built for phones and older users from the start.** Big buttons, plain labels, readable contrast (WCAG AA) and the same features on a phone as on a computer.
- **Only what a one-week volunteer needs.** No settings pages or menus to learn before you can post a lesson.

**Why it matters:** tree stewards care for trees in a dry county where water is precious. Training that fits local conditions helps the district grow its volunteer program, and the district now owns a course it can update every season.

## How it’s built

```mermaid
flowchart LR
    Browser["<b>Website</b><br/>React + Vite<br/>desktop and phone"]
    API["<b>API</b><br/>Express 5 on Netlify Functions<br/>checks role and module"]
    DB[("<b>PostgreSQL</b><br/>users, modules, lessons,<br/>quizzes, grades")]
    Auth0["<b>Auth0</b><br/>sign-in and invites"]
    S3["<b>Amazon S3</b><br/>PDFs and videos"]
    Browser -- "requests + token" --> API
    API -- "SQL" --> DB
    Browser -- "sign in" --> Auth0
    API -- "short-lived upload link" --> Browser
    Browser -- "uploads files directly" --> S3
```
*System architecture. The API never trusts the browser: every request is checked against the user’s role and assigned modules before it touches the database.*

- **Frontend:** React with Vite, one codebase for desktop and phone, light and dark themes.
- **Backend:** Express 5 API with 15 SQL migrations that rebuild the database anywhere.
- **Sign-in:** Auth0, so we never store passwords. Admins invite people by email.
- **Files:** lesson PDFs and videos upload straight from the browser to S3. Videos up to 500 MB upload in parts.
- **Hosting:** a working prototype on Netlify. The district may move it to AWS.

### What changed from our original plan

| We planned | What we built | Why |
|---|---|---|
| Store hashed passwords; admin sets a temporary one | Auth0 sign-in with email invites | We never handle passwords |
| Students upload assignments | Dropped | Focused on lessons and quizzes |
| Host on AWS | Netlify for now | Faster to get a working prototype; AWS may still happen |
| A separate final exam type | The final is a regular quiz | It works the same, so no extra button |
| Block deleting quizzes students have taken | Allowed after a warning | Instructors need to fix mistakes |
| Messaging between students and instructors | Moved to future work | Ran out of time |

## Testing

| | |
|---|---|
| **77** API tests | Against a real PostgreSQL database, including every permission rule |
| **27** frontend unit tests | Navigation, roles and content rules |
| **19** browser journeys | Playwright walk-throughs for all three roles, each run in Chrome and Safari at desktop and phone size, with an [axe](https://github.com/dequelabs/axe-core) accessibility check on every screen |
| **100** Lighthouse accessibility score | On all 9 signed-in screens |
| **51 ms** | 95th percentile response time with 40 students submitting a quiz at once ([k6](https://k6.io/)) |

The unit and browser tests run on every pull request in GitHub Actions. We also clicked through the app ourselves as each role. That found problems the tests didn’t: the app always opened on Week 2, a leftover final exam button, demo wording on real screens, and a quiz button that wasn’t grayed out for instructors on other modules. All are fixed. The automated tests found low-contrast text, buttons with the wrong screen reader names, and keyboard traps, which are also fixed.

**Not tested yet:** DASWCD’s real students and instructors haven’t used it. That’s the most important next step.

## Timeline

We worked in four sprints from September 30 to December 9, 2026. Each feature was built on its own branch, reviewed in a pull request, and merged to `main`.

```mermaid
gantt
    title Steward Tree, Fall 2026
    dateFormat YYYY-MM-DD
    axisFormat %b %d
    section Sprints
    1 Foundation            :s1, 2026-09-30, 2026-10-13
    2 Sign-in and quizzes   :s2, 2026-10-14, 2026-10-30
    3 Lessons and deploy    :s3, 2026-10-31, 2026-11-18
    4 Polish and testing    :s4, 2026-11-19, 2026-12-09
    section Mario
    Express API                     :2026-10-02, 2026-10-12
    Quiz API and scoring            :2026-10-16, 2026-10-21
    Docker Compose and CI           :2026-11-09, 2026-11-16
    Enrollment, permissions, grades :2026-11-16, 2026-11-30
    Dark mode and browser tests     :2026-12-01, 2026-12-09
    section Eugene
    Frontend prototype and layouts  :2026-09-30, 2026-10-07
    Admin prototype and quiz builder:2026-10-07, 2026-10-16
    Navigation and lesson editor    :2026-10-22, 2026-11-05
    Netlify deployment              :2026-11-10, 2026-11-13
    Module management               :2026-11-25, 2026-11-29
    section Clayton
    Database schema and migrations  :2026-09-30, 2026-10-10
    Auth0 sign-in                   :2026-10-20, 2026-10-28
    Admin page and activity tracking:2026-11-06, 2026-11-29
    Hands-on review                 :2026-12-03, 2026-12-07
    section Uziah
    Repo setup and docs             :2026-09-30, 2026-10-07
    Lighthouse CI                   :2026-10-20, 2026-11-05
    Lessons API and S3 uploads      :2026-11-13, 2026-12-02
```
*Project timeline by sprint and by person.*

## Team

| | Main contributions |
|---|---|
| **Mario Saenz** | Express API, quiz API and gradebook, enrollment and permissions, Docker Compose and CI, dark mode, browser and load testing; reviewed and merged most pull requests |
| **Eugene Taabazuing** | Frontend prototype and layouts, quiz builder, course navigation, lesson editor, Netlify deployment, module management |
| **Clayton Ochs** | Database schema and migrations, Auth0 sign-in, admin page, activity tracking, hands-on usability review |
| **Uziah Wilson** | Lessons API with S3 uploads (including large videos in parts), Lighthouse CI, repository setup |

## What we learned

- **Click through the app as a real user, early.** Our tests passed while the app still opened on the wrong week.
- **Demo shortcuts stick around.** Hard-coded “Week 2” and sample text lasted for weeks until someone went looking.
- **Small, reviewed pull requests** kept four people from breaking each other’s work.
- **Accessibility is cheaper to build in than to fix later.** Our sponsor’s focus on older students decided which bugs we fixed first.

## Limitations and future work

Steward Tree has been tested by our team and by automated tests, but not yet by DASWCD’s real students and instructors, so its usability for its intended audience is unconfirmed. Lesson file uploads require an AWS S3 bucket and Auth0 tenant that the district must set up and maintain. The app supports a single course and does not yet include messaging, notifications or offline use.

**To hand it off:** the district sets up its own S3 bucket and Auth0 tenant, decides between Netlify and AWS hosting, and has real students and instructors try it.

**For a future team:** messaging between students and instructors, more than one course at a time, notifications, and a screen reader pass with VoiceOver.

## Run it locally

With [Docker Desktop](https://www.docker.com/products/docker-desktop/) running:

```sh
docker compose up --build   # app at http://localhost:5173
./test.sh                    # every automated test, like CI
```

Sign in with the **Test student**, **Test instructor** or **Test administrator** buttons. Auth0, S3, Netlify and running without Docker are covered in the [developer guide](docs/development.md).

## Acknowledgments

Thanks to Cyrille Gindreau and the Doña Ana Soil and Water Conservation District for sponsoring this project, and to Dr. Shiva Darian, our faculty advisor.
