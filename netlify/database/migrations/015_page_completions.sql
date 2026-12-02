-- Students mark lessons and announcements as complete, and can undo it.
-- (Quizzes count as complete once taken; that comes from quizAttempts.)
-- Rows go away with the page or the student, so deletes never get blocked.
CREATE TABLE IF NOT EXISTS pageCompletions (
    userID INT NOT NULL REFERENCES users(userID) ON DELETE CASCADE,
    modulePageID INT NOT NULL REFERENCES modulePages(modulePageID) ON DELETE CASCADE,
    completedAt TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (userID, modulePageID)
);
