-- Until now nothing in the app enrolled students in modules, so students
-- invited on a live site have no enrollments and can't open any quiz or
-- announcement. Give every active student with no enrollment at all the
-- whole course, matching how new students are enrolled from now on.
-- Students who already have enrollments are left exactly as they are.
INSERT INTO moduleStudents (moduleID, userID, status)
SELECT m.moduleID, u.userID, 'active'
FROM users u
CROSS JOIN modules m
WHERE u.student = TRUE
  AND m.archived = FALSE
  AND NOT EXISTS (SELECT 1 FROM moduleStudents ms WHERE ms.userID = u.userID)
ON CONFLICT (moduleID, userID) DO NOTHING;
