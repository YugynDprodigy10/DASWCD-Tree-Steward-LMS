-- A teacher can set a student's grade for a module by hand (extra credit,
-- an excused question, a correction). The calculated grade is never
-- overwritten: the gradebook shows both, and clearing an adjustment brings
-- the calculated grade back.
CREATE TABLE IF NOT EXISTS moduleGradeAdjustments (
    moduleID   INT NOT NULL REFERENCES modules(moduleID),
    userID     INT NOT NULL REFERENCES users(userID),
    grade      NUMERIC(5,2) NOT NULL CHECK (grade >= 0 AND grade <= 100),
    note       TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
    updatedBy  INT REFERENCES users(userID),
    updatedAt  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (moduleID, userID)
);
