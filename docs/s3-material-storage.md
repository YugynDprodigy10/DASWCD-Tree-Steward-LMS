# Private S3 storage for lesson videos and PDFs

The app keeps lesson text and metadata in Netlify Database (Postgres) and stores
the actual PDF/video bytes in a private Amazon S3 bucket. The browser receives a
short-lived upload URL from the API and sends the file directly to S3. The API
checks that the signed-in instructor is assigned to the module, checks the saved
object's type and size, and provides short-lived playback/download URLs to
authorized users.

## One-time AWS setup

1. Create an S3 bucket in a region convenient for the team. Keep **Block all
   public access** enabled. Leave Object Ownership set to bucket owner enforced;
   do not make the bucket or its objects public.
2. Use S3's default server-side encryption (SSE-S3) or enable SSE-KMS if the
   project has a managed key policy. Keep bucket versioning enabled if you want
   an easy recovery path for replaced lesson files.
3. Add this bucket CORS policy as described in [AWS's S3 CORS guide](https://docs.aws.amazon.com/AmazonS3/latest/userguide/enabling-cors-examples.html). Replace `elegant-fox-d4ee0f.netlify.app` with
   the actual production site domain if it changes. The wildcard covers Netlify
   deploy-preview domains; remove it if previews should not upload files.

```json
[
  {
    "AllowedHeaders": ["Content-Type", "x-amz-*"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedOrigins": [
      "https://elegant-fox-d4ee0f.netlify.app",
      "https://*.netlify.app",
      "http://localhost:5173"
    ],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }
]
```

4. Create an IAM identity for the Netlify API with only these object actions
   scoped to this bucket's `modules/*/materials/*` path. Replace `YOUR-BUCKET`
   with the bucket name and attach this policy to that IAM identity:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::YOUR-BUCKET/modules/*/materials/*"
    }
  ]
}
```

   The API does not need bucket listing or public-access permissions. Keep the
   access key and secret private.
5. In Netlify, open **Project configuration → Environment variables** and set
   `AWS_REGION`, `S3_MATERIALS_BUCKET`, `AWS_ACCESS_KEY_ID`, and
   `AWS_SECRET_ACCESS_KEY` for Production and Deploy Previews. Set
   `VITE_MATERIALS_API_ENABLED=true` (it is enabled by default; set it to
   `false` only to disable shared materials). Never use a `VITE_` prefix on AWS
   credentials.
6. Trigger a new deploy after saving the environment variables. The repository
   migration creates the Postgres lesson table during deployment. Check the
   Netlify Function log if the API reports missing S3 configuration or access.

## Upload and access rules

- Supported uploads: MP4 and WebM videos up to 500 MB; PDFs up to 100 MB.
- Files upload from the browser directly to S3. The Netlify Function signs the
  request and checks the uploaded object's size and MIME type before saving the
  lesson. The app does not store AWS credentials in the frontend.
- Instructors can manage only modules assigned to them; administrators can
  manage any module. Students must be enrolled, and can only access published
  materials.
- Upload URLs expire after 15 minutes. Playback/download URLs expire after one
  hour. Removing a video or PDF section while editing a lesson also removes its
  S3 object after the lesson update succeeds.

For larger videos that need resumable uploads, a future improvement is S3
multipart upload. This first version uses one direct S3 PUT per file, so a failed
upload should be retried from the lesson editor. If an upload completes but the
lesson save is cancelled or fails, that unreferenced S3 object may remain; a
periodic cleanup rule for unreferenced uploads can be added later.
