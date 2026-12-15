# Steward Tree — A mobile-friendly learning site for the Tree Steward program

Steward Tree is a learning management system for the Doña Ana Soil and Water Conservation District’s 12-week course. Volunteer instructors can update the weeks they teach from a phone or computer, and the district can keep lessons about local trees, soil, and water in one place.

**[Open the live site](https://elegant-fox-d4ee0f.netlify.app/)** · [Run it locally](#getting-started)

## What you can do

- **Students** read lessons with text, PDFs, and videos, take automatically graded quizzes, mark lessons and announcements complete, and see their grades and progress.
- **Instructors** create, preview, and publish lessons and quizzes in the modules they teach. They can post announcements, reorder course content, review class activity, and adjust grades.
- **Administrators** invite people by email, assign roles and modules, control when modules are visible, archive or restore modules, and review grades and activity across the course.
- **On phones and computers**, users can switch between light and dark mode. The phone layout keeps course navigation at the bottom of the screen.

## See it in action

![A student opens a lesson, takes a Tree ID quiz, and sees their score](docs/images/student-quiz.gif)

*A student opens a weekly lesson, takes the Tree ID quiz, and sees their score.*

| Instructor lesson editor | Student view on a phone |
| --- | --- |
| ![An instructor arranges text and a PDF in the lesson editor](docs/images/lesson-editor.png) | ![The Home, Completed, and My progress tabs on a phone in dark mode](docs/images/phone-screens.png) |
| Instructors put lesson sections in the order students should read or watch them. | Students can find weekly materials and track their progress from their phones. |

[More screenshots and GIFs](docs/project-report.md#interface-gallery)

## Getting started

Sign in to the [live site](https://elegant-fox-d4ee0f.netlify.app/) with an invited account. To try all three roles with test accounts, start Docker Desktop and run this from the repository root:

```sh
docker compose up --build
```

Open [localhost:5173](http://localhost:5173) and choose **Test student**, **Test instructor**, or **Test administrator**. See the [developer guide](docs/development.md) for setup and testing.

## Architecture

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

The API checks each user’s role and module access. GitHub Actions runs tests on pull requests, and Netlify publishes successful builds from `main`.

## Team and credits

Built in four sprints from September 30 to December 9, 2026, for New Mexico State University’s CSCI 4980 Senior Project.

| Team member | Main contributions |
| --- | --- |
| Clayton Ochs | PostgreSQL schema and migrations, Auth0 sign-in, admin access, activity tracking, and usability testing |
| Mario Saenz | Express API, quiz scoring and gradebook, enrollment and permissions, Docker and CI, dark mode, and browser and load testing |
| Eugene Taabazuing | Student and instructor layouts, quiz and lesson editors, course navigation, admin module management, and Netlify deployment |
| Uziah Wilson | Lessons API, S3 uploads for PDFs and videos, Lighthouse checks, and repository setup |

Thanks to Cyrille Gindreau and the Doña Ana Soil and Water Conservation District for sponsoring the project, and to Dr. Shiva Darian for advising the team.

[Project report](docs/project-report.md)
