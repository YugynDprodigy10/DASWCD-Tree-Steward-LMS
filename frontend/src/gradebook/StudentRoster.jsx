import { formatPercent, moduleComplete, useGradebook } from "./useGradebook.js";
import "./gradebook.css";

// The instructor's Students page: everyone actively enrolled in this module,
// with their quiz progress and module grade.
export default function StudentRoster({ user, moduleId, moduleTitle }) {
  const gradebook = useGradebook(user);
  if (!user) {
    return (
      <section className="gradebook-empty">
        <h2>Your roster appears here once you sign in.</h2>
        <p>The demo has no real student records.</p>
      </section>
    );
  }
  if (gradebook.loading) return <p role="status">Loading students…</p>;
  if (gradebook.error) return <p className="notice" role="alert">{gradebook.error}</p>;

  const module = gradebook.modules.find((item) => item.moduleId === moduleId);
  if (!module) {
    return (
      <section className="gradebook-empty">
        <h2>You’re not assigned to {moduleTitle || "this module"}.</h2>
        <p>Rosters are shown for the modules you teach. Ask an administrator to assign you.</p>
      </section>
    );
  }
  const students = module.students ?? [];
  const finished = students.filter((student) => moduleComplete(module, student)).length;

  return (
    <div className="gradebook">
      <p className="gradebook-note">
        {students.length} {students.length === 1 ? "student is" : "students are"} enrolled
        in {module.moduleName}. {module.quizCount > 0
          ? `${finished} of ${students.length} have taken every published quiz.`
          : "No quizzes are published in this module yet."}
      </p>
      <section className="gradebook-module">
        <h2>{module.moduleName}</h2>
        {students.length === 0 ? (
          <p className="muted">No active students are enrolled in this module.</p>
        ) : (
          <div className="gradebook-scroll" tabIndex={0} role="region" aria-label={`Students in ${module.moduleName}`}>
            <table className="roster-table">
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Quizzes taken</th>
                  <th scope="col">Module grade</th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => (
                  <tr key={student.studentId}>
                    <th scope="row">
                      <span>{student.name}</span>
                      <small>{student.email}</small>
                    </th>
                    <td>
                      {student.completedQuizCount}/{module.quizCount}
                      {moduleComplete(module, student) && <small>Complete</small>}
                    </td>
                    <td>
                      <strong>{formatPercent(student.grade)}</strong>
                      {student.adjustment && (
                        <small className="gradebook-adjusted">Adjusted in the gradebook</small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
