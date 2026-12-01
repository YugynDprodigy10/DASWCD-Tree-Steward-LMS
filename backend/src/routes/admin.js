import { Router } from "express";
import {
  Auth0ServiceError,
  createAuth0User,
  deleteAuth0User,
  sendPasswordSetupEmail,
} from "../auth/auth0Management.js";
import pool from "../db/pool.js";
import requireUser from "../middleware/requireUser.js";

const router = Router();
router.use(requireUser, (req, res, next) => {
  if (!req.user.isAdmin) {
    return res.status(403).json({ error: "Administrator access is required." });
  }
  next();
});

const roleColumns = {
  student: ["Student", "student"],
  instructor: ["Instructor", "teacher"],
  administrator: ["Administrator", "administrator"],
};

function toId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Sets which modules a student is enrolled in. An empty list means every
// active (unarchived) module, so a new student gets the whole course.
// Modules left out are marked inactive rather than deleted, which keeps the
// student's quiz scores and history tied to the module.
async function setStudentEnrollment(client, userId, moduleIds) {
  const targetIds = moduleIds.length
    ? moduleIds
    : (await client.query(
        "SELECT moduleID FROM modules WHERE archived = FALSE ORDER BY moduleID",
      )).rows.map((row) => row.moduleid);
  for (const moduleId of targetIds) {
    await client.query(
      `INSERT INTO moduleStudents (moduleID, userID, status)
       VALUES ($1, $2, 'active')
       ON CONFLICT (moduleID, userID) DO UPDATE SET status = 'active'`,
      [moduleId, userId],
    );
  }
  await client.query(
    `UPDATE moduleStudents SET status = 'inactive'
     WHERE userID = $1 AND status = 'active' AND NOT (moduleID = ANY($2::int[]))`,
    [userId, targetIds],
  );
  return targetIds;
}

function describeModule(row, instructors = []) {
  return {
    id: row.moduleid,
    title: row.name,
    description: row.description ?? "",
    studentsVisible: row.studentsvisible,
    instructorsVisible: row.instructorsvisible,
    archived: row.archived ?? false,
    instructors,
    teacherIds: instructors.map((instructor) => instructor.id),
  };
}

async function inTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

router.get("/modules", async (req, res, next) => {
  try {
    const [moduleResult, teacherResult, assignmentResult] = await Promise.all([
      pool.query(
        `SELECT moduleID, name, description, studentsVisible, instructorsVisible, archived
         FROM modules ORDER BY moduleID`,
      ),
      pool.query(
        `SELECT userID, COALESCE(NULLIF(displayName, ''), username) AS name,
                email
         FROM users WHERE teacher = TRUE
         ORDER BY name, userID`,
      ),
      pool.query(
        `SELECT moduleID, userID FROM moduleTeachers ORDER BY moduleID, userID`,
      ),
    ]);

    const teachers = teacherResult.rows.map((row) => ({
      id: row.userid,
      name: row.name,
      email: row.email,
    }));
    const teachersById = new Map(teachers.map((teacher) => [teacher.id, teacher]));
    const assignments = new Map();
    for (const row of assignmentResult.rows) {
      const teacher = teachersById.get(row.userid);
      if (!teacher) continue;
      const assigned = assignments.get(row.moduleid) ?? [];
      assigned.push(teacher);
      assignments.set(row.moduleid, assigned);
    }

    return res.json({
      modules: moduleResult.rows.map((module) =>
        describeModule(module, assignments.get(module.moduleid) ?? []),
      ),
      teachers,
    });
  } catch (error) {
    return next(error);
  }
});


function validateModule(body, creating = false) {
  const values = {};
  if (creating || Object.hasOwn(body ?? {}, "title")) {
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    if (!title || title.length > 120) {
      return { error: "Enter a module title between 1 and 120 characters." };
    }
    values.title = title;
  }
  if (creating || Object.hasOwn(body ?? {}, "description")) {
    const description = typeof body?.description === "string" ? body.description.trim() : "";
    if (description.length > 1000) {
      return { error: "Module descriptions must be 1,000 characters or less." };
    }
    values.description = description;
  }
  if (Object.hasOwn(body ?? {}, "archived")) {
    if (typeof body.archived !== "boolean") {
      return { error: "Archive status must be true or false." };
    }
    values.archived = body.archived;
  }
  if (creating) values.archived = false;
  if (Object.keys(values).length === 0) {
    return { error: "Choose a title or description to update." };
  }
  return values;
}

router.post("/modules", async (req, res, next) => {
  const values = validateModule(req.body, true);
  if (values.error) return res.status(400).json({ error: values.error });
  try {
    const module = await inTransaction(async (client) => {
      const result = await client.query(
        `INSERT INTO modules (name, description, studentsVisible,
                              instructorsVisible, archived)
         VALUES ($1, $2, FALSE, FALSE, FALSE)
         RETURNING moduleID, name, description, studentsVisible,
                   instructorsVisible, archived`,
        [values.title, values.description],
      );
      // The course is one program, so every active student joins new modules.
      // Students still only see it once an admin releases it to students.
      await client.query(
        `INSERT INTO moduleStudents (moduleID, userID, status)
         SELECT $1, userID, 'active' FROM users WHERE student = TRUE
         ON CONFLICT (moduleID, userID) DO NOTHING`,
        [result.rows[0].moduleid],
      );
      return result.rows[0];
    });
    return res.status(201).json({ module: describeModule(module) });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ error: "A module with that title already exists." });
    }
    return next(error);
  }
});

router.patch("/modules/:moduleId", async (req, res, next) => {
  const moduleId = toId(req.params.moduleId);
  if (!moduleId) return res.status(404).json({ error: "Module not found." });
  const values = validateModule(req.body);
  if (values.error) return res.status(400).json({ error: values.error });

  const columns = { title: "name", description: "description", archived: "archived" };
  const updates = Object.entries(values);
  const setClause = updates
    .map(([field], index) => `${columns[field]} = $${index + 1}`)
    .join(", ");
  try {
    const result = await pool.query(
      `UPDATE modules SET ${setClause}
       WHERE moduleID = $${updates.length + 1}
       RETURNING moduleID, name, description, studentsVisible,
                 instructorsVisible, archived`,
      [...updates.map(([, value]) => value), moduleId],
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Module not found." });
    return res.json({ module: describeModule(result.rows[0]) });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ error: "A module with that title already exists." });
    }
    return next(error);
  }
});

router.patch("/modules/:moduleId/teachers", async (req, res, next) => {
  const moduleId = toId(req.params.moduleId);
  const { teacherIds } = req.body ?? {};
  if (!moduleId) return res.status(404).json({ error: "Module not found." });
  if (
    !Array.isArray(teacherIds) ||
    teacherIds.some((id) => !Number.isInteger(id) || id <= 0) ||
    new Set(teacherIds).size !== teacherIds.length
  ) {
    return res.status(400).json({ error: "Choose valid instructor assignments." });
  }

  try {
    const updated = await inTransaction(async (client) => {
      const moduleResult = await client.query(
        `SELECT moduleID, name, description, studentsVisible, instructorsVisible, archived
         FROM modules WHERE moduleID = $1 FOR UPDATE`,
        [moduleId],
      );
      if (!moduleResult.rows[0]) return null;

      const teacherResult = await client.query(
        "SELECT userID FROM users WHERE teacher = TRUE AND userID = ANY($1)",
        [teacherIds],
      );
      if (teacherResult.rowCount !== teacherIds.length) {
        return { invalidTeachers: true };
      }

      await client.query("DELETE FROM moduleTeachers WHERE moduleID = $1", [moduleId]);
      for (const teacherId of teacherIds) {
        await client.query(
          "INSERT INTO moduleTeachers (moduleID, userID) VALUES ($1, $2)",
          [moduleId, teacherId],
        );
      }
      return { module: moduleResult.rows[0] };
    });

    if (!updated) return res.status(404).json({ error: "Module not found." });
    if (updated.invalidTeachers) {
      return res.status(400).json({ error: "Choose existing instructor accounts." });
    }

    const instructors = teacherIds.length
      ? await pool.query(
          `SELECT userID, COALESCE(NULLIF(displayName, ''), username) AS name,
                  email
           FROM users WHERE teacher = TRUE AND userID = ANY($1)
           ORDER BY name, userID`,
          [teacherIds],
        )
      : { rows: [] };
    return res.json({
      module: describeModule(
        updated.module,
        instructors.rows.map((row) => ({
          id: row.userid,
          name: row.name,
          email: row.email,
        })),
      ),
    });
  } catch (error) {
    return next(error);
  }
});

router.patch("/modules/:moduleId/visibility", async (req, res, next) => {
  const moduleId = toId(req.params.moduleId);
  const body = req.body ?? {};
  const hasStudentsVisible = Object.hasOwn(body, "studentsVisible");
  const hasInstructorsVisible = Object.hasOwn(body, "instructorsVisible");
  if (!moduleId) return res.status(404).json({ error: "Module not found." });
  if (
    (!hasStudentsVisible && !hasInstructorsVisible) ||
    (hasStudentsVisible && typeof body.studentsVisible !== "boolean") ||
    (hasInstructorsVisible && typeof body.instructorsVisible !== "boolean")
  ) {
    return res.status(400).json({ error: "Choose valid module visibility settings." });
  }

  try {
    const result = await pool.query(
      `UPDATE modules
       SET studentsVisible = COALESCE($2, studentsVisible),
           instructorsVisible = COALESCE($3, instructorsVisible)
       WHERE moduleID = $1
       RETURNING moduleID, name, studentsVisible, instructorsVisible`,
      [
        moduleId,
        hasStudentsVisible ? body.studentsVisible : null,
        hasInstructorsVisible ? body.instructorsVisible : null,
      ],
    );
    if (!result.rows[0]) {
      return res.status(404).json({ error: "Module not found." });
    }
    const row = result.rows[0];
    return res.json({
      module: {
        id: row.moduleid,
        title: row.name,
        studentsVisible: row.studentsvisible,
        instructorsVisible: row.instructorsvisible,
      },
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/people", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT u.userID, u.displayName, u.username, u.email,
              u.student, u.teacher, u.administrator,
              COALESCE(
                array_agg(DISTINCT CASE
                  WHEN u.teacher THEN mt.moduleID
                  WHEN u.student OR (NOT u.teacher AND NOT u.administrator)
                    THEN ms.moduleID
                  ELSE NULL
                END) FILTER (WHERE CASE
                  WHEN u.teacher THEN mt.moduleID
                  WHEN u.student OR (NOT u.teacher AND NOT u.administrator)
                    THEN ms.moduleID
                  ELSE NULL
                END IS NOT NULL),
                ARRAY[]::int[]
              ) AS moduleIds
       FROM users u
       LEFT JOIN moduleTeachers mt ON mt.userID = u.userID
       LEFT JOIN moduleStudents ms ON ms.userID = u.userID AND ms.status = 'active'
       WHERE u.auth0InvitePending = FALSE
       GROUP BY u.userID
       ORDER BY COALESCE(NULLIF(u.displayName, ''), u.username), u.userID`,
    );
    return res.json({
      people: result.rows.map((row) => ({
        id: row.userid,
        name: row.displayname || row.username,
        email: row.email,
        role: row.administrator
          ? "Administrator"
          : row.teacher
            ? "Instructor"
            : "Student",
        student: row.student,
        status:
          row.student || row.teacher || row.administrator ? "Active" : "Retired",
        modules: row.moduleids,
      })),
    });
  } catch (error) {
    return next(error);
  }
});

router.patch("/people/:userId/retirement", async (req, res, next) => {
  const userId = toId(req.params.userId);
  const { retired } = req.body ?? {};
  if (!userId) return res.status(404).json({ error: "Student not found." });
  if (typeof retired !== "boolean") {
    return res.status(400).json({ error: "Choose whether the student is retired." });
  }

  try {
    const updated = await inTransaction(async (client) => {
      const current = await client.query(
        `SELECT student, teacher, administrator
         FROM users WHERE userID = $1 FOR UPDATE`,
        [userId],
      );
      const user = current.rows[0];
      if (!user) return null;
      if (user.teacher || user.administrator) return { conflict: true };

      const student = !retired;
      if (user.student !== student) {
        await client.query(
          "UPDATE users SET student = $2 WHERE userID = $1",
          [userId, student],
        );
      }
      return { student };
    });

    if (!updated) return res.status(404).json({ error: "Student not found." });
    if (updated.conflict) {
      return res.status(409).json({ error: "Only student-only accounts can be retired here." });
    }
    return res.json({
      person: {
        id: userId,
        student: updated.student,
        status: updated.student ? "Active" : "Retired",
      },
    });
  } catch (error) {
    return next(error);
  }
});

router.patch("/people/:userId/access", async (req, res, next) => {
  const userId = toId(req.params.userId);
  const { role, moduleIds } = req.body ?? {};
  if (!userId) return res.status(404).json({ error: "Person not found." });
  if (
    !Object.hasOwn(roleColumns, role) ||
    !Array.isArray(moduleIds) ||
    moduleIds.some((id) => !Number.isInteger(id) || id <= 0) ||
    new Set(moduleIds).size !== moduleIds.length ||
    (role === "administrator" && moduleIds.length > 0)
  ) {
    return res.status(400).json({ error: "Choose a valid role and module assignment." });
  }

  try {
    const updated = await inTransaction(async (client) => {
      const current = await client.query(
        `SELECT student, teacher, administrator
         FROM users WHERE userID = $1 FOR UPDATE`,
        [userId],
      );
      if (!current.rows[0]) return null;

      const previous = current.rows[0];
      if (userId === req.user.id && role !== "administrator") {
        return { conflict: "You cannot remove your own administrator access." };
      }
      if (
        previous.administrator &&
        role !== "administrator"
      ) {
        // Lock every administrator row, so two admins removing each other's
        // access at the same moment can't leave the LMS with no administrator.
        const admins = await client.query(
          "SELECT userID FROM users WHERE administrator = TRUE ORDER BY userID FOR UPDATE",
        );
        const remainingAdmins = admins.rows.filter((row) => row.userid !== userId);
        if (remainingAdmins.length === 0) {
          return { conflict: "At least one administrator account must remain." };
        }
      }

      if (moduleIds.length) {
        const modules = await client.query(
          "SELECT moduleID FROM modules WHERE moduleID = ANY($1)",
          [moduleIds],
        );
        if (modules.rowCount !== moduleIds.length) {
          return { invalidModules: true };
        }
      }

      const student = role === "student";
      const teacher = role === "instructor";
      const administrator = role === "administrator";
      await client.query(
        `UPDATE users
         SET student = $2, teacher = $3, administrator = $4
         WHERE userID = $1`,
        [userId, student, teacher, administrator],
      );

      await client.query("DELETE FROM moduleTeachers WHERE userID = $1", [userId]);
      for (const moduleId of teacher ? moduleIds : []) {
        await client.query(
          "INSERT INTO moduleTeachers (moduleID, userID) VALUES ($1, $2)",
          [moduleId, userId],
        );
      }

      if (student) {
        // An empty list keeps the student's current modules; someone who has
        // never been enrolled (for example a former instructor) gets the
        // whole course, like a newly invited student.
        const hasEnrollment = await client.query(
          "SELECT 1 FROM moduleStudents WHERE userID = $1 LIMIT 1",
          [userId],
        );
        if (moduleIds.length || !hasEnrollment.rowCount) {
          await setStudentEnrollment(client, userId, moduleIds);
        }
      }
      const assignedModules = teacher
        ? moduleIds
        : student
          ? (
              await client.query(
                `SELECT moduleID FROM moduleStudents
                 WHERE userID = $1 AND status = 'active'
                 ORDER BY moduleID`,
                [userId],
              )
            ).rows.map((row) => row.moduleid)
          : [];

      return {
        person: {
          id: userId,
          role: roleColumns[role][0],
          student,
          status: "Active",
          modules: assignedModules,
        },
      };
    });

    if (!updated) return res.status(404).json({ error: "Person not found." });
    if (updated.conflict) return res.status(409).json({ error: updated.conflict });
    if (updated.invalidModules) {
      return res.status(400).json({ error: "Choose existing modules." });
    }
    return res.json({ person: updated.person });
  } catch (error) {
    return next(error);
  }
});

function validateInvite(body) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const role = body?.role;
  const moduleIds = body?.moduleIds ?? [];
  if (!name || name.length > 100) {
    return { error: "Enter a name between 1 and 100 characters." };
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Enter a valid email address." };
  }
  if (!Object.hasOwn(roleColumns, role)) {
    return { error: "Choose a valid account role." };
  }
  if (!Array.isArray(moduleIds) ||
      moduleIds.some((id) => !Number.isInteger(id) || id <= 0) ||
      new Set(moduleIds).size !== moduleIds.length ||
      (role === "administrator" && moduleIds.length > 0)) {
    return { error: "Choose valid module assignments for this person." };
  }
  return { name, email, role, moduleIds };
}

async function existingEmail(email) {
  const result = await pool.query(
    "SELECT 1 FROM users WHERE LOWER(email) = $1 LIMIT 1",
    [email],
  );
  return result.rowCount > 0;
}

async function createInvite(req, res, next) {
  const invite = validateInvite(req.body);
  if (invite.error) return res.status(400).json({ error: invite.error });
  const [displayRole, roleColumn] = roleColumns[invite.role];

  try {
    if (await existingEmail(invite.email)) {
      return res.status(409).json({ error: "An LMS account already uses this email address." });
    }

    if (invite.moduleIds.length) {
      const modules = await pool.query(
        "SELECT moduleID FROM modules WHERE moduleID = ANY($1)",
        [invite.moduleIds],
      );
      if (modules.rowCount !== invite.moduleIds.length) {
        return res.status(400).json({ error: "One or more selected modules do not exist." });
      }
    }

    const auth0UserId = await createAuth0User(invite);
    let client;
    try {
      client = await pool.connect();
    } catch (error) {
      try {
        await deleteAuth0User(auth0UserId);
      } catch (cleanupError) {
        console.error("Could not remove the Auth0 user after the LMS database connection failed:", cleanupError.message);
      }
      return next(error);
    }
    let transactionOpen = false;
    let user;
    let enrolledModuleIds = invite.moduleIds;
    try {
      await client.query("BEGIN");
      transactionOpen = true;
      const result = await client.query(
        `INSERT INTO users
           (username, displayName, email, auth0Sub, auth0InvitePending,
            student, teacher, administrator)
         VALUES ($1, $2, $1, $3, TRUE, $4, $5, $6)
         RETURNING userID, username, displayName, email, student, teacher, administrator`,
        [
          invite.email,
          invite.name,
          auth0UserId,
          roleColumn === "student",
          roleColumn === "teacher",
          roleColumn === "administrator",
        ],
      );
      user = result.rows[0];
      if (invite.role === "instructor") {
        for (const moduleId of invite.moduleIds) {
          await client.query(
            "INSERT INTO moduleTeachers (moduleID, userID) VALUES ($1, $2)",
            [moduleId, user.userid],
          );
        }
      }
      if (invite.role === "student") {
        enrolledModuleIds = await setStudentEnrollment(client, user.userid, invite.moduleIds);
      }
      await client.query("COMMIT");
      transactionOpen = false;
    } catch (error) {
      if (transactionOpen) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          console.error("Could not roll back the LMS account transaction:", rollbackError.message);
        }
      }
      try {
        await deleteAuth0User(auth0UserId);
      } catch (cleanupError) {
        console.error("Could not remove the Auth0 user after LMS account creation failed:", cleanupError.message);
      }
      if (error.code === "23505") {
        return res.status(409).json({ error: "An LMS account already uses this email address." });
      }
      return next(error);
    } finally {
      client.release();
    }

    let emailSent = true;
    let emailError;
    try {
      await sendPasswordSetupEmail(invite.email);
    } catch (error) {
      if (!(error instanceof Auth0ServiceError)) return next(error);
      emailSent = false;
      emailError = error.message;
    }

    return res.status(201).json({
      invitation: {
        id: user.userid,
        name: user.displayname,
        email: user.email,
        role: displayRole,
        modules: enrolledModuleIds,
        status: "Pending",
        auth0Managed: true,
      },
      emailSent,
      ...(emailError ? { emailError } : {}),
    });
  } catch (error) {
    if (error instanceof Auth0ServiceError) {
      if (error.status === 409) {
        return res.status(409).json({ error: "An Auth0 account already uses this email address." });
      }
      return res.status(503).json({ error: error.message });
    }
    return next(error);
  }
}

router.get("/invitations", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT u.userID, u.displayName, u.email, u.student, u.teacher,
              u.administrator, mt.moduleID
       FROM users u
       LEFT JOIN LATERAL (
         SELECT moduleID FROM moduleTeachers WHERE userID = u.userID AND u.teacher
         UNION
         SELECT moduleID FROM moduleStudents
         WHERE userID = u.userID AND u.student AND status = 'active'
       ) mt ON TRUE
       WHERE u.auth0InvitePending = TRUE
       ORDER BY u.displayName, mt.moduleID`,
    );
    const invitations = [];
    for (const row of result.rows) {
      let invitation = invitations.at(-1);
      if (!invitation || invitation.id !== row.userid) {
        const role = row.administrator
          ? "Administrator"
          : row.teacher
            ? "Instructor"
            : "Student";
        invitation = {
          id: row.userid,
          name: row.displayname,
          email: row.email,
          role,
          modules: [],
          status: "Pending",
          auth0Managed: true,
        };
        invitations.push(invitation);
      }
      if (row.moduleid !== null) invitation.modules.push(row.moduleid);
    }
    return res.json({ invitations });
  } catch (error) {
    return next(error);
  }
});

router.post("/invitations", createInvite);

router.post("/invitations/:userId/resend", async (req, res, next) => {
  const userId = Number(req.params.userId);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: "Choose a valid invitation." });
  }
  try {
    const result = await pool.query(
      `SELECT email FROM users
       WHERE userID = $1 AND auth0InvitePending = TRUE`,
      [userId],
    );
    if (!result.rows[0]) {
      return res.status(404).json({ error: "This account has already completed setup or is unavailable." });
    }
    await sendPasswordSetupEmail(result.rows[0].email);
    return res.json({ emailSent: true });
  } catch (error) {
    if (error instanceof Auth0ServiceError) {
      return res.status(503).json({ error: error.message });
    }
    return next(error);
  }
});

export default router;

