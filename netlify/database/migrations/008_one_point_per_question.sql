UPDATE quizQuestions
SET points = 1
WHERE points <> 1;

UPDATE quizAttempts attempt
SET score = (
      SELECT COUNT(*)::int
      FROM quizAttemptAnswers answer
      JOIN quizAnswerChoices choice
        ON choice.choiceID = answer.choiceID
       AND choice.questionID = answer.questionID
       AND choice.isCorrect = TRUE
      WHERE answer.attemptID = attempt.attemptID
    ),
    maxScore = (
      SELECT COUNT(*)::int
      FROM quizQuestions question
      WHERE question.modulePageID = attempt.modulePageID
    )
WHERE attempt.submittedAt IS NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'quiz_questions_one_point'
          AND conrelid = 'quizquestions'::regclass
    ) THEN
        ALTER TABLE quizQuestions
            ADD CONSTRAINT quiz_questions_one_point CHECK (points = 1);
    END IF;
END;
$$;
