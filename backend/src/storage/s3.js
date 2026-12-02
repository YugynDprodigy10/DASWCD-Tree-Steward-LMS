import {
  S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand,
  CreateMultipartUploadCommand, UploadPartCommand, CompleteMultipartUploadCommand, AbortMultipartUploadCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";

// largest uploads allowed. must match the lessonfiles_size_limit check in 014_module_lessons.sql,
// validateUpload in lessons.js, and the frontend limits in materials/service.js
export const MAX_PDF_BYTES = 100 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;

// videos upload in parts of this size (S3's minimum is 5 MB for every part but the last),
// so a dropped connection only re-sends one part. 500 MB is at most 50 parts
export const PART_BYTES = 10 * 1024 * 1024;

const VIEW_LINK_SECONDS = 4 * 60 * 60; // signed links for viewing; long enough to pause and seek a long video
const PART_LINK_SECONDS = 60 * 60;     // links for uploading video parts; covers a slow 500 MB upload

// due to netlify reserving AWS_* variables for its functions, this module uses S3_* names and passes
// credentials to the sdk explicitly 
let client;

// creates s3 client on first use. missing s3 setting only breaks file
// features instead of crashing the entire api at start
function getClient(){
  if (!client){
    client = new S3Client({
      region: requiredEnv("S3_REGION"),
      credentials: {
        accessKeyId: requiredEnv("S3_ACCESS_KEY_ID"),
        secretAccessKey: requiredEnv("S3_SECRET_ACCESS_KEY"),
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
    });
  }
  return client;
}

// reads required setting from env or throws a clear setup error naming it
function requiredEnv(name) {
    const value = process.env[name]?.trim();
    if (!value) {
        throw new Error(`${name} not set. Add to backend/.env`);
    }
    return value;
}

// true when every S3 setting is present, so routes can answer with a clear
// "not set up" message instead of a generic server error
export function storageConfigured() {
  return ["S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]
    .every((name) => Boolean(process.env[name]?.trim()));
}

export const storage = {
  async putFile(key, body, contentType) {
    await getClient().send(new PutObjectCommand({
      Bucket: requiredEnv("S3_BUCKET"),
      Key: key,
      Body: body,
      ContentType: contentType,
    }));
  },

  async deleteFile(key) {
    // deletes object at key
    await getClient().send(new DeleteObjectCommand({
        Bucket: requiredEnv("S3_BUCKET"),
        Key: key,
    }));
  },

  async signedUrl(key, fileName) {
    // returns a temp link (4 hours) that lets browser open private file
    // signing is local with no aws call. links regenerated each time materials are listed
    const command = new GetObjectCommand({
        Bucket: requiredEnv("S3_BUCKET"),
        Key: key,
        ResponseContentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    });
    return getSignedUrl(getClient(), command, {expiresIn: VIEW_LINK_SECONDS});
  },

  async uploadForm(key, contentType) {
    // allows one upload to this key. s3 enforces size, type and 10 minute limits and the file must be the last field
    // pdfs only: allows one upload to this key
    return createPresignedPost(getClient(), {
      Bucket: requiredEnv("S3_BUCKET"),
      Key: key,
      Fields: { "Content-Type": contentType },
      Conditions: [
        ["content-length-range", 1, MAX_PDF_BYTES],
        ["eq", "$Content-Type", contentType],
      ],
      Expires: 600,
    });
  },

  async fileInfo(key){
    try{
      const result = await getClient().send(new HeadObjectCommand({
        Bucket: requiredEnv("S3_BUCKET"),
        Key: key,
      }));
      return {
        size: result.ContentLength,
        contentType: result.ContentType,
      };
    } catch (err) {
        const status = err.$metadata?.httpStatusCode;
        // without s3:ListBucket, s3 reports missing object as 403 rather than 404
        if (status === 403 || status === 404) return null;
        throw err;
    }
  },

  // starts a multipart upload for a video and returns S3's id for it.
  // the object doesn't exist until completeMultipart succeeds
  async startMultipart(key, contentType) {
    const result = await getClient().send(new CreateMultipartUploadCommand({
      Bucket: requiredEnv("S3_BUCKET"),
      Key: key,
      ContentType: contentType,
    }));
    return result.UploadId;
  },

  // one presigned PUT link per part, in order (part numbers start at 1).
  // signing is local, no aws call
  async partUrls(key, uploadId, partCount) {
    const urls = [];
    for (let partNumber = 1; partNumber <= partCount; partNumber++) {
      urls.push(await getSignedUrl(getClient(), new UploadPartCommand({
        Bucket: requiredEnv("S3_BUCKET"),
        Key: key,
        UploadId: uploadId,
        PartNumber: partNumber,
      }), { expiresIn: PART_LINK_SECONDS }));
    }
    return urls;
  },

  // joins the uploaded parts into one object. parts is [{ partNumber, etag }] from the browser
  async completeMultipart(key, uploadId, parts) {
    await getClient().send(new CompleteMultipartUploadCommand({
      Bucket: requiredEnv("S3_BUCKET"),
      Key: key,
      UploadId: uploadId,
      MultipartUpload: {
        Parts: parts.map((part) => ({ PartNumber: part.partNumber, ETag: part.etag })),
      },
    }));
  },

  // throws away an unfinished upload and its parts. the bucket's lifecycle rule
  // also does this after a day, for uploads nobody cancels
  async abortMultipart(key, uploadId) {
    await getClient().send(new AbortMultipartUploadCommand({
      Bucket: requiredEnv("S3_BUCKET"),
      Key: key,
      UploadId: uploadId,
    }));
  },
};