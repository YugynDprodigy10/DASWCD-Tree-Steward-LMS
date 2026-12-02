import { randomUUID } from "node:crypto";
import { Router } from "express";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import pool from "../db/pool.js";
import requireUser from "../middleware/requireUser.js";

const router = Router();
router.use(["/modules/:moduleId/materials", "/materials"], requireUser);

const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
const MAX_PDF_BYTES = 100 * 1024 * 1024;
const FILE_TYPES = new Set(["application/pdf", "video/mp4", "video/webm"]);
const MAX_SECTIONS = 100;
let s3Client;
let s3Region;

function toId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function getStorage() {
  const region = process.env.S3_REGION?.trim();
  const bucket = process.env.S3_BUCKET?.trim();
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
  if (!region || !bucket || !accessKeyId || !secretAccessKey) {
    const error = new Error("Video storage is not configured. Set S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY.");
    error.status = 503;
    throw error;
  }
  if (!s3Client || s3Region !== region) {
    s3Client = new S3Client({
      region,
      credentials: { accessKeyId, secretAccessKey },
    });
    s3Region = region;
  }
  return { s3: s3Client, bucket };
}

async function canManageModule(user, moduleId) {
  if (user.isAdmin) return true;
  if (!user.isTeacher) return false;
  const result = await pool.query(
    "SELECT 1 FROM moduleTeachers WHERE moduleID = $1 AND userID = $2",
    [moduleId, user.id],
  );
  return result.rowCount > 0;
}

async function canViewModule(user, moduleId) {
  if (user.isAdmin || user.isTeacher) return true;
  if (!user.isStudent) return false;
  const result = await pool.query(
    "SELECT 1 FROM moduleStudents WHERE moduleID = $1 AND userID = $2 AND status = 'active'",
    [moduleId, user.id],
  );
  return result.rowCount > 0;
}

function validTitle(value) {
  const title = typeof value === "string" ? value.trim() : "";
  return title && title.length <= 150 ? title : null;
}

function validateContent(value) {
  if (!Array.isArray(value) || value.length > MAX_SECTIONS) return null;
  let totalTextLength = 0;
  const content = [];
  for (const item of value) {
    if (!item || !["text", "pdf", "video"].includes(item.type)) return null;
    const id = typeof item.id === "string" && item.id.length <= 80 ? item.id : randomUUID();
    if (item.type === "text") {
      const html = typeof item.html === "string" ? item.html : "";
      totalTextLength += html.length;
      content.push({ id, type: "text", html });
      continue;
    }
    const name = typeof item.name === "string" ? item.name.trim().slice(0, 255) : "";
    const objectKey = typeof item.objectKey === "string" ? item.objectKey : "";
    if (!name || !objectKey) return null;
    const fileType = item.type === "video" ? ["video/mp4", "video/webm"] : ["application/pdf"];
    if (!fileType.includes(item.contentType)) return null;
    const stored = { id, type: item.type, name, objectKey, contentType: item.contentType };
    if (item.type === "video" && typeof item.transcript === "string") {
      stored.transcript = item.transcript.slice(0, 100000);
    }
    content.push(stored);
  }
  if (totalTextLength > 500000) return null;
  return content;
}

function validateKey(key, moduleId) {
  return typeof key === "string" && key.startsWith(`modules/${moduleId}/materials/`) && key.length <= 500;
}

async function verifyObjects(content, moduleId) {
  const { s3, bucket } = getStorage();
  for (const item of content.filter((entry) => entry.type !== "text")) {
    if (!validateKey(item.objectKey, moduleId)) return false;
    let head;
    try {
      head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: item.objectKey }));
    } catch (error) {
      if (error.name === "NotFound" || error.name === "NoSuchKey") return false;
      throw error;
    }
    const maxBytes = item.type === "video" ? MAX_VIDEO_BYTES : MAX_PDF_BYTES;
    if (!head.ContentLength || head.ContentLength > maxBytes || head.ContentType !== item.contentType) return false;
  }
  return true;
}

async function describeMaterial(row, includeAssets = true) {
  const content = Array.isArray(row.content) ? row.content : [];
  if (includeAssets) {
    const { s3, bucket } = getStorage();
    for (const item of content) {
      if (item.type === "text") continue;
      item.url = await getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket: bucket, Key: item.objectKey }),
        { expiresIn: 3600 },
      );
    }
  }
  return {
    id: row.materialid,
    moduleId: row.moduleid,
    type: "Learning material",
    title: row.title,
    description: row.description,
    content,
    resource: (() => {
      const file = content.find((item) => item.type !== "text");
      return file ? { name: file.name, kind: file.type, url: file.url } : null;
    })(),
    transcript: content.find((item) => item.type === "video")?.transcript || "",
    published: row.published,
    order: row.materialid,
  };
}

function sendError(error, res, next) {
  if (error.status) return res.status(error.status).json({ error: error.message });
  return next(error);
}

router.post("/modules/:moduleId/materials/upload-url", async (req, res, next) => {
  try {
    const moduleId = toId(req.params.moduleId);
    const fileName = typeof req.body?.fileName === "string" ? req.body.fileName.trim().slice(0, 255) : "";
    const contentType = req.body?.contentType;
    const size = Number(req.body?.size);
    if (!moduleId) return res.status(400).json({ error: "Choose a valid module." });
    if (!(await canManageModule(req.user, moduleId))) return res.status(403).json({ error: "You cannot add materials to this module." });
    if (!fileName || !FILE_TYPES.has(contentType) || !Number.isSafeInteger(size) || size <= 0) {
      return res.status(400).json({ error: "Choose a supported, nonempty PDF, MP4, or WebM file." });
    }
    const maxBytes = contentType === "application/pdf" ? MAX_PDF_BYTES : MAX_VIDEO_BYTES;
    if (size > maxBytes) return res.status(413).json({ error: `This file is larger than the ${contentType === "application/pdf" ? "100 MB PDF" : "500 MB video"} limit.` });

    const extension = contentType === "video/mp4" ? "mp4" : contentType === "video/webm" ? "webm" : "pdf";
    const key = `modules/${moduleId}/materials/${randomUUID()}.${extension}`;
    const { s3, bucket } = getStorage();
    const uploadUrl = await getSignedUrl(
      s3,
      new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }),
      { expiresIn: 900 },
    );
    return res.json({ uploadUrl, objectKey: key, contentType, expiresIn: 900 });
  } catch (error) {
    return sendError(error, res, next);
  }
});

router.get("/modules/:moduleId/materials", async (req, res, next) => {
  try {
    const moduleId = toId(req.params.moduleId);
    if (!moduleId || !(await canViewModule(req.user, moduleId))) return res.status(404).json({ error: "Module not found." });
    const canManage = await canManageModule(req.user, moduleId);
    const result = await pool.query(
      `SELECT materialID, moduleID, title, description, content, published
       FROM courseMaterials WHERE moduleID = $1 AND ($2 OR published = TRUE)
       ORDER BY materialID`,
      [moduleId, canManage],
    );
    const materials = await Promise.all(result.rows.map((row) => describeMaterial(row)));
    return res.json({ materials });
  } catch (error) {
    return sendError(error, res, next);
  }
});

router.post("/modules/:moduleId/materials", async (req, res, next) => {
  try {
    const moduleId = toId(req.params.moduleId);
    const title = validTitle(req.body?.title);
    const description = typeof req.body?.description === "string" ? req.body.description.slice(0, 2000) : "";
    const content = validateContent(req.body?.content);
    if (!moduleId || !title || !content || typeof req.body?.published !== "boolean") return res.status(400).json({ error: "Add a title and valid lesson content before saving." });
    if (!(await canManageModule(req.user, moduleId))) return res.status(403).json({ error: "You cannot add materials to this module." });
    if (!(await verifyObjects(content, moduleId))) return res.status(400).json({ error: "One of the uploaded files is invalid or exceeds its size limit. Upload it again and retry." });
    const result = await pool.query(
      `INSERT INTO courseMaterials (moduleID, title, description, content, published, createdBy)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6)
       RETURNING materialID, moduleID, title, description, content, published`,
      [moduleId, title, description, JSON.stringify(content), req.body.published, req.user.id],
    );
    return res.status(201).json({ material: await describeMaterial(result.rows[0], false) });
  } catch (error) {
    return sendError(error, res, next);
  }
});

router.patch("/materials/:materialId", async (req, res, next) => {
  try {
    const materialId = toId(req.params.materialId);
    const current = materialId ? await pool.query(
      `SELECT materialID, moduleID, title, description, content, published
       FROM courseMaterials WHERE materialID = $1`, [materialId],
    ) : { rows: [] };
    const row = current.rows[0];
    if (!row) return res.status(404).json({ error: "Learning material not found." });
    if (!(await canManageModule(req.user, row.moduleid))) return res.status(403).json({ error: "You cannot edit this material." });
    const title = validTitle(req.body?.title);
    const description = typeof req.body?.description === "string" ? req.body.description.slice(0, 2000) : "";
    const content = validateContent(req.body?.content);
    if (!title || !content || typeof req.body?.published !== "boolean") return res.status(400).json({ error: "Add a title and valid lesson content before saving." });
    if (!(await verifyObjects(content, row.moduleid))) return res.status(400).json({ error: "One of the uploaded files is invalid or exceeds its size limit. Upload it again and retry." });
    const updated = await pool.query(
      `UPDATE courseMaterials SET title = $2, description = $3, content = $4::jsonb,
       published = $5, updatedAt = NOW() WHERE materialID = $1
       RETURNING materialID, moduleID, title, description, content, published`,
      [materialId, title, description, JSON.stringify(content), req.body.published],
    );
    const retained = new Set(content.filter((item) => item.type !== "text").map((item) => item.objectKey));
    const removedKeys = (Array.isArray(row.content) ? row.content : [])
      .filter((item) => item.type !== "text" && validateKey(item.objectKey, row.moduleid) && !retained.has(item.objectKey))
      .map((item) => item.objectKey);
    if (removedKeys.length) {
      const { s3, bucket } = getStorage();
      try {
        await Promise.all(removedKeys.map((Key) => s3.send(new DeleteObjectCommand({ Bucket: bucket, Key }))));
      } catch (error) {
        console.error("Could not remove replaced lesson files from S3:", error);
      }
    }
    return res.json({ material: await describeMaterial(updated.rows[0], false) });
  } catch (error) {
    return sendError(error, res, next);
  }
});

router.delete("/materials/:materialId", async (req, res, next) => {
  try {
    const materialId = toId(req.params.materialId);
    const current = materialId ? await pool.query(
      `SELECT materialID, moduleID, content FROM courseMaterials WHERE materialID = $1`, [materialId],
    ) : { rows: [] };
    const row = current.rows[0];
    if (!row) return res.status(404).json({ error: "Learning material not found." });
    if (!(await canManageModule(req.user, row.moduleid))) return res.status(403).json({ error: "You cannot delete this material." });
    await pool.query("DELETE FROM courseMaterials WHERE materialID = $1", [materialId]);
    const keys = (Array.isArray(row.content) ? row.content : [])
      .filter((item) => item.type !== "text" && validateKey(item.objectKey, row.moduleid))
      .map((item) => item.objectKey);
    if (keys.length) {
      const { s3, bucket } = getStorage();
      await Promise.all(keys.map((Key) => s3.send(new DeleteObjectCommand({ Bucket: bucket, Key }))));
    }
    return res.status(204).end();
  } catch (error) {
    return sendError(error, res, next);
  }
});

export default router;
