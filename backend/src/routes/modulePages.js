import { Router } from "express";
import pool from "../db/pool.js";
import requireUser from "../middleware/requireUser.js";
import { inTransaction } from "../db/transaction.js";
import { toId, canManageModule, canViewModule } from "../auth/modulePermissions.js";

// Routes that work on any module page (lesson, quiz or announcement):
// instructors change the order students see them in, and students mark
// lessons and announcements as complete.
const router = Router();
router.use(["/modules/:moduleId/completions", "/pages"], requireUser);

// page types a student marks complete by hand. Quizzes are complete once taken.
const MARKABLE = ["announcement", "activity"];

// moves a page one place up or down in its module by swapping it with its neighbour.
// every page type shares one order, so lessons, quizzes and announcements move together
router.post("/pages/:pageId/move", async (req, res) => {
  const pageId = toId(req.params.pageId);
  const direction = req.body?.direction;
  if (!pageId) return res.status(404).json({ error: "Item not found." });
  if (direction !== "up" && direction !== "down") {
    return res.status(400).json({ error: "Choose whether to move the item up or down." });
  }
  const page = await pool.query("SELECT moduleID FROM modulePages WHERE modulePageID = $1", [pageId]);
  if (page.rowCount === 0) return res.status(404).json({ error: "Item not found." });
  const moduleId = page.rows[0].moduleid;
  if (!(await canManageModule(req.user, moduleId))) {
    return res.status(403).json({ error: "Only this module's instructors can reorder its content." });
  }

  const moved = await inTransaction(async (client) => {
    // lock the module's pages so two reorders can't interleave
    const pages = await client.query(
      `SELECT modulePageID, modulePageOrder FROM modulePages
       WHERE moduleID = $1 ORDER BY modulePageOrder FOR UPDATE`,
      [moduleId],
    );
    const index = pages.rows.findIndex((row) => row.modulepageid === pageId);
    const otherIndex = direction === "up" ? index - 1 : index + 1;
    const current = pages.rows[index];
    const other = pages.rows[otherIndex];
    if (!other) return { order: current.modulepageorder, moved: false };

    // (moduleID, modulePageOrder) is unique, so park one page on a free number first
    await client.query("UPDATE modulePages SET modulePageOrder = -1 WHERE modulePageID = $1", [current.modulepageid]);
    await client.query("UPDATE modulePages SET modulePageOrder = $1 WHERE modulePageID = $2", [current.modulepageorder, other.modulepageid]);
    await client.query("UPDATE modulePages SET modulePageOrder = $1 WHERE modulePageID = $2", [other.modulepageorder, current.modulepageid]);
    return { order: other.modulepageorder, moved: true };
  });

  res.json({ pageId, ...moved });
});

// the pages in a module the signed-in student has marked complete
router.get("/modules/:moduleId/completions", async (req, res) => {
  const moduleId = toId(req.params.moduleId);
  if (!moduleId) return res.status(404).json({ error: "Module not found." });
  if (!(await canViewModule(req.user, moduleId))) {
    return res.status(403).json({ error: "You are not part of this module." });
  }
  const result = await pool.query(
    `SELECT pc.modulePageID FROM pageCompletions pc
     JOIN modulePages p ON p.modulePageID = pc.modulePageID
     WHERE pc.userID = $1 AND p.moduleID = $2
     ORDER BY pc.completedAt`,
    [req.user.id, moduleId],
  );
  res.json({ pageIds: result.rows.map((row) => row.modulepageid) });
});

// a student marks a published lesson or announcement complete, or not complete again
router.put("/pages/:pageId/completion", async (req, res) => {
  const pageId = toId(req.params.pageId);
  if (!pageId) return res.status(404).json({ error: "Item not found." });
  if (typeof req.body?.completed !== "boolean") {
    return res.status(400).json({ error: "Say whether the item is complete." });
  }
  if (!req.user.isStudent) {
    return res.status(403).json({ error: "Only students can mark items as complete." });
  }
  const page = await pool.query(
    "SELECT moduleID, pageType, published FROM modulePages WHERE modulePageID = $1",
    [pageId],
  );
  const row = page.rows[0];
  // drafts and pages outside the student's modules look the same as missing ones
  if (!row || !row.published || !(await canViewModule(req.user, row.moduleid))) {
    return res.status(404).json({ error: "Item not found." });
  }
  if (!MARKABLE.includes(row.pagetype)) {
    return res.status(400).json({ error: "Quizzes are completed by taking them." });
  }

  if (req.body.completed) {
    await pool.query(
      `INSERT INTO pageCompletions (userID, modulePageID) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [req.user.id, pageId],
    );
  } else {
    await pool.query("DELETE FROM pageCompletions WHERE userID = $1 AND modulePageID = $2", [req.user.id, pageId]);
  }
  res.json({ pageId, completed: req.body.completed });
});

export default router;
