export function formatScore(attempt) {
  if (!attempt) return "Not taken yet";
  const percentage =
    attempt.maxScore > 0
      ? ` (${Math.round((attempt.score / attempt.maxScore) * 100)}%)`
      : "";
  return `${attempt.score} / ${attempt.maxScore} points${percentage}`;
}
