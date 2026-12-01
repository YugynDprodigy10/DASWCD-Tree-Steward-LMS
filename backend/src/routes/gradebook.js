import { Router } from "express";
import pool from "../db/pool.js";
import requireUser from "../middleware/requireUser.js";

const router = Router();
router.use(requireUser);

function toId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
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

function describeAdjustment(row) {
  if (!row || row.adjustedgrade === null || row.adjustedgrade === undefined) return null;
  return {
    grade: Number(row.adjustedgrade),
    note: row.adjustmentnote ?? "",
    updatedAt: row.adjustedat,
    updatedBy: row.adjustedbyname ?? null,
  };
}

function percentage(score, maxScore) {
  if (score === null || maxScore === null || maxScore === 0) return null;
  return (Number(score) / Number(maxScore)) * 100;
}

function rounded(value) {
  return value === null ? null : Math.round(value * 100) / 100;
}

function gradeFor(quizzes) {
  if (quizzes.length === 0 || quizzes.some((quiz) => quiz.score === null)) {
    return null;
  }
  const totalQuestions = quizzes.reduce(
    (sum, quiz) => sum + quiz.questionCount,
    0,
  );
  if (totalQuestions === 0) return null;
  const earnedPoints = quizzes.reduce((sum, quiz) => sum + quiz.score, 0);
  return rounded((earnedPoints / totalQuestions) * 100);
}

function moduleRecords(rows, teacherView) {
  const modules = new Map();
  for (const row of rows) {
    let module = modules.get(row.moduleid);
    if (!module) {
      module = {
        moduleId: row.moduleid,
        moduleName: row.modulename,
        quizzes: new Map(),
        students: new Map(),
      };
      modules.set(row.moduleid, module);
    }

    if (row.quizid && !module.quizzes.has(row.quizid)) {
      module.quizzes.set(row.quizid, {
        quizId: row.quizid,
        title: row.quiztitle,
        questionCount: Number(row.questioncount || 0),
      });
    }

    if (row.studentid) {
      let student = module.students.get(row.studentid);
      if (!student) {
        student = {
          studentId: row.studentid,
          name: row.studentname,
          ...(teacherView ? { email: row.email } : {}),
          adjustment: describeAdjustment(row),
          quizzes: new Map(),
        };
        module.students.set(row.studentid, student);
      }

      if (row.quizid) {
        student.quizzes.set(row.quizid, {
          quizId: row.quizid,
          title: row.quiztitle,
          questionCount: Number(row.questioncount || 0),
          score: row.score === null ? null : Number(row.score),
          maxScore: row.maxscore === null ? null : Number(row.maxscore),
          percentage: percentage(row.score, row.maxscore),
          submittedAt: row.submittedat,
          attemptCount: Number(row.attemptcount || 0),
        });
      }
    }
  }

  return [...modules.values()].map((module) => {
    const quizList = [...module.quizzes.values()];
    const studentList = [...module.students.values()].map((student) => {
      const quizzes = quizList.map(
        (quiz) =>
          student.quizzes.get(quiz.quizId) ?? {
            ...quiz,
            score: null,
            maxScore: null,
            percentage: null,
            submittedAt: null,
            attemptCount: 0,
          },
      );
      const calculatedGrade = gradeFor(quizzes);
      return {
        ...student,
        quizzes,
        // A teacher's adjustment replaces the calculated grade, which is kept
        // alongside it so it's never lost.
        grade: student.adjustment ? student.adjustment.grade : calculatedGrade,
        calculatedGrade,
        completedQuizCount: quizzes.filter(
          (quiz) => quiz.percentage !== null,
        ).length,
      };
    });

    const result = {
      moduleId: module.moduleId,
      moduleName: module.moduleName,
      quizCount: quizList.length,
    };
    if (teacherView) {
      result.quizzes = quizList;
      result.students = studentList;
    } else {
      const student = studentList[0];
      result.quizzes = student?.quizzes ?? [];
      result.grade = student?.grade ?? null;
      result.calculatedGrade = student?.calculatedGrade ?? null;
      result.adjustment = student?.adjustment ?? null;
      result.completedQuizCount = student?.completedQuizCount ?? 0;
    }
    return result;
  });
}

const attemptColumns = `
  LEFT JOIN LATERAL (
    SELECT score, maxScore, submittedAt, COUNT(*) OVER()::int AS attemptCount
    FROM quizAttempts
    WHERE modulePageID = p.modulePageID AND userID = ms.userID
      AND submittedAt IS NOT NULL
    ORDER BY submittedAt DESC, attemptID DESC
    LIMIT 1
  ) latest ON TRUE`;

router.get("/", async (req, res) => {
  if (!req.user.isTeacher && !req.user.isStudent && !req.user.isAdmin) {
    return res.status(403).json({ error: "The gradebook is not available for your account." });
  }

  // Instructors see their assigned modules; admins see every module.
  const teacherView = req.user.isTeacher || req.user.isAdmin;
  const scope = req.user.isAdmin
    ? `JOIN (SELECT $1::int AS viewer) scope ON TRUE`
    : req.user.isTeacher
      ? `JOIN moduleTeachers scope ON scope.moduleID = m.moduleID AND scope.userID = $1`
      : `JOIN moduleStudents scope ON scope.moduleID = m.moduleID
         AND scope.userID = $1 AND scope.status = 'active'`;
  const studentJoin = teacherView
    ? `LEFT JOIN moduleStudents ms ON ms.moduleID = m.moduleID AND ms.status = 'active'
       AND ms.userID IN (SELECT userID FROM users WHERE student = TRUE)`
    : `LEFT JOIN moduleStudents ms ON ms.moduleID = m.moduleID
       AND ms.userID = $1 AND ms.status = 'active'`;

  const result = await pool.query(
    `SELECT m.moduleID, m.name AS moduleName,
            p.modulePageID AS quizID, p.quizTitle,
            (SELECT COUNT(*)::int
             FROM quizQuestions q
             WHERE q.modulePageID = p.modulePageID) AS questionCount,
            u.userID AS studentID,
            COALESCE(NULLIF(u.displayName, ''), u.username) AS studentName,
            u.email,
            latest.score, latest.maxScore, latest.submittedAt,
            latest.attemptCount,
            adj.grade AS adjustedGrade, adj.note AS adjustmentNote,
            adj.updatedAt AS adjustedAt,
            COALESCE(NULLIF(adjuster.displayName, ''), adjuster.username) AS adjustedByName
     FROM modules m
     ${scope}
     ${studentJoin}
     LEFT JOIN users u ON u.userID = ms.userID
     LEFT JOIN modulePages p
       ON p.moduleID = m.moduleID AND p.pageType = 'quiz' AND p.published = TRUE
     ${attemptColumns}
     LEFT JOIN moduleGradeAdjustments adj
       ON adj.moduleID = m.moduleID AND adj.userID = ms.userID
     LEFT JOIN users adjuster ON adjuster.userID = adj.updatedBy
     WHERE m.archived = FALSE
     ORDER BY m.moduleID, u.userID, p.modulePageOrder`,
    [req.user.id],
  );

  res.json({ modules: moduleRecords(result.rows, teacherView) });
});

async function adjustmentTarget(req, res) {
  const moduleId = toId(req.params.moduleId);
  const studentId = toId(req.params.studentId);
  if (!moduleId || !studentId) {
    res.status(404).json({ error: "Student not found in this module." });
    return null;
  }
  if (!(await canManageModule(req.user, moduleId))) {
    res.status(403).json({ error: "Only this module's instructors can adjust its grades." });
    return null;
  }
  const enrolled = await pool.query(
    `SELECT 1 FROM moduleStudents ms
     JOIN users u ON u.userID = ms.userID AND u.student = TRUE
     WHERE ms.moduleID = $1 AND ms.userID = $2 AND ms.status = 'active'`,
    [moduleId, studentId],
  );
  if (!enrolled.rowCount) {
    res.status(404).json({ error: "Student not found in this module." });
    return null;
  }
  return { moduleId, studentId };
}

router.put("/modules/:moduleId/students/:studentId/adjustment", async (req, res) => {
  const target = await adjustmentTarget(req, res);
  if (!target) return;
  const grade = req.body?.grade;
  const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
  if (typeof grade !== "number" || !Number.isFinite(grade) || grade < 0 || grade > 100) {
    return res.status(400).json({ error: "Enter a grade from 0 to 100." });
  }
  if (note.length > 500) {
    return res.status(400).json({ error: "Keep the note under 500 characters." });
  }
  const saved = await pool.query(
    `INSERT INTO moduleGradeAdjustments (moduleID, userID, grade, note, updatedBy, updatedAt)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (moduleID, userID) DO UPDATE
       SET grade = EXCLUDED.grade, note = EXCLUDED.note,
           updatedBy = EXCLUDED.updatedBy, updatedAt = NOW()
     RETURNING grade AS adjustedGrade, note AS adjustmentNote, updatedAt AS adjustedAt,
       (SELECT COALESCE(NULLIF(displayName, ''), username) FROM users WHERE userID = $5)
         AS adjustedByName`,
    [target.moduleId, target.studentId, Math.round(grade * 100) / 100, note, req.user.id],
  );
  res.json({ adjustment: describeAdjustment(saved.rows[0]) });
});

router.delete("/modules/:moduleId/students/:studentId/adjustment", async (req, res) => {
  const target = await adjustmentTarget(req, res);
  if (!target) return;
  await pool.query(
    "DELETE FROM moduleGradeAdjustments WHERE moduleID = $1 AND userID = $2",
    [target.moduleId, target.studentId],
  );
  res.json({ adjustment: null });
});

export default router;
