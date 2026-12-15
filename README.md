# Steward Tree — A mobile-friendly learning site for the Tree Steward program

Steward Tree is a learning management system for the Doña Ana Soil and Water Conservation District’s 12-week course. Volunteer instructors can update the weeks they teach from a phone or computer, and the district can keep lessons about local trees, soil, and water in one place.

**[Open the live site](https://elegant-fox-d4ee0f.netlify.app/)** · [Run it locally](#getting-started)

## What you can do

- **Students** read lessons with text, PDFs, and videos, take quizzes, and track their grades and progress.
- **Instructors** create and publish lessons and quizzes, post announcements, and review grades for the modules they teach.
- **Administrators** invite people, assign roles and modules, choose when modules are visible, and review course progress.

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

## Team and credits

Clayton Ochs, Mario Saenz, Eugene Taabazuing, and Uziah Wilson built Steward Tree in four sprints from September 30 to December 9, 2026, for New Mexico State University’s CSCI 4980 Senior Project.

Thanks to Cyrille Gindreau and the Doña Ana Soil and Water Conservation District for sponsoring the project, and to Dr. Shiva Darian for advising the team.

[Project report and individual contributions](docs/project-report.md)
