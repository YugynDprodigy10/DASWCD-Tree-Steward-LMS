import { formatPercent, summarizeProgress, useGradebook } from "./useGradebook.js";


export default function AdminProgress({ user }) {
  const gradebook = useGradebook(user);
  if (gradebook.loading) return <p role="status">Loading student progress…</p>;
  if (gradebook.error) return <p className="notice" role="alert">{gradebook.error}</p>;
  const students = summarizeProgress(gradebook.modules);
  if (students.length === 0) {
    return <p className="helper">No students are enrolled in an active module yet.</p>;
  }
  return (
    <>
      <p className="helper">
        A module counts as complete once the student has taken every published
        quiz in it. The average uses module grades, including any instructor
        adjustments.
      </p>
      {students.map((student) => (
        <div className="student-progress" key={student.id}>
          <div>
            <strong>{student.name}</strong>
            <span className="helper">
              {student.email} · {student.completed} / {student.enrolled} modules complete
              · average {formatPercent(student.average)}
            </span>
          </div>
          <progress
            value={student.completed}
            max={Math.max(student.enrolled, 1)}
            aria-label={`${student.name} module completion`}
          />
        </div>
      ))}
    </>
  );
}
