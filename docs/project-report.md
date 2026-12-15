# Steward Tree project report

[Project homepage](../README.md) · [Developer guide](development.md)

## Project context

The Doña Ana Soil and Water Conservation District runs a 12-week Tree Steward course for local volunteers. The district wanted a space for its own teaching materials about local soil, water, and trees. Volunteer instructors rotate by week, and some instructors and students rely on a phone. That shaped two requirements: the same course workflows on phones and computers, and editing access based on each instructor’s assigned modules.

## Architecture and design decisions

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

| Decision | Why we made it |
| --- | --- |
| **Responsive React interface with Vite** | The same screens support phones and desktops. Clear labels, large controls, and light and dark themes support users with different devices and preferences. |
| **Express API with module-level permissions** | Volunteer instructors teach specific weeks. The API checks roles and module assignments so editing access follows the instructor’s assignment even when a request goes directly to the server. |
| **PostgreSQL with versioned migrations** | Users, enrollments, lessons, quiz results, and grades are related records. Migrations let us build the same schema for development, testing, and deployment. |
| **Auth0 for sign-in and email invitations** | Auth0 handles passwords and account recovery. District administrators can invite users from the LMS. |
| **Amazon S3 for media** | PDFs and videos upload directly from the browser to S3. Uploading videos in parts lets the browser retry a failed part and keeps the file upload off the API. |
| **Netlify backed by GitHub Actions** | One site serves both the frontend and the API. GitHub Actions checks pull requests, and Netlify publishes a successful build from `main`. |

We used the existing quiz workflow for final assessments and focused the initial release on lessons, quizzes, and grades. Instructors can delete a quiz after a warning if they need to correct a mistake. Messaging and multiple courses remain future work.

## Testing

| | |
|---|---|
| **77** API tests | Against a real PostgreSQL database, including checks for role and module permissions |
| **27** frontend unit tests | Navigation, roles and content rules |
| **19** browser journeys | Playwright walk-throughs for all three roles, covered in Chromium and WebKit at desktop and phone sizes, with an [axe](https://github.com/dequelabs/axe-core) accessibility check on every screen |
| **100** Lighthouse accessibility score | On all 9 signed-in screens |
| **51 ms** | 95th percentile response time with 40 students submitting a quiz at once ([k6](https://k6.io/)) |

GitHub Actions runs the unit and browser tests on every pull request. Manual walkthroughs in each role uncovered a default view stuck on Week 2, a leftover final exam button, demo wording on signed-in screens, and a quiz creation button available in read-only modules. Automated checks uncovered low-contrast text, incorrect screen reader labels, and keyboard traps. We fixed those issues before the final presentation.

The district’s students and instructors are the intended participants for the next round of usability testing.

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

The team tested Steward Tree with automated checks and manual walkthroughs. Usability with DASWCD students and instructors will be evaluated during a pilot. The app currently supports one course. Lesson file uploads use an S3 bucket, and sign-in uses an Auth0 tenant.

**To hand it off:** the district sets up its own S3 bucket and Auth0 tenant, decides between Netlify and AWS hosting, and has real students and instructors try it.

**For a future team:** messaging between students and instructors, more than one course at a time, notifications, and a screen reader pass with VoiceOver.

## Interface gallery

![A student opens a lesson, takes a quiz, and sees their score](images/student-quiz.gif)

*A student opens a lesson and takes the Tree ID quiz.*

![An instructor creates and publishes a lesson and moves it up the module](images/instructor-lesson.gif)

*An instructor adds text and a PDF to a lesson, publishes it, and moves it up in the module.*

![An administrator invites an instructor and assigns a module](images/admin-invite.gif)

*An administrator invites a new instructor and assigns the module they teach.*

<img src="images/phone.gif" alt="A student on a phone marks an announcement complete and checks their progress in dark mode" width="300">

*A student marks an item complete and checks progress on a phone.*

| | |
|---|---|
| ![Student home page](images/student-home.png) *Student home: the current week’s announcements, lessons and quizzes* | ![Lesson viewer](images/lesson.png) *Reading a lesson* |
| ![Lesson editor](images/lesson-editor.png) *Lesson editor: text, PDF and video sections in any order* | ![Quiz builder](images/quiz-builder.png) *Quiz builder* |
| ![Gradebook](images/gradebook.png) *Instructor gradebook with grade adjustments* | ![My progress](images/progress.png) *A student’s grades and progress* |
| ![People and access](images/admin-people.png) *Admin: people and their access* | ![Invite dialog](images/invite.png) *Inviting someone and choosing their modules* |

![Three phone screens in dark mode](images/phone-screens.png)
*Phone, dark mode: Home, Completed and My progress*

## Acknowledgments

Thanks to Cyrille Gindreau and the Doña Ana Soil and Water Conservation District for sponsoring this project, and to Dr. Shiva Darian, our faculty advisor.
