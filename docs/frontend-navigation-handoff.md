# Course navigation, quiz attempts, and learning materials

This covers course navigation, quiz attempts, and learning materials. Lessons are
saved through the backend lessons API with files in S3; see [S3 setup](s3-setup.md)
for the bucket.

## Implemented frontend behavior

- Query-string routes identify module, page, quiz builder, student quiz, and preview.
  Browser Back/Forward and refresh restore course locations without Netlify rewrites.
- Quiz cards and instructor previews open in the same tab. The old popup launch
  token and `window.open` handoff are removed.
- Quiz answers are saved in sessionStorage per account, quiz, and preview mode.
  Drafts are restored only when the question definition still matches. A successful
  submission or explicit sign-out clears drafts. Preview never submits a grade.
- The shared API client handles errors and emits `session-expired` on HTTP 401.
  HTTP 403 remains a permission error and does not sign out the user.
- Demo role selection survives refresh for two hours. Real prototype identities
  are deliberately not restored as authenticated sessions from browser storage:
  refreshing a real-account page requires sign-in again, keeping the destination.
- Each quiz is taken once (retakes were removed). Demo quizzes enforce this locally;
  the API enforces it for signed-in students, including simultaneous submissions.
- Demo PDF/MP4/WebM files and metadata use IndexedDB. They survive refresh and
  sign-out on the same browser and are not shared or official course records.
  Demo quizzes also persist across sign-out so teacher/student flows can be tested.
- Lessons have text, PDF, and video sections, each video with its own transcript.
  Sections can be added, moved, or removed. The editor checks file type and size
  (PDFs up to 100 MB, videos up to 500 MB) before uploading. Live uploads show
  progress and errors; a failed save can be retried without choosing the file again.

## Backend handoff: authentication

The current backend uses `X-User-Id`, which is a prototype identifier, not a secure
session. Replace the shared request-header function and login flow when the team's
authentication implementation is integrated. Add a session endpoint (or the chosen
provider's supported session check), loading state, and automatic restoration from
that validated response. Return 401 for expired sessions and 403 for denied access.
Never put authentication tokens in page URLs. The current frontend does not implement
token refresh or claim that its demo-role expiry validates real sessions.

## Quiz policy (implemented)

- Each quiz allows exactly one attempt. `POST /api/quizzes/:id/attempts` returns 409
  for a second attempt; a per-student lock makes simultaneous submissions count once.
- `GET /api/quizzes/:id/attempts/me` supplies the student's attempt.
- Questions stay locked after a submission, and submitted attempts are never deleted.
- Agree with the sponsor whether the highest or latest score counts toward grades,
  and when correct answers are revealed. The frontend displays attempt history and
  the latest score; it does not choose an official grade aggregation policy.
- Consider existing quizzes/attempts when migrating to a default attempt limit.

## Lessons and files (implemented)

Signed-in instructors use these routes when `VITE_MATERIALS_API_ENABLED=true`
(set to `false` to fall back to the browser-only demo storage). All of them require
sign-in.

| Method | URL | Response |
| --- | --- | --- |
| POST | `/api/modules/:moduleId/files/upload` | PDF: `{ fileId, url, fields }`, a one-time S3 upload form. Video: `{ fileId, partSize, partUrls }`, one upload link per 10 MB part |
| POST | `/api/files/:fileId/complete` | file info, after the API checks the file is really in S3. Videos send `{ parts: [{ partNumber, etag }] }` |
| GET | `/api/modules/:moduleId/lessons` | `{ lessons }`, in module page order; file sections include a 4-hour signed `url` |
| POST | `/api/modules/:moduleId/lessons` | `{ lesson }` |
| PUT | `/api/lessons/:lessonId` | `{ lesson }` |
| DELETE | `/api/lessons/:lessonId` | 204, no body |

- **Uploads go straight from the browser to S3.** File bytes never pass through the
  API or Netlify. PDFs (up to 100 MB) use a one-time S3 POST form; S3 enforces the
  size and type. Videos (up to 500 MB) upload in 10 MB parts, and each part retries
  up to 3 times on its own. `/complete` joins the parts, then checks the file's real
  size and type and deletes it if they don't match what was requested.
- **Who can do what.** Only the module's instructors (and admins) can upload files
  and create, edit, or delete lessons. Enrolled students and other instructors see
  published lessons only.
- **Lesson body** (POST/PUT): `{ title, published, content }`. `content` is an ordered
  list of up to 50 sections: `{ type: "text", html }` (the server keeps only basic
  formatting tags), `{ type: "pdf", fileId }`, or `{ type: "video", fileId, transcript }`.
  Files must be uploaded to the same module and not used by another lesson.
- **A file belongs to one lesson.** Removing it from a lesson, or deleting the
  lesson, deletes it from S3. Uploads never saved into a lesson are deleted after a
  day by the `cleanup-files` scheduled function.
- **Lessons are module pages** (`pageType 'activity'`), so they follow the module's
  page order alongside announcements and quizzes, and student time on them is tracked
  as `content:<lessonId>`.

A lesson from the API looks like:

```json
{
  "lessonId": 42,
  "title": "Tree identification guide",
  "published": true,
  "order": 3,
  "content": [
    { "type": "text", "html": "<p>Read before the field walk.</p>" },
    { "type": "pdf", "fileId": 7, "fileName": "guide.pdf", "contentType": "application/pdf", "url": "<signed link>" },
    { "type": "video", "fileId": 8, "fileName": "walk.mp4", "contentType": "video/mp4", "transcript": "…", "url": "<signed link>" }
  ],
  "updatedAt": "2026-12-01T18:00:00.000Z"
}
```

The bucket is private. Files are opened through signed links, which last 4 hours
so a long video can be paused and resumed; reloading the lesson list gives fresh
links. Storage credentials stay on the server and never go in `VITE_` variables.

## Verification

Run `npm test`, `npm run lint`, and `npm run build` in `frontend`.

Manual browser checks performed: student same-tab quiz, answer restoration on
refresh, Back/Forward, keyboard submission, one attempt per quiz, and PDF demo
save/open after refresh. Lessons against a real S3 bucket: uploading a PDF and a
multi-part video, editing without re-uploading, publishing, the student view, and
removed files being deleted from S3.

Backend lesson tests (`backend/test/lessons.test.js`) use a fake S3, so they need no
AWS keys.

Still requires backend integration testing: secure session restore/expiry,
interrupted network retries, and production deployment configuration.
Video transcript validation and file constraints have frontend checks; test real
video playback, captions, mobile devices, and storage-quota failures before release.
