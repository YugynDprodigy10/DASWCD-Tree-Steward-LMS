-- Retakes were removed: every quiz is taken exactly once. Quizzes that had
-- retakes turned on go back to one attempt. Every attempt already submitted
-- is kept, and the gradebook keeps using each student's latest attempt.
-- The maxAttempts column stays (live databases already have it), always 1.
UPDATE modulePages SET maxAttempts = 1 WHERE maxAttempts <> 1;
