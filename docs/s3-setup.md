# S3 setup for lesson files

The LMS stores lesson PDFs and videos in a private Amazon S3 bucket. Postgres keeps
the lessons themselves and a record of each file (its name, type, size, module, and
which lesson uses it). This guide is for whoever sets up or maintains the AWS side.

## How files move

The bucket is private, and no file in it is ever public.

**Uploading a PDF** (up to 100 MB)

1. The browser asks the API for a one-time upload form.
2. The browser sends the file straight to S3 with that form. S3 itself rejects a file
   of the wrong type or size. The form expires after 10 minutes.

**Uploading a video** (up to 500 MB)

1. The browser asks the API to start an upload. It gets back one upload link for
   each 10 MB part of the video. The links last 1 hour.
2. The browser sends each part straight to S3. Each part gets up to 3 tries, so a
   dropped connection only re-sends that part, not the whole video.

**Finishing either upload.** The browser tells the API the upload is done. For a
video, the API asks S3 to join the parts into one file. Then the API checks the
file's real size and type in S3, and deletes it if they don't match what was
requested.

File contents never pass through the API or Netlify.

**Viewing.** When the lesson list loads, the API gives each file a signed link that
lasts 4 hours, long enough to pause and seek in a long video. Reloading the lesson
list gives fresh links.

**Deleting.** Removing a file from a lesson, or deleting the lesson, deletes the file
from S3.

## 1. Create the bucket

1. In the AWS console, open **S3 → Create bucket**.
2. Choose a region. The `S3_REGION` setting (section 5) must match it.
3. Leave **Block all public access** turned **on**.
4. Versioning isn't needed.

The app stores files under `materials/<moduleId>/<random id>`. Keys are never built
from the teacher's file name.

## 2. CORS

CORS tells the browser which websites may send files to the bucket directly. Open
the bucket's **Permissions → Cross-origin resource sharing (CORS)** and paste:

```json
[
  {
    "AllowedOrigins": [
      "http://localhost:5173",
      "https://YOUR-SITE.netlify.app",
      "https://*--YOUR-SITE.netlify.app"
    ],
    "AllowedMethods": ["POST", "PUT"],
    "AllowedHeaders": ["content-type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }
]
```

- **`AllowedOrigins`**: local development, the production site, and Netlify deploy
  previews. Never use `"*"` on its own, which would let any website use the bucket's
  CORS permission. **If the site gets a custom domain, add it here.** Otherwise
  uploads fail with a CORS error while the rest of the site keeps working.
- **`AllowedMethods`**: `POST` is for PDF uploads, and `PUT` is for video parts.
  Viewing a file is an ordinary link, so it doesn't need CORS.
- **`ExposeHeaders`**: the browser needs each video part's `ETag` to finish the
  upload. Without this, every video upload fails on its first part, while PDFs
  still work.
- **`MaxAgeSeconds`**: how long the browser may remember this answer before asking
  again.

## 3. IAM user and policy

Create an IAM user used only by the app, give it an access key, and attach only this
policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:PutObject",
        "s3:GetObject",
        "s3:DeleteObject",
        "s3:AbortMultipartUpload"
      ],
      "Resource": "arn:aws:s3:::YOUR-BUCKET-NAME/materials/*"
    }
  ]
}
```

- `s3:PutObject` covers PDF uploads, and starting, sending parts of, and finishing a
  video upload.
- `s3:AbortMultipartUpload` lets the app cancel an unfinished video upload.
- The policy needs no request conditions.
- There is deliberately no `s3:ListBucket`. Without it, S3 reports a missing file as
  `403` instead of `404`. The app treats both as "the file isn't there".

## 4. Lifecycle rule for unfinished video uploads

Open the bucket's **Management → Create lifecycle rule**:

- **Name:** `abort-incomplete-uploads`
- **Scope:** limit to the prefix `materials/`
- **Action:** *Delete expired object delete markers or incomplete multipart
  uploads*, then check **Delete incomplete multipart uploads** after **1** day

Parts of a video that never finished uploading aren't files yet, so the app's own
cleanup (section 7) can't see them. S3 still stores them, and charges for them,
until this rule removes them.

## 5. Environment variables

| Variable | Value |
| --- | --- |
| `S3_REGION` | The bucket's region, for example `us-east-2` |
| `S3_BUCKET` | The bucket name |
| `S3_ACCESS_KEY_ID` | The IAM user's access key ID (secret) |
| `S3_SECRET_ACCESS_KEY` | The IAM user's secret access key (secret) |

- These are named `S3_*` instead of the usual `AWS_*` because Netlify reserves
  `AWS_*` names for its own use in Functions.
- **Locally:** put them in `backend/.env`, which git ignores.
  `backend/.env.example` shows the names with placeholder values.
- **On Netlify:** add them under **Project configuration → Environment variables**,
  marked as secret.
- **Never** put these in a `VITE_` variable. Those are built into the public website
  code that anyone can read.
- If one is missing, only file features fail, with an error like
  `S3_BUCKET not set. Add to backend/.env`. The rest of the API keeps working.
- The backend tests replace S3 with a fake, so they don't need these settings.

## 6. Limits and where they live

| Limit | Value |
| --- | --- |
| PDF size | 100 MB |
| Video size | 500 MB |
| Video part size | 10 MB (S3's minimum is 5 MB for every part but the last) |
| PDF upload form | expires after 10 minutes |
| Video part links | expire after 1 hour |
| View links | expire after 4 hours |
| Allowed types | PDF, MP4, WebM |

Changing a size limit means changing all four of these together:

- `backend/src/storage/s3.js`: `MAX_PDF_BYTES`, `MAX_VIDEO_BYTES`
- `backend/src/routes/lessons.js`: `validateUpload`
- `netlify/database/migrations/014_module_lessons.sql`: the `lessonfiles_size_limit`
  check. A database that has already run 014 needs a new migration instead of an
  edit to this file.
- `frontend/src/materials/service.js`: `MAX_PDF_BYTES`, `MAX_VIDEO_BYTES`

The link lifetimes are in `backend/src/storage/s3.js`.

## 7. Cleanup of abandoned uploads

A file can be uploaded and then never saved into a lesson, for example if the
teacher closes the tab or the save fails. The `cleanup-files` scheduled function
(`backend/netlify/functions/cleanup-files.js`) runs daily and deletes these after
one day, both the database record and the file in S3.

Netlify only runs scheduled functions on the **published production deploy**. They
don't run locally or on deploy previews.

Unfinished video parts are handled by the lifecycle rule in section 4.

## 8. Rotating the access key

Rotate the key on a schedule, and right away if it is ever shown in a screenshot,
chat, or commit.

1. In IAM, create a second access key for the app's user.
2. Update `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` in Netlify (and in your own
   `backend/.env`).
3. Redeploy, since Functions read environment variables when they're deployed.
4. Check that uploading and opening a file still work.
5. Deactivate the old key, then delete it.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| A CORS error in the browser console when uploading, while the rest of the site works | The site's address isn't in the CORS `AllowedOrigins` |
| Video uploads fail almost immediately, while PDF uploads work | `ETag` is missing from the CORS `ExposeHeaders`, or `PUT` from `AllowedMethods` |
| `SignatureDoesNotMatch` (403) on a video part upload | The `requestChecksumCalculation: "WHEN_REQUIRED"` setting in `s3.js` is missing |
| "The upload didn't finish" (409) | The file or a part never reached S3, or its size didn't match what was requested |
| `S3_… not set. Add to backend/.env` | That environment variable is missing |
| A video stops playing after being paused for hours | Its 4-hour link expired; reload the page |