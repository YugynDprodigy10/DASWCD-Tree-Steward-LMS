import { apiRequest } from "../api/client.js";
import { storedLessonContent } from "./content.js";

export const materialsApiEnabled =
  import.meta.env?.VITE_MATERIALS_API_ENABLED !== "false";
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
const allowedTypes = ["application/pdf", "video/mp4", "video/webm"];

export function fileError(file) {
  if (!file || !allowedTypes.includes(file.type) || file.size <= 0)
    return "Choose a nonempty PDF, MP4, or WebM file.";
  const limit = file.type === "application/pdf" ? MAX_FILE_BYTES : 500 * MAX_FILE_BYTES;
  return file.size > limit
    ? `Choose a file smaller than ${file.type === "application/pdf" ? "100 MB" : "500 MB"}.`
    : "";
}

export function pdfError(file) {
  if (!file || file.type !== "application/pdf" || file.size <= 0 || file.size > MAX_FILE_BYTES)
    return "Choose a nonempty PDF file up to 100 MB.";
  return "";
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

export async function listMaterials(user, moduleId) {
  if (user) {
    if (!materialsApiEnabled) return [];
    return (await apiRequest(user, `/modules/${moduleId}/materials`)).materials;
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
    if (!materialsApiEnabled || typeof user.getAccessTokenSilently !== "function")
      throw new Error("Shared uploads are not connected yet.");
    return uploadMaterial(user, moduleId, values, onProgress);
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
    if (item.type === "video" && (item.file || item.resource?.blob)) return {
      id: item.id || crypto.randomUUID(),
      type: "video",
      name: item.file?.name || item.name || item.resource?.name,
      transcript: item.transcript || "",
      resource: { name: item.file?.name || item.name || item.resource?.name, kind: "video", blob: item.file || item.resource.blob },
    };
    return item;
  });
  if (!content.some((item) => item.type === "pdf" || item.type === "video" || (item.type === "text" && item.html.replace(/<[^>]*>/g, "").trim())))
    throw new Error("Add lesson text, a PDF, or a video before saving.");
  const primaryAsset = content.find((item) => item.type !== "text");
  const material = {
    ...values,
    id: values.id || crypto.randomUUID(),
    moduleId,
    type: "Learning material",
    content,
    blob: blob || null,
    resource: primaryAsset
      ? {
          name: primaryAsset.name,
          kind: primaryAsset.type,
          blob: primaryAsset.blob || primaryAsset.resource?.blob,
        }
      : null,
  };
  await withStore("readwrite", (store) => store.put(material));
  return material;
}

// Files are uploaded directly to private S3 with a short-lived URL. The API
// verifies each object and stores only the lesson metadata and S3 object key.
async function uploadMaterial(user, moduleId, values, onProgress) {
  const content = storedLessonContent(values.content || []);
  const files = content.filter((item) => item.type !== "text" && (item.file || item.blob || item.resource?.blob));
  for (let index = 0; index < files.length; index += 1) {
    const item = files[index];
    const uploadFile = item.file || item.blob || item.resource.blob;
    const error = fileError(uploadFile);
    if (error) throw new Error(error);
    const contentType = item.type === "pdf" ? "application/pdf" : uploadFile.type;
    const signed = await apiRequest(user, `/modules/${moduleId}/materials/upload-url`, "POST", {
      fileName: uploadFile.name || item.name,
      contentType,
      size: uploadFile.size,
    });
    await putFile(signed, uploadFile, (percent) => {
      onProgress?.(Math.round(((index + percent / 100) / files.length) * 99));
    });
    item.name = uploadFile.name || item.name;
    item.contentType = contentType;
    item.objectKey = signed.objectKey;
    delete item.file;
    delete item.blob;
    delete item.resource;
    onProgress?.(Math.round(((index + 1) / files.length) * 99));
  }
  const payload = {
    title: values.title,
    description: values.description,
    content: content.map((item) => {
      if (item.type === "text") return item;
      const stored = { ...item };
      delete stored.url;
      delete stored.blob;
      delete stored.file;
      delete stored.resource;
      return stored;
    }),
    published: values.published,
  };
  const path = values.id
    ? `/materials/${encodeURIComponent(values.id)}`
    : `/modules/${moduleId}/materials`;
  const saved = await apiRequest(user, path, values.id ? "PATCH" : "POST", payload);
  onProgress?.(100);
  return saved.material;
}

function putFile(signed, file, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", signed.uploadUrl);
    request.setRequestHeader("Content-Type", signed.contentType);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onerror = () => reject(new Error("Upload to S3 failed. Check the connection and try again."));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else reject(new Error("S3 rejected the upload. Check the bucket CORS settings and retry."));
    };
    request.send(file);
  });
}

export async function deleteMaterial(user, materialId) {
  await apiRequest(user, `/materials/${encodeURIComponent(materialId)}`, "DELETE");
}
