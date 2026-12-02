import GradeAdjuster from "./GradeAdjuster.jsx";
import { formatPercent, useGradebook } from "./useGradebook.js";
import "./gradebook.css";

function formatScore(quiz) {
  if (quiz.percentage === null) return "Not attempted";
  return `${quiz.score}/${quiz.maxScore} · ${formatPercent(quiz.percentage)}`;
}

function AdjustedNote({ adjustment, calculatedGrade, audience }) {
  if (!adjustment) return null;
  return (
    <small className="gradebook-adjusted">
      {audience === "student" ? "Adjusted by your instructor" : "Adjusted"}
      {` · calculated ${formatPercent(calculatedGrade)}`}
      {adjustment.note ? ` · “${adjustment.note}”` : ""}
    </small>
  );
}

export default function Gradebook({ user, role }) {
  const current = useGradebook(user);
  if (current.loading) return <p role="status">Loading gradebook…</p>;
  if (current.error) return <p className="notice" role="alert">{current.error}</p>;
  if (!user) {
    return (
      <section className="gradebook-empty">
        <h2>Official grades are not available in the demo.</h2>
        <p>Sign in with an enrolled student or assigned instructor account to view quiz grades.</p>
      </section>
    );
  }
  if (current.modules.length === 0) {
    return (
      <section className="gradebook-empty">
        <h2>No gradebook modules yet.</h2>
        <p>
          {role === "teacher"
            ? "You are not assigned to a module with an active student roster."
            : "You are not actively enrolled in a module yet."}
        </p>
      </section>
    );
  }

  return (
    <div className="gradebook">
      <p className="gradebook-note">
        Each question is worth one point, and each quiz is taken once. The
        module grade is based on points earned across all published quizzes
        and appears after every published quiz has been taken. Instructors can
        adjust a module grade; the calculated grade is always kept.
      </p>
      {current.modules.map((module) => (
        <section className="gradebook-module" key={module.moduleId}>
          <h2>{module.moduleName}</h2>
          <p className="muted">
            {module.quizCount} published {module.quizCount === 1 ? "quiz" : "quizzes"}
          </p>
          {role === "teacher" ? (
            module.students.length === 0 ? (
              <p className="muted">No active students are enrolled in this module.</p>
            ) : (
              <div className="gradebook-scroll" tabIndex={0} role="region" aria-label={`Grades for ${module.moduleName}`}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Student</th>
                      {module.quizzes.map((quiz) => (
                        <th scope="col" key={quiz.quizId}>{quiz.title}</th>
                      ))}
                      <th scope="col">Module grade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {module.students.map((student) => (
                      <tr key={student.studentId}>
                        <th scope="row">
                          <span>{student.name}</span>
                          <small>{student.email}</small>
                        </th>
                        {student.quizzes.map((quiz) => (
                          <td key={quiz.quizId}>{formatScore(quiz)}</td>
                        ))}
                        <td>
                          <strong>{formatPercent(student.grade)}</strong>
                          {student.grade === null && module.quizCount > 0 && (
                            <small>
                              {student.completedQuizCount}/{module.quizCount} quizzes complete
                            </small>
                          )}
                          <AdjustedNote
                            adjustment={student.adjustment}
                            calculatedGrade={student.calculatedGrade}
                          />
                          <GradeAdjuster
                            key={`${student.studentId}-${student.adjustment?.updatedAt ?? "none"}`}
                            user={user}
                            module={module}
                            student={student}
                            onSaved={current.reload}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <>
              <p className="gradebook-module-grade">
                Module grade: <strong>{formatPercent(module.grade)}</strong>
                {module.grade === null && module.quizCount > 0 && (
                  <span>
                    {module.completedQuizCount}/{module.quizCount} quizzes complete
                  </span>
                )}
                <AdjustedNote
                  adjustment={module.adjustment}
                  calculatedGrade={module.calculatedGrade}
                  audience="student"
                />
              </p>
              {module.quizCount === 0 ? (
                <p className="muted">No published quizzes count toward this module yet.</p>
              ) : (
                <ul className="gradebook-quiz-list">
                  {module.quizzes.map((quiz) => (
                    <li key={quiz.quizId}>
                      <span>{quiz.title}</span>
                      <span>{formatScore(quiz)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      ))}
    </div>
  );
}
