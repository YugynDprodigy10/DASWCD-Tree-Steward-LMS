# Course navigation, quiz attempts, and learning materials

This change extends the existing frontend with implemented backend routes,
database migrations, production authentication, or S3 provisioning.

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
- Material forms validate type, nonzero size and the 100 MB limit. Lessons have text, PDF
  and video sections, each video with its own transcript. Live uploads include progress,
  errors, and retry without reselecting the file. Existing materials can be edited or
  have their file replaced.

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

## Backend handoff: shared files

The frontend adapter is disabled by default. Do not enable
`VITE_MATERIALS_API_ENABLED=true` until these proposed endpoints exist and are tested:

| Method | URL | Response |
| --- | --- | --- |
| POST | `/api/modules/:moduleId/files/upload` | `{ fileId, url, fields }`: a one-time S3 upload form |
| POST | `/api/files/:fileId/complete` | file info, after the API checks the file is really in S3 |
| GET | `/api/modules/:moduleId/lessons` | `{ lessons }`: file sections include a 15-minute signed `url` |
| POST | `/api/modules/:moduleId/lessons` | `{ lesson }` |
| PUT | `/api/lessons/:lessonId` | `{ lesson }` |
| DELETE | `/api/lessons/:lessonId` | 204, no body |

POST/PATCH accept multipart form data: `metadata` is JSON containing `title`,
`description`, `transcript`, and `published`; `file` contains the binary upload.
PATCH may omit `file` to retain it. Save file and metadata together; return success
only once durable storage is confirmed. Consider an idempotency key before enabling
automatic retries: a timeout can occur after a successful server save.

`Material` uses the existing card model:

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

The server must validate file content/type/size, authorize uploads and edits,
filter unpublished files from student lists, and protect downloads. Native links
and video elements cannot send the prototype `X-User-Id` header: use an authenticated
cookie-based download route or short-lived signed URLs. For signed URLs, define
renewal when an open video/link expires. Never expose storage credentials in Vite.
This adapter uses multipart-to-backend uploads; change only this adapter if the team
chooses presigned direct-to-storage uploads instead.

## Verification

Run `npm test`, `npm run lint`, and `npm run build` in `frontend`.

Manual browser checks performed: student same-tab quiz, answer restoration on
refresh, Back/Forward, keyboard submission, one attempt per quiz, and PDF demo
save/open after refresh.

Still requires backend integration testing: secure session restore/expiry, interrupted network retries, and production deployment configuration.
Video transcript validation and file constraints have frontend checks; test real
video playback, captions, mobile devices, and storage-quota failures before release.
