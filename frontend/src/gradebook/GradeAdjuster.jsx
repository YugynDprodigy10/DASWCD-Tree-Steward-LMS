import { useState } from "react";
import { quizRequest } from "../quiz/service.js";
import { formatPercent } from "./useGradebook.js";

// Lets a module's instructor (or an admin) set a student's module grade by
// hand, with an optional note, or clear it to go back to the calculated grade.
export default function GradeAdjuster({ user, module, student, onSaved }) {
  const [open, setOpen] = useState(false);
  const [grade, setGrade] = useState(
    student.adjustment ? String(student.adjustment.grade) : "",
  );
  const [note, setNote] = useState(student.adjustment?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = `/gradebook/modules/${module.moduleId}/students/${student.studentId}/adjustment`;

  async function run(action) {
    setBusy(true);
    setError("");
    try {
      await action();
      setOpen(false);
      onSaved();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        className="secondary gradebook-adjust"
        aria-label={`${student.adjustment ? "Edit adjustment" : "Adjust grade"} for ${student.name} in ${module.moduleName}`}
        onClick={() => setOpen(true)}
      >
        {student.adjustment ? "Edit adjustment" : "Adjust grade"}
      </button>
    );
  }

  const id = `adjust-${module.moduleId}-${student.studentId}`;
  return (
    <form
      className="gradebook-adjust-form"
      onSubmit={(event) => {
        event.preventDefault();
        const value = Number(grade);
        if (grade.trim() === "" || !Number.isFinite(value) || value < 0 || value > 100) {
          setError("Enter a grade from 0 to 100.");
          return;
        }
        run(() => quizRequest(user, path, "PUT", { grade: value, note }));
      }}
    >
      <label htmlFor={`${id}-grade`}>Adjusted grade (%)</label>
      <input
        id={`${id}-grade`}
        type="number"
        min="0"
        max="100"
        step="0.01"
        value={grade}
        onChange={(event) => setGrade(event.target.value)}
      />
      <label htmlFor={`${id}-note`}>Note for the student (optional)</label>
      <input
        id={`${id}-note`}
        maxLength={500}
        value={note}
        placeholder="e.g. Excused question 3"
        onChange={(event) => setNote(event.target.value)}
      />
      <small>Calculated grade: {formatPercent(student.calculatedGrade)}</small>
      {error && <p className="notice" role="alert">{error}</p>}
      <div className="gradebook-adjust-actions">
        <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        {student.adjustment && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => run(() => quizRequest(user, path, "DELETE"))}
          >
            Use calculated grade
          </button>
        )}
        <button type="button" className="secondary" disabled={busy} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
