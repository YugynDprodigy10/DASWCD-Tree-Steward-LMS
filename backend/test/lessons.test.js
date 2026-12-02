// Lesson and lesson-file tests. They use the shared sign-in fixtures in test-support and the
// real local database, but S3 is replaced with fakes (mock.method on the storage object),
// so they never touch the real bucket and need no AWS keys.
import { test, before, after, mock } from "node:test";
import assert from "node:assert/strict";
import { createAuthTestContext } from "../test-support/authTestContext.js";
import { storage, MAX_PDF_BYTES, MAX_VIDEO_BYTES, PART_BYTES } from "../src/storage/s3.js";
import { deleteAbandonedFiles } from "../src/storage/cleanupFiles.js";
import { randomUUID } from "node:crypto";

const context = createAuthTestContext("lessontest");
const { api, pool, users } = context;
let moduleId;
let otherModuleId; // a second module, taught by otherTeacher, for cross-module checks

// The fake bucket. A test "uploads" a file by putting its key here, the way the browser
// would POST it to S3. deletedKeys records every key the routes asked S3 to delete.
const bucket = new Map(); // key -> { size, contentType }

// unfinished video uploads: uploadId -> { key, contentType, size }. size stays 0 until a test
// pretends the browser sent the parts; completing joins them into an object in the fake bucket
const multipart = new Map();

const deletedKeys = [];

// the routes refuse uploads unless every S3 setting is present. the fakes below never
// use them, so placeholder values are enough (and the real values are put back after)
const S3_SETTINGS = ["S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"];
const savedSettings = Object.fromEntries(S3_SETTINGS.map((name) => [name, process.env[name]]));

before(async () => {
  for (const name of S3_SETTINGS) process.env[name] = `test-${name.toLowerCase()}`;
  await context.setup();
  moduleId = context.moduleId;

  const other = await pool.query("INSERT INTO modules (name) VALUES ($1) RETURNING moduleID", [`${context.tag}-other`]);
  otherModuleId = other.rows[0].moduleid;
  await pool.query("INSERT INTO moduleTeachers (moduleID, userID) VALUES ($1, $2)", [otherModuleId, users.otherTeacher]);

  mock.method(storage, "uploadForm", async (key, contentType) => ({
    url: "https://s3.test/bucket",
    fields: { key, "Content-Type": contentType },
  }));
  mock.method(storage, "fileInfo", async (key) => bucket.get(key) ?? null);
  mock.method(storage, "signedUrl", async (key) => `https://s3.test/${key}?signed`);
  mock.method(storage, "deleteFile", async (key) => {
    deletedKeys.push(key);
    bucket.delete(key);
  });
    mock.method(storage, "startMultipart", async (key, contentType) => {
    const uploadId = `upload-${randomUUID()}`;
    multipart.set(uploadId, { key, contentType, size: 0 });
    return uploadId;
  });
  mock.method(storage, "partUrls", async (key, uploadId, count) =>
    Array.from({ length: count }, (_, index) => `https://s3.test/${key}?part=${index + 1}`));
  mock.method(storage, "completeMultipart", async (key, uploadId) => {
    const upload = multipart.get(uploadId);
    // like S3: an unknown upload (already finished, or never started) or missing parts is an error
    if (!upload || !upload.size) throw new Error("NoSuchUpload");
    bucket.set(key, { size: upload.size, contentType: upload.contentType });
    multipart.delete(uploadId);
  });
});

after(async () => {
  mock.restoreAll();
  for (const [name, value] of Object.entries(savedSettings)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  await pool.query("DELETE FROM lessonFiles WHERE moduleID = $1", [otherModuleId]);
    // lessons point at modulePages, so: files → lessons → pages
  await pool.query(
    "DELETE FROM moduleLessons WHERE lessonID IN (SELECT modulePageID FROM modulePages WHERE moduleID = $1)",
    [otherModuleId],
  );
  await pool.query("DELETE FROM modulePages WHERE moduleID = $1", [otherModuleId]);
  await pool.query("DELETE FROM moduleTeachers WHERE moduleID = $1", [otherModuleId]);
  await pool.query("DELETE FROM modules WHERE moduleID = $1", [otherModuleId]);
  await context.cleanup();
});

const pdf = (overrides = {}) => ({ fileName: "notes.pdf", contentType: "application/pdf", sizeBytes: 1234, ...overrides });
const video = (overrides = {}) => ({ fileName: "planting.mp4", contentType: "video/mp4", sizeBytes: 25 * 1024 * 1024, ...overrides });

// the browser's video flow: get part links, "send" every part, then complete with the ETags
async function uploadVideo(as = "teacher", file = video(), module = moduleId) {
  const started = await api(`/modules/${module}/files/upload`, { as, method: "POST", body: file });
  assert.equal(started.status, 201, JSON.stringify(started.body));
  const { fileId, partUrls } = started.body;
  const row = await fileRow(fileId);
  multipart.get(row.uploadid).size = file.sizeBytes;
  const parts = partUrls.map((_, index) => ({ partNumber: index + 1, etag: `"etag-${index + 1}"` }));
  const done = await api(`/files/${fileId}/complete`, { as, method: "POST", body: { parts } });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  return { fileId, key: row.s3key };
}

// asks for an upload form (6b) without uploading anything yet
async function requestForm(as, file = pdf(), module = moduleId) {
  const form = await api(`/modules/${module}/files/upload`, { as, method: "POST", body: file });
  assert.equal(form.status, 201, JSON.stringify(form.body));
  return { fileId: form.body.fileId, key: form.body.fields.key };
}

// the whole browser flow: get a form, "upload" to the fake bucket, then complete (6c)
async function uploadFile(as = "teacher", file = pdf(), module = moduleId) {
  if (file.contentType.startsWith("video/")) return uploadVideo(as, file, module);
  const { fileId, key } = await requestForm(as, file, module);
  bucket.set(key, { size: file.sizeBytes, contentType: file.contentType });
  const done = await api(`/files/${fileId}/complete`, { as, method: "POST" });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  return { fileId, key };
}

async function createLesson(body, as = "teacher") {
  return api(`/modules/${moduleId}/lessons`, { as, method: "POST", body });
}

async function fileRow(fileId) {
  const result = await pool.query("SELECT lessonID, uploaded, s3Key, uploadID FROM lessonFiles WHERE fileID = $1", [fileId]);
  return result.rows[0] ?? null;
}

test("lesson and file routes require sign-in", async () => {
  assert.equal((await api(`/modules/${moduleId}/lessons`)).status, 401);
  assert.equal((await api(`/modules/${moduleId}/files/upload`, { method: "POST" })).status, 401);
  assert.equal((await api("/files/1/complete", { method: "POST" })).status, 401);
  assert.equal((await api("/lessons/1", { method: "DELETE" })).status, 401);
});

test("only the module's instructors can get an upload form, and requests are checked", async () => {
  const path = `/modules/${moduleId}/files/upload`;
  assert.equal((await api(path, { as: "student", method: "POST", body: pdf() })).status, 403);
  assert.equal((await api(path, { as: "otherTeacher", method: "POST", body: pdf() })).status, 403);

  for (const bad of [
    pdf({ contentType: "image/png" }),
    pdf({ sizeBytes: MAX_PDF_BYTES + 1 }),
    pdf({ sizeBytes: 0 }),
    pdf({ sizeBytes: undefined }),
    pdf({ fileName: "   " }),
    pdf({ sizeBytes: 200 * 1024 * 1024 }), // too big for a pdf, even though videos can be
    video({ sizeBytes: MAX_VIDEO_BYTES + 1 }),
  ]) {
    assert.equal((await api(path, { as: "teacher", method: "POST", body: bad })).status, 400, JSON.stringify(bad));
  }

  // admins pass the permission check for any id, so a missing module must still be a 404
  const missing = await api("/modules/999999999/files/upload", { as: "admin", method: "POST", body: pdf() });
  assert.equal(missing.status, 404);

  const form = await api(path, { as: "teacher", method: "POST", body: pdf({ fileName: "Soil Guide.pdf" }) });
  assert.equal(form.status, 201);
  assert.ok(Number.isInteger(form.body.fileId));
  assert.ok(form.body.url);
  // keys are random, never built from the teacher's file name
  assert.match(form.body.fields.key, new RegExp(`^materials/${moduleId}/[0-9a-f-]{36}$`));
  assert.equal((await fileRow(form.body.fileId)).uploaded, false);
});

test("completing an upload checks S3, deletes mismatches, and is safe to repeat", async () => {
  const notYet = await requestForm("teacher");
  const missing = await api(`/files/${notYet.fileId}/complete`, { as: "teacher", method: "POST" });
  assert.equal(missing.status, 409, "nothing in S3 yet");

  const wrong = await requestForm("teacher");
  bucket.set(wrong.key, { size: 999, contentType: "application/pdf" });
  const mismatch = await api(`/files/${wrong.fileId}/complete`, { as: "teacher", method: "POST" });
  assert.equal(mismatch.status, 409);
  assert.ok(deletedKeys.includes(wrong.key), "a file that doesn't match what was promised is deleted");
  assert.equal((await fileRow(wrong.fileId)).uploaded, false);

  const good = await requestForm("teacher");
  bucket.set(good.key, { size: 1234, contentType: "application/pdf" });
  assert.equal((await api(`/files/${good.fileId}/complete`, { as: "student", method: "POST" })).status, 403);
  const done = await api(`/files/${good.fileId}/complete`, { as: "teacher", method: "POST" });
  assert.equal(done.status, 200);
  assert.deepEqual(done.body, { fileId: good.fileId, fileName: "notes.pdf", contentType: "application/pdf", sizeBytes: 1234 });
  assert.equal((await fileRow(good.fileId)).uploaded, true);

  const again = await api(`/files/${good.fileId}/complete`, { as: "teacher", method: "POST" });
  assert.equal(again.status, 200);
  assert.equal((await api("/files/999999999/complete", { as: "teacher", method: "POST" })).status, 404);
});

test("videos upload in parts: complete checks the parts, joins them, and is safe to retry", async () => {
  const size = 25 * 1024 * 1024; // 3 parts: 10 + 10 + 5 MB
  const started = await api(`/modules/${moduleId}/files/upload`, { as: "teacher", method: "POST", body: video({ sizeBytes: size }) });
  assert.equal(started.status, 201);
  assert.equal(started.body.partSize, PART_BYTES);
  assert.equal(started.body.partUrls.length, 3);
  assert.equal(started.body.url, undefined, "videos get part links, not a POST form");

  const { fileId } = started.body;
  const row = await fileRow(fileId);
  assert.ok(row.uploadid, "the upload id is kept until the video is complete");
  const complete = (parts) => api(`/files/${fileId}/complete`, { as: "teacher", method: "POST", body: { parts } });
  const parts = [1, 2, 3].map((partNumber) => ({ partNumber, etag: `"etag-${partNumber}"` }));

  assert.equal((await complete(undefined)).status, 400, "no parts");
  assert.equal((await complete(parts.slice(0, 2))).status, 400, "a part is missing");
  assert.equal((await complete([parts[1], parts[0], parts[2]])).status, 400, "parts out of order");
  assert.equal((await complete(parts)).status, 409, "the browser never sent the parts");

  multipart.get(row.uploadid).size = size;
  const done = await complete(parts);
  assert.equal(done.status, 200);
  const finished = await fileRow(fileId);
  assert.equal(finished.uploaded, true);
  assert.equal(finished.uploadid, null);

  // the first complete worked but its response was lost: S3 no longer knows the upload,
  // yet the file is there, so a retry still succeeds
  const retry = await uploadVideoStartedOnly();
  await storage.completeMultipart(retry.key, retry.uploadid); // S3 finishes it...
  const again = await api(`/files/${retry.fileId}/complete`, { as: "teacher", method: "POST", body: { parts: [{ partNumber: 1, etag: '"etag-1"' }] } });
  assert.equal(again.status, 200, "...and the retried complete still succeeds");

  async function uploadVideoStartedOnly() {
    const small = video({ sizeBytes: 1000 });
    const res = await api(`/modules/${moduleId}/files/upload`, { as: "teacher", method: "POST", body: small });
    const r = await fileRow(res.body.fileId);
    multipart.get(r.uploadid).size = small.sizeBytes;
    return { fileId: res.body.fileId, key: r.s3key, uploadid: r.uploadid };
  }
});

test("lessons are validated before anything is saved", async () => {
  assert.equal((await createLesson({ title: "  " })).status, 400);
  assert.equal((await createLesson({ title: "x".repeat(151) })).status, 400);
  assert.equal((await createLesson({ title: "A", content: [{ type: "quiz" }] })).status, 400);
  assert.equal((await createLesson({ title: "A", content: [{ type: "pdf", fileId: "abc" }] })).status, 400);
  const tooMany = Array.from({ length: 51 }, () => ({ type: "text", html: "" }));
  assert.equal((await createLesson({ title: "A", content: tooMany })).status, 400);
  assert.equal((await createLesson({ title: "A" }, "student")).status, 403);
});

test("teachers see drafts; students see only published lessons, with signed file links", async () => {
  const file = await uploadFile();
  const draft = await createLesson({
    title: "  Soil basics  ",
    content: [{ type: "text", html: "<p>Intro</p>" }, { type: "pdf", fileId: file.fileId }],
  });
  assert.equal(draft.status, 201, JSON.stringify(draft.body));
  assert.equal(draft.body.lesson.title, "Soil basics");
  assert.equal(draft.body.lesson.published, false, "lessons are drafts unless published is exactly true");
  assert.equal((await fileRow(file.fileId)).lessonid, draft.body.lesson.lessonId, "the file is claimed by the lesson");

  const studentView = await api(`/modules/${moduleId}/lessons`, { as: "student" });
  assert.equal(studentView.status, 200);
  assert.equal(studentView.body.lessons.length, 0);

  const teacherView = await api(`/modules/${moduleId}/lessons`, { as: "teacher" });
  const [listed] = teacherView.body.lessons;
  assert.equal(listed.title, "Soil basics");
  assert.deepEqual(listed.content[0], { type: "text", html: "<p>Intro</p>" });
  assert.equal(listed.content[1].fileName, "notes.pdf");
  assert.equal(listed.content[1].contentType, "application/pdf");
  assert.equal(listed.content[1].url, `https://s3.test/${file.key}?signed`);

  const video = await uploadFile("teacher", { fileName: "planting.mp4", contentType: "video/mp4", sizeBytes: 5000 });
  const published = await createLesson({
    title: "Planting",
    published: true,
    content: [{ type: "video", fileId: video.fileId, transcript: "Dig a hole." }],
  });
  assert.equal(published.status, 201);

  const nowStudent = await api(`/modules/${moduleId}/lessons`, { as: "student" });
  assert.deepEqual(nowStudent.body.lessons.map((lesson) => lesson.title), ["Planting"]);
  assert.equal(nowStudent.body.lessons[0].content[0].transcript, "Dig a hole.");
  assert.ok(nowStudent.body.lessons[0].content[0].url);

  // other instructors may view published content (same rule as quizzes); outsiders may not
  const other = await api(`/modules/${moduleId}/lessons`, { as: "otherTeacher" });
  assert.deepEqual(other.body.lessons.map((lesson) => lesson.title), ["Planting"]);
  assert.equal((await api(`/modules/${moduleId}/lessons`, { as: "outsider" })).status, 403);
});

test("lessons only accept this module's uploaded files that no other lesson uses", async () => {
  const used = await uploadFile();
  assert.equal((await createLesson({ title: "First", content: [{ type: "pdf", fileId: used.fileId }] })).status, 201);
  const reused = await createLesson({ title: "Second", content: [{ type: "pdf", fileId: used.fileId }] });
  assert.equal(reused.status, 400, "a file belongs to one lesson");

  const notUploaded = await requestForm("teacher");
  assert.equal((await createLesson({ title: "A", content: [{ type: "pdf", fileId: notUploaded.fileId }] })).status, 400);

  const foreign = await uploadFile("otherTeacher", pdf(), otherModuleId);
  assert.equal((await createLesson({ title: "A", content: [{ type: "pdf", fileId: foreign.fileId }] })).status, 400);
  assert.equal((await fileRow(foreign.fileId)).lessonid, null, "the other module's file is untouched");

  assert.equal((await createLesson({ title: "A", content: [{ type: "pdf", fileId: 999999999 }] })).status, 400);

  const twice = await uploadFile();
  const duplicate = await createLesson({
    title: "A",
    content: [{ type: "pdf", fileId: twice.fileId }, { type: "pdf", fileId: twice.fileId }],
  });
  assert.equal(duplicate.status, 400);
});

test("only checked fields are stored, so stray data like old links never reaches the database", async () => {
  const file = await uploadFile();
  const created = await createLesson({
    title: "Clean copy",
    content: [{ type: "pdf", fileId: file.fileId, url: "https://evil.example", fileName: "x" }],
  });
  assert.equal(created.status, 201);
  const stored = await pool.query("SELECT content FROM moduleLessons WHERE lessonID = $1", [created.body.lesson.lessonId]);
  assert.deepEqual(stored.rows[0].content, [{ type: "pdf", fileId: file.fileId }]);
});

test("lesson text is cleaned on the server, keeping only the allowed formatting tags", async () => {
  const created = await createLesson({
    title: "nasty input",
    content: [{ type: "text", html: '<p onclick="steal()">Hi<script>alert(1)</script></p><img src=x onerror="steal()"><h2>Heading</h2>'}],
  });
  assert.equal(created.status, 201);
  const stored = await pool.query("SELECT content FROM moduleLessons WHERE lessonID = $1", [created.body.lesson.lessonId]);
  assert.deepEqual(stored.rows[0].content, [{ type: "text", html: '<p>Hi</p><h2>Heading</h2>' }]);
});

test("cleanup removes day-old unattached uploads and leaves recent and saved files alone", async () => {
  const old = await uploadFile(); // uploaded but never saved into a lesson
  const recent = await uploadFile(); // also unattached, but uploaded just now
  const saved = await uploadFile(); // saved into a lesson below, so never cleaned

  const lesson = await createLesson({
    title: "Keeps its file",
    content: [{ type: "pdf", fileId: saved.fileId }]
  });
  assert.equal(lesson.status, 201);

  await pool.query("UPDATE lessonFiles SET createdAt = now() - interval '2 days' WHERE fileID = $1", [old.fileId]);
  await deleteAbandonedFiles();

  assert.equal(await fileRow(old.fileId), null);
  assert.ok(deletedKeys.includes(old.key));

  assert.ok(await fileRow(recent.fileId));
  assert.ok(await fileRow(saved.fileId));
});

test("editing keeps the lesson's files, claims new ones, and deletes removed ones from S3", async () => {
  const kept = await uploadFile();
  const removed = await uploadFile();
  const added = await uploadFile();
  const created = await createLesson({
    title: "Before",
    content: [{ type: "pdf", fileId: kept.fileId }, { type: "pdf", fileId: removed.fileId }],
  });
  const lessonId = created.body.lesson.lessonId;
  const path = `/lessons/${lessonId}`;
  const newVersion = {
    title: "After",
    published: true,
    content: [{ type: "pdf", fileId: kept.fileId }, { type: "pdf", fileId: added.fileId }],
  };

  assert.equal((await api(path, { as: "otherTeacher", method: "PUT", body: newVersion })).status, 403);
  assert.equal((await api(path, { as: "student", method: "PUT", body: newVersion })).status, 403);
  assert.equal((await api("/lessons/999999999", { as: "teacher", method: "PUT", body: newVersion })).status, 404);

  const edited = await api(path, { as: "teacher", method: "PUT", body: newVersion });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.equal(edited.body.lesson.title, "After");
  assert.equal(edited.body.lesson.published, true);

  assert.equal((await fileRow(kept.fileId)).lessonid, lessonId, "a file that stays in the lesson is still its own");
  assert.equal((await fileRow(added.fileId)).lessonid, lessonId, "a new file is claimed");
  assert.equal(await fileRow(removed.fileId), null, "a removed file's row is deleted");
  assert.ok(deletedKeys.includes(removed.key), "and it is deleted from S3");
  assert.ok(!deletedKeys.includes(kept.key));
});

test("deleting a lesson removes its files from S3 and the database", async () => {
  const file = await uploadFile();
  const created = await createLesson({ title: "Disposable", content: [{ type: "pdf", fileId: file.fileId }] });
  const lessonId = created.body.lesson.lessonId;

  assert.equal((await api(`/lessons/${lessonId}`, { as: "otherTeacher", method: "DELETE" })).status, 403);
  assert.equal((await api(`/lessons/${lessonId}`, { as: "student", method: "DELETE" })).status, 403);

  const deleted = await api(`/lessons/${lessonId}`, { as: "teacher", method: "DELETE" });
  assert.equal(deleted.status, 204);
  assert.ok(deletedKeys.includes(file.key));
  assert.equal(await fileRow(file.fileId), null);
  const lesson = await pool.query("SELECT 1 FROM moduleLessons WHERE lessonID = $1", [lessonId]);
  assert.equal(lesson.rowCount, 0);
  assert.equal((await api(`/lessons/${lessonId}`, { as: "teacher", method: "DELETE" })).status, 404);
});

// lessons are modulePages rows (pageType 'activity'), so they share the module's page order
// with announcements and quizzes, and the list follows that order rather than creation time
test("lessons get a place in the module's page order, and are listed in that order", async () => {
  const text = [{ type: "text", html: "<p>Hi</p>" }];
  const first = (await createLesson({ title: "Order A", content: text })).body.lesson;
  const second = (await createLesson({ title: "Order B", content: text })).body.lesson;
  assert.equal(second.order, first.order + 1, "a new lesson goes after the module's last page");

  // swap the two pages' positions. it takes three steps because modulePageOrder is unique
  // per module, so neither row can take the other's number while it's still in use
  await pool.query("UPDATE modulePages SET modulePageOrder = -1 WHERE modulePageID = $1", [first.lessonId]);
  await pool.query("UPDATE modulePages SET modulePageOrder = $1 WHERE modulePageID = $2", [first.order, second.lessonId]);
  await pool.query("UPDATE modulePages SET modulePageOrder = $1 WHERE modulePageID = $2", [second.order, first.lessonId]);

  const listed = (await api(`/modules/${moduleId}/lessons`, { as: "teacher" })).body.lessons;
  const titles = listed.map((lesson) => lesson.title).filter((title) => title.startsWith("Order "));
  assert.deepEqual(titles, ["Order B", "Order A"]);
});

// the activity tracker records "content:<id>" by looking the id up in modulePages,
// so a lesson's id has to be its page's id for student time on it to count
test("students' time on a published lesson is tracked under content:<lessonId>", async () => {
  const text = [{ type: "text", html: "<p>Hi</p>" }];
  const published = (await createLesson({ title: "Tracked lesson", published: true, content: text })).body.lesson;
  const draft = (await createLesson({ title: "Hidden lesson", published: false, content: text })).body.lesson;

  const view = (lessonId) => api("/activity/views", {
    as: "student",
    method: "POST",
    body: {
      visitId: crypto.randomUUID(),
      moduleId,
      pageKey: `content:${lessonId}`,
      title: "ignored, the server uses the lesson's own title",
      durationSeconds: 0,
    },
  });

  assert.equal((await view(published.lessonId)).status, 200);
  const stored = await pool.query(
    "SELECT pageTitle FROM studentPageViews WHERE pageKey = $1 AND userID = $2",
    [`content:${published.lessonId}`, users.student],
  );
  assert.equal(stored.rows[0].pagetitle, "Tracked lesson");

  assert.equal((await view(draft.lessonId)).status, 404, "drafts aren't visible to students, so they can't be tracked");
});

test("uploads answer 503 with a clear message when S3 isn't set up", async () => {
  const bucketName = process.env.S3_BUCKET;
  delete process.env.S3_BUCKET;
  const startsBefore = storage.startMultipart.mock.callCount();
  try {
    for (const file of [pdf(), video()]) {
      const response = await api(`/modules/${moduleId}/files/upload`, { as: "teacher", method: "POST", body: file });
      assert.equal(response.status, 503);
      assert.match(response.body.error, /aren't set up/);
    }
    assert.equal(storage.startMultipart.mock.callCount(), startsBefore, "no S3 upload was started");
  } finally {
    process.env.S3_BUCKET = bucketName;
  }
});
