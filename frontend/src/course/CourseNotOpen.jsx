import { courseNotOpenCopy } from "./notOpen.js";

// Shown on the course home page when a signed-in person has no modules to open:
// none released yet, none assigned, or the module list couldn't load.
export default function CourseNotOpen({ audience, email, error, onRetry, onBackToAdmin }) {
  const copy = courseNotOpenCopy(audience, error);

  return (
    <section className="empty-state course-not-open" aria-labelledby="course-not-open-title">
      <span aria-hidden="true">{error ? "!" : "🌱"}</span>
      <h2 id="course-not-open-title">{copy.title}</h2>
      <p>{copy.body}</p>
      {error && <p className="notice" role="alert">{error}</p>}
      <div className="course-not-open-actions">
        <button type="button" className="primary" onClick={onRetry}>
          {copy.action}
        </button>
        {audience === "admin" && onBackToAdmin && (
          <button type="button" className="secondary" onClick={onBackToAdmin}>
            Back to admin workspace
          </button>
        )}
      </div>
      {email && <small>Signed in as {email}</small>}
    </section>
  );
}
