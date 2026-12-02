// Empties the e2e database, then applies every migration and the seeded test
// accounts, so each run starts from the same state.
// Refuses to run unless the database name contains "e2e", so it can't wipe a
// development or production database by mistake.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const backend = fileURLToPath(new URL("../../backend/", import.meta.url));
const pg = createRequire(`${backend}package.json`)("pg");

const database = process.env.POSTGRES_DB || "";
if (!database.includes("e2e")) {
  console.error(`Refusing to reset database "${database}". Set POSTGRES_DB to a throwaway database whose name contains "e2e".`);
  process.exit(1);
}

const client = new pg.Client({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.POSTGRES_USER,
  password: process.env.POSTGRES_PASSWORD,
  database,
});
await client.connect();
await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
await client.end();

const run = (script) => execFileSync("npm", ["run", "--silent", script], { cwd: backend, stdio: ["ignore", "ignore", "inherit"] });
run("migrate");
run("query"); // the seeded test student, instructor and administrator
console.log(`Reset ${database}: migrations applied and test accounts created.`);
