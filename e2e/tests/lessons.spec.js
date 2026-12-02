// An instructor builds a lesson with text, a PDF and a video; a student reads
// and watches it; the instructor edits it and deletes it. Files go through the
// fake S3 bucket, and the video is big enough to upload in two parts.
import { readFileSync, writeFileSync } from "node:fs";
import { test, expect, signIn, signOut, openModule, openPage, expectAccessible } from "../support/fixtures.js";

const PDF = new URL("../fixtures/guide.pdf", import.meta.url).pathname;
const CLIP = new URL("../fixtures/clip.mp4", import.meta.url).pathname;

// the 2-second clip plus an 11 MB MP4 "free" box (padding players skip), so the
// upload is split into two 10 MB parts like a real lesson video
function largeVideo(testInfo) {
  const padding = Buffer.alloc(11 * 1024 * 1024);
  padding.writeUInt32BE(padding.length, 0);
  padding.write("free", 4, "latin1");
  const path = testInfo.outputPath("field-walk.mp4");
  writeFileSync(path, Buffer.concat([readFileSync(CLIP), padding]));
  return path;
}

// Playwright's Linux build of WebKit can't decode H.264 video (real Safari can),
// so in WebKit the tests check the video file is served instead of playing it.
const playsVideo = (browserName) => browserName !== "webkit";

test("instructor publishes a lesson with text, a PDF and a video; a student opens it", async ({ page, api, freshModule, browserName }, testInfo) => {
  const module = await freshModule("Lessons");
  const title = `Pruning young mesquites ${testInfo.project.name}`;

  await signIn(page, "instructor");
  await openModule(page, module.title);
  await openPage(page, "Create");
  await page.locator(".create-card", { hasText: "Learning material" }).click();
  await page.getByLabel("Lesson title").fill(title);
  await page.locator(".lesson-editor-item [contenteditable]").first().fill("Prune in late winter, before new growth starts.");

  let chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "+ Add PDF" }).last().click();
  await (await chooser).setFiles(PDF);
  chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "+ Add video" }).last().click();
  await (await chooser).setFiles(largeVideo(testInfo));
  await page.getByLabel("Video transcript (optional)").fill("Start with the dead branches.");

  await expect(page.locator(".lesson-item-actions > span")).toHaveText([
    "Section 1: Text",
    "Section 2: PDF – guide.pdf",
    "Section 3: Video – field-walk.mp4",
  ]);
  // the new video previews before it is uploaded
  if (playsVideo(browserName)) {
    await expect.poll(() => page.locator(".lesson-video video").evaluate((video) => video.readyState)).toBeGreaterThan(0);
  } else {
    await expect(page.locator(".lesson-video video")).toHaveAttribute("src", /^blob:/);
  }
  await expectAccessible(page, testInfo, "lesson editor");

  await page.getByRole("button", { name: "Publish to students" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Published “${title}” to students.` })).toBeVisible({ timeout: 30_000 });
  const card = page.locator(".content-card", { hasText: title });
  await expect(card).toContainText("Reading, PDF and Video");
  expect(await api.bucket(module.id)).toHaveLength(2);
  await signOut(page);

  // the student reads it
  await signIn(page, "student");
  await openModule(page, module.title);
  await page.locator(".content-card", { hasText: title }).locator(".card-title").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".lesson-text")).toHaveText("Prune in late winter, before new growth starts.");
  const pdfUrl = await dialog.locator(".lesson-pdf iframe").getAttribute("src");
  const pdf = await page.request.get(pdfUrl);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  if (playsVideo(browserName)) {
    await expect.poll(() => dialog.locator(".lesson-video video").evaluate((video) => video.readyState)).toBeGreaterThan(0);
    expect(await dialog.locator(".lesson-video video").evaluate((video) => Math.round(video.duration))).toBe(2);
  } else {
    const video = await page.request.get(await dialog.locator(".lesson-video video").getAttribute("src"));
    expect(video.headers()["content-type"]).toBe("video/mp4");
  }
  await expect(dialog.getByText("Start with the dead branches.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Edit/ })).toHaveCount(0);
  await expectAccessible(page, testInfo, "lesson for a student");
  await page.keyboard.press("Escape");
  await signOut(page);

  // the instructor removes the PDF, then deletes the lesson; files leave the bucket
  await signIn(page, "instructor");
  await openModule(page, module.title);
  await page.getByRole("button", { name: `Edit ${title}` }).click();
  await page.locator(".lesson-editor-item", { hasText: "PDF – guide.pdf" }).getByRole("button", { name: "Remove" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Saved your changes to “${title}”.` })).toBeVisible({ timeout: 30_000 });
  expect(await api.bucket(module.id)).toHaveLength(1);

  await page.getByRole("button", { name: `Edit ${title}` }).click();
  await page.getByRole("button", { name: "Delete lesson" }).click();
  await page.getByRole("alert").getByRole("button", { name: "Delete lesson" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Deleted the lesson “${title}”.` })).toBeVisible();
  await expect(page.locator(".content-card", { hasText: title })).toHaveCount(0);
  expect(await api.bucket(module.id)).toHaveLength(0);
});
