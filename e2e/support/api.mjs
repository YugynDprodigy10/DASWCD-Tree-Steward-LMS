// Runs the real Steward Tree API for the browser tests, with S3 replaced by a
// small in-memory bucket so lesson uploads work without AWS keys, and Auth0's
// account and email requests answered locally so admin invitations work too.
//
// Everything else is real: Express routes, permissions, and the Postgres
// database named by DB_* / POSTGRES_* (the tests reset it first, so point it at
// a throwaway database). Test sign-in must be on (see playwright.config.js).
import http from "node:http";
import { randomUUID } from "node:crypto";

const API_PORT = Number(process.env.E2E_API_PORT || 3100);
const S3_PORT = Number(process.env.E2E_S3_PORT || 4566);
const S3_URL = `http://localhost:${S3_PORT}`;

// The upload route checks that S3 is configured; the fake bucket ignores these.
for (const name of ["S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]) {
  process.env[name] ||= "e2e-fake";
}

// Admin invitations call Auth0's Management API. These settings point them at a
// made-up tenant, and the fetch wrapper below answers for it, so invites work
// without a real Auth0 tenant and no email is ever sent.
const AUTH0_HOST = "auth0.e2e.invalid";
Object.assign(process.env, {
  AUTH0_DOMAIN: AUTH0_HOST,
  AUTH0_MGMT_CLIENT_ID: "e2e-management-client",
  AUTH0_MGMT_CLIENT_SECRET: "e2e-management-secret",
  AUTH0_SPA_CLIENT_ID: "e2e-spa-client",
  AUTH0_DATABASE_CONNECTION: "Username-Password-Authentication",
});
const auth0 = { users: new Map(), setupEmails: [] };
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  if (url.hostname !== AUTH0_HOST) return realFetch(input, init);
  const body = init.body ? JSON.parse(init.body) : {};
  const json = (status, data) => new Response(data === null ? null : JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
  if (url.pathname === "/oauth/token") return json(200, { access_token: "e2e-management-token", expires_in: 86400 });
  if (url.pathname === "/api/v2/users" && init.method === "POST") {
    if ([...auth0.users.values()].some((user) => user.email === body.email)) return json(409, { message: "The user already exists." });
    const id = `auth0|e2e-${auth0.users.size + 1}`;
    auth0.users.set(id, { email: body.email, name: body.name });
    return json(201, { user_id: id, email: body.email });
  }
  if (url.pathname.startsWith("/api/v2/users/") && init.method === "DELETE") {
    auth0.users.delete(decodeURIComponent(url.pathname.slice("/api/v2/users/".length)));
    return json(204, null);
  }
  if (url.pathname === "/dbconnections/change_password") {
    auth0.setupEmails.push(body.email);
    return json(200, "We've just sent you an email to reset your password.");
  }
  return json(404, { message: `The e2e Auth0 stand-in doesn't handle ${init.method || "GET"} ${url.pathname}` });
};

const { storage } = await import("../../backend/src/storage/s3.js");
const { default: app } = await import("../../backend/src/app.js");

const objects = new Map(); // key -> { body, contentType }
const uploads = new Map(); // multipart uploadId -> { contentType, parts: Map(partNumber -> { body, etag }) }
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,PUT,POST",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Expose-Headers": "ETag",
};

// reads the fields and the file out of a browser's multipart/form-data POST
function parseForm(body, contentType) {
  const boundary = Buffer.from(`--${contentType.split("boundary=")[1]}`);
  const fields = {};
  let file = null;
  let start = body.indexOf(boundary);
  while (start !== -1) {
    const next = body.indexOf(boundary, start + boundary.length);
    if (next === -1) break;
    const part = body.subarray(start + boundary.length + 2, next - 2);
    const split = part.indexOf("\r\n\r\n");
    const head = part.subarray(0, split).toString();
    const value = part.subarray(split + 4);
    const name = /name="([^"]+)"/.exec(head)?.[1];
    if (/filename=/.test(head)) file = value;
    else if (name) fields[name] = value.toString();
    start = next;
  }
  return { fields, file };
}

http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    const url = new URL(req.url, S3_URL);
    const body = Buffer.concat(chunks);
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      return res.end();
    }
    if (req.method === "POST" && url.pathname === "/") { // PDF upload form
      const { fields, file } = parseForm(body, req.headers["content-type"]);
      objects.set(fields.key, { body: file, contentType: fields["Content-Type"] });
      res.writeHead(204, cors);
      return res.end();
    }
    if (req.method === "PUT" && url.pathname === "/part") { // one part of a video
      const upload = uploads.get(url.searchParams.get("uploadId"));
      if (!upload) {
        res.writeHead(404, cors);
        return res.end();
      }
      const etag = `"${randomUUID()}"`;
      upload.parts.set(Number(url.searchParams.get("part")), { body, etag });
      res.writeHead(200, { ...cors, ETag: etag });
      return res.end();
    }
    if (req.method === "GET" && url.pathname === "/object") { // signed view link
      const object = objects.get(url.searchParams.get("key"));
      if (!object) {
        res.writeHead(404, cors);
        return res.end();
      }
      res.writeHead(200, { ...cors, "Content-Type": object.contentType, "Content-Length": object.body.length });
      return res.end(object.body);
    }
    res.writeHead(404, cors);
    res.end();
  });
}).listen(S3_PORT);

// same methods as backend/src/storage/s3.js, backed by the fake bucket above
Object.assign(storage, {
  async uploadForm(key, contentType) {
    return { url: `${S3_URL}/`, fields: { key, "Content-Type": contentType } };
  },
  async signedUrl(key) {
    return `${S3_URL}/object?key=${encodeURIComponent(key)}`;
  },
  async fileInfo(key) {
    const object = objects.get(key);
    return object ? { size: object.body.length, contentType: object.contentType } : null;
  },
  async deleteFile(key) {
    objects.delete(key);
  },
  async startMultipart(key, contentType) {
    const uploadId = randomUUID();
    uploads.set(uploadId, { key, contentType, parts: new Map() });
    return uploadId;
  },
  async partUrls(key, uploadId, count) {
    return Array.from({ length: count }, (_, index) => `${S3_URL}/part?uploadId=${uploadId}&part=${index + 1}`);
  },
  async completeMultipart(key, uploadId, parts) {
    const upload = uploads.get(uploadId);
    if (!upload) throw new Error("NoSuchUpload");
    const bodies = parts.map((part) => {
      const sent = upload.parts.get(part.partNumber);
      if (!sent || sent.etag !== part.etag) throw new Error("InvalidPart");
      return sent.body;
    });
    objects.set(key, { body: Buffer.concat(bodies), contentType: upload.contentType });
    uploads.delete(uploadId);
  },
  async abortMultipart(key, uploadId) {
    uploads.delete(uploadId);
  },
});

// let tests check what's in the bucket, and which Auth0 accounts and setup emails were made
app.get("/e2e/bucket", (req, res) => res.json({ keys: [...objects.keys()] }));
app.get("/e2e/auth0", (req, res) => res.json({
  users: [...auth0.users.values()].map((user) => user.email),
  setupEmails: auth0.setupEmails,
}));

app.listen(API_PORT, () => console.log(`E2E API on http://localhost:${API_PORT}, fake S3 on ${S3_URL}`));
