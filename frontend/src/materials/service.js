import { apiRequest } from "../api/client.js";
import { lessonSummary, sanitizeLessonHtml, storedLessonContent } from "./content.js";

export const materialsApiEnabled =
  import.meta.env?.VITE_MATERIALS_API_ENABLED === "true";
export const MAX_PDF_BYTES = 100 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
const allowedTypes = ["application/pdf", "video/mp4", "video/webm"];

export function fileError(file) {
  const maxBytes = file?.type === "application/pdf" ? MAX_PDF_BYTES : MAX_VIDEO_BYTES;
  return !file ||
    !allowedTypes.includes(file.type) ||
    file.size <= 0 ||
    file.size > maxBytes
    ? "Choose a nonempty PDF (up to 100 MB) or MP4/WebM video (up to 500 MB)."
    : "";
}

export function pdfError(file) {
  if (!file || file.type !== "application/pdf" || file.size <= 0 || file.size > MAX_PDF_BYTES)
    return "Choose a nonempty PDF file up to 100 MB.";
  return "";
}

// sends one part of a video to S3 and returns the ETag S3 gives back for it
function putPart(url, blob, onPartProgress){
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.upload.onprogress = (event) => onPartProgress(event.loaded);
    request.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
    request.onload = () => {
      // the bucket's CORS rule must expose ETag, or the browser hides this header
      const etag = request.getResponseHeader("ETag");
      if (request.status >= 200 && request.status < 300 && etag) resolve(etag);
      else reject(new Error("The video could not be uploaded. Please try again."));
    };
    request.send(blob);
  });
}

// uploads a video in parts, retrying each part a few times, and returns [{ partNumber, etag }]
async function uploadParts(file, form, onProgress){
  const parts = [];
  let sent = 0; // bytes from parts that already finished
  for (const [index, url] of form.partUrls.entries()){
    const blob = file.slice(index * form.partSize, (index + 1) * form.partSize);
    for (let attempt = 1; ; attempt++){
      try {
        const etag = await putPart(url, blob, (loaded) =>
          onProgress(Math.round(((sent + loaded) / file.size) * 100)));
        parts.push({ partNumber: index + 1, etag });
        break;
      } catch (err) {
        if (attempt === 3) throw err;
      }
    }
    sent += blob.size;
  }
  return parts;
}

// uploads one file for a module and returns its fileId
async function uploadFile(user, moduleId, file, onProgress){
  const form = await apiRequest(user,`/modules/${moduleId}/files/upload`, "POST", {
    fileName: file.name,
    contentType: file.type,
    sizeBytes: file.size,
  });

  if (form.partUrls){
    const parts = await uploadParts(file, form, onProgress);
    await apiRequest(user, `/files/${form.fileId}/complete`, "POST", { parts });
    return form.fileId;
  }

  await new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", form.url);
    request.upload.onprogress = (event) => onProgress(
      event.lengthComputable
        ? Math.round((event.loaded / event.total) * 100)
        : null,
    );
    request.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300){
        resolve();
      } else {
        reject(new Error ("The file could not be uploaded. Please try again."));
      }
    };
    const body = new FormData();
    for (const [name, value] of Object.entries(form.fields)){
      body.append(name, value);
    }
    body.append("file", file);
    request.send(body);
  });
  await apiRequest(user, `/files/${form.fileId}/complete`, "POST");
  return form.fileId;
}

// turns the editor's content into the blocks the lessons API stores
// new files are uploaded to s3 first, files already in the lesson keep their fileId
async function toLessonBlocks(user, moduleId, values, file, onProgress) {
  const blocks = [];
  for (const item of values.content){
    if (item.type === "text"){
      const html = sanitizeLessonHtml(item.html);
      // skip text boxes with no words
      const text = html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, "").trim();
      if (!text) continue;
      blocks.push({ type: "text", html });
    } else if (item.type === "pdf") {
      let fileId;
      if (item.file) {
        fileId = await uploadFile(user, moduleId, item.file, onProgress);
      } else {
        fileId = item.fileId;
      }
      blocks.push({ type: "pdf", fileId });
    } else if (item.type === "video") {
      let fileId;
      if (item.file){
        fileId = await uploadFile(user, moduleId, item.file, onProgress);
      } else {
        fileId = item.fileId;
      }
      blocks.push({ type: "video", fileId, transcript: item.transcript });
    }
  }
  return blocks;
}

function withStore(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("steward-demo-materials", 1);
    open.onupgradeneeded = () =>
      open.result.createObjectStore("materials", { keyPath: "id" });
    open.onerror = () =>
      reject(new Error("Browser storage is unavailable. Please try again."));
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction("materials", mode);
      const request = action(transaction.objectStore("materials"));
      transaction.oncomplete = () => {
        database.close();
        resolve(request.result);
      };
      transaction.onabort = () => {
        database.close();
        reject(
          new Error("Could not save the file. Browser storage may be full."),
        );
      };
    };
  });
}

// reshapes a lesson from api into the material shape the module page and editor use
function fromLesson(lesson, moduleId){
  const content = lesson.content.map((block) => ({
    ...block,
    id: crypto.randomUUID(),
    name: block.fileName,
  }));
  return{
    id: lesson.lessonId, moduleId,
    type: "Learning material",
    title: lesson.title,
    published: lesson.published,
    order: lesson.order,
    description: lessonSummary(content),
    transcript: content.find((block) => block.type === "video")?.transcript || "", content,
  };
}

export async function listMaterials(user, moduleId) {
  if (user) {
    if (!materialsApiEnabled) return [];
    const result = await apiRequest(user, `/modules/${moduleId}/lessons`);
    return result.lessons.map((lesson) => fromLesson(lesson, moduleId));
  }
  const materials = await withStore("readonly", (store) => store.getAll());
  return materials
    .filter((material) => material.moduleId === moduleId)
    .map(({ blob, ...material }) => ({
      ...material,
      resource: material.resource
        ? { ...material.resource, blob, url: URL.createObjectURL(blob) }
        : null,
      content: material.content?.map((item) => {
        if (item.type === "pdf" && item.blob) return { ...item, url: URL.createObjectURL(item.blob) };
        if (item.type === "video" && item.resource?.blob) {
          const url = URL.createObjectURL(item.resource.blob);
          return { ...item, url, resource: { ...item.resource, url } };
        }
        return item;
      }),
    }));
}

export async function saveMaterial(user, moduleId, values, file, onProgress) {
  if (file && fileError(file)) throw new Error(fileError(file));
  if (user) {
    if (!materialsApiEnabled)
      throw new Error("Shared uploads are not connected yet.");
    return uploadMaterial(user, moduleId, values, file, onProgress);
  }
  const previous = values.id
    ? await withStore("readonly", (store) => store.get(values.id))
    : null;
  const blob = file || previous?.blob;
  const content = storedLessonContent(values.content || []).map((item) => {
    if (item.type === "pdf") {
      const pdf = item.file || item.blob;
      const error = item.file ? pdfError(item.file) : "";
      if (error) throw new Error(error);
      if (!pdf) throw new Error(`Choose the PDF again: ${item.name || "lesson file"}.`);
      return { id: item.id || crypto.randomUUID(), type: "pdf", name: item.file?.name || item.name, blob: pdf };
    }
    if (item.type === "text") return item;
    if (item.type === "video") {
      // a newly chosen video is kept as its file; a saved one keeps its stored copy
      const video = item.file || item.resource?.blob;
      if (!video) throw new Error(`Choose the video again: ${item.name || "lesson video"}.`);
      return { ...item, file: undefined, resource: { name: item.file?.name || item.resource?.name || item.name, kind: "video", blob: video } };
    }
    return item;
  });
  if (!content.some((item) => item.type === "pdf" || item.type === "video" || (item.type === "text" && item.html.replace(/<[^>]*>/g, "").trim())))
    throw new Error("Add lesson text, a PDF, or a video before saving.");
  const material = {
    ...values,
    id: values.id || crypto.randomUUID(),
    moduleId,
    type: "Learning material",
    content,
    blob: blob || null,
    resource: file || previous?.resource
      ? { name: file?.name || previous.resource.name, kind: blob.type === "application/pdf" ? "pdf" : "video" }
      : null,
  };
  await withStore("readwrite", (store) => store.put(material));
  return material;
}

// deletes a lesson. signed in: the API also deletes its files from S3.
// demo: removes it from this browser's storage
export async function deleteMaterial(user, id) {
  if (user) {
    if (!materialsApiEnabled) throw new Error("Shared uploads are not connected yet.");
    await apiRequest(user, `/lessons/${id}`, "DELETE");
    return;
  }
  await withStore("readwrite", (store) => store.delete(id));
}

// saves a signed in instructor's lesson through the lessons api
// uploads any new files first, then creates the lesson (no id yet) or updates it
async function uploadMaterial(user, moduleId, values, file, onProgress) {
  const content = await toLessonBlocks(user, moduleId, values, file, onProgress);
  const lesson = { title: values.title, published: values.published, content };
  let result;
  if (values.id) {
    result = await apiRequest(user, `/lessons/${values.id}`, "PUT", lesson);
  } else {
    result = await apiRequest(user, `/modules/${moduleId}/lessons`, "POST", lesson);
  }
  return result.lesson;
}
