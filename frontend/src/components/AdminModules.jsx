import { useState } from "react";
import Modal from "./Modal";
import { adminRequest } from "../admin/service";

export default function AdminModules({
  modules,
  instructors,
  user,
  onChange,
  onAssign,
  onNotice,
}) {
  const [editor, setEditor] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [savingArchive, setSavingArchive] = useState(false);
  const [audience, setAudience] = useState("Administrator");
  const live = Boolean(user?.getAccessTokenSilently);
  const visible = modules.filter((module) => {
    if (audience !== "Administrator" && module.archived) return false;
    return audience === "Administrator" ||
      (audience === "Student"
        ? module.studentsVisible
        : module.instructorsVisible);
  });

  async function save(values) {
    try {
      let updated;
      if (live) {
        const response = editor.id
          ? await adminRequest(user, `/admin/modules/${editor.id}`, "PATCH", values)
          : await adminRequest(user, "/admin/modules", "POST", values);
        updated = response.module;
      } else if (editor.id) {
        updated = { ...editor, ...values };
      } else {
        updated = {
          ...values,
          id: Math.max(0, ...modules.map((module) => module.id)) + 1,
          studentsVisible: false,
          instructorsVisible: false,
          archived: false,
          teacherIds: [],
        };
      }

      if (editor.id) {
        onChange(modules.map((module) =>
          module.id === editor.id
            ? { ...module, ...updated, teacherIds: module.teacherIds || [], instructors: module.instructors || [] }
            : module,
        ));
      } else {
        onChange([...modules, updated]);
      }
      onNotice(
        editor.id
          ? "Module details saved."
          : "Module added, hidden from students and instructors until you release it.",
      );
      setEditor(null);
    } catch (error) {
      throw error;
    }
  }

  async function toggle(module, field) {
    try {
      const updated = live
        ? (await adminRequest(
            user,
            `/admin/modules/${module.id}/visibility`,
            "PATCH",
            { [field]: !module[field] },
          )).module
        : { ...module, [field]: !module[field] };
      onChange(modules.map((item) =>
        item.id === module.id ? { ...item, ...updated } : item,
      ));
      onNotice(
        `${module.title} is now ${updated[field] ? "visible to" : "hidden from"} ${field === "studentsVisible" ? "all students" : "instructors"}${live ? "." : " in the module preview."}`,
      );
    } catch (error) {
      onNotice(error.message, true);
    }
  }

  async function setArchived(module, archived) {
    setSavingArchive(true);
    try {
      const updated = live
        ? (await adminRequest(
            user,
            `/admin/modules/${module.id}`,
            "PATCH",
            { archived },
          )).module
        : { ...module, archived };
      onChange(modules.map((item) =>
        item.id === module.id
          ? { ...item, ...updated, teacherIds: item.teacherIds || [], instructors: item.instructors || [] }
          : item,
      ));
      onNotice(archived
        ? `${module.title} archived. Its learning history is retained.`
        : `${module.title} restored.`);
      setArchiveTarget(null);
    } catch (error) {
      onNotice(error.message, true);
    } finally {
      setSavingArchive(false);
    }
  }

  return (
    <>
      <div className="module-management-toolbar">
        <div>
          <h2>Course modules</h2>
          <p className="muted">
            Add and edit module details, control who can see them, and archive
            modules that are no longer in use. Changes are saved to the LMS.
          </p>
        </div>
        <button className="primary" onClick={() => setEditor({})}>
          + Add module
        </button>
      </div>
      <div className="audience-control">
        <label htmlFor="module-audience">Preview module visibility</label>
        <select
          id="module-audience"
          value={audience}
          onChange={(event) => setAudience(event.target.value)}
        >
          <option>Administrator</option>
          <option>Student</option>
          <option>Instructor</option>
        </select>
        <p className="helper">
          {audience === "Administrator"
            ? "Administrators can manage active and archived modules."
            : `${audience} catalog preview: only active modules released to this audience are listed.`}
        </p>
      </div>
      <p role="status" className="helper">
        {visible.length} of {modules.length} modules shown
      </p>
      <section className="admin-module-list" aria-label="Course modules">
        {visible.map((module) => (
          <article className="admin-panel" key={module.id}>
            <span className="eyebrow">
              MODULE {String(module.id).padStart(2, "0")}
              {module.archived ? " · ARCHIVED" : ""}
            </span>
            <h2>{module.title}</h2>
            <p>{module.description || "No description yet."}</p>
            {audience === "Administrator" && (
              <>
                <fieldset className="visibility-controls" disabled={module.archived}>
                  <legend>Who can see this module?</legend>
                  <label>
                    <span>
                      All students
                      <small>{module.studentsVisible ? "Visible" : "Hidden"}</small>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      aria-label={`Visible to students: ${module.title}`}
                      checked={Boolean(module.studentsVisible)}
                      onChange={() => toggle(module, "studentsVisible")}
                    />
                  </label>
                  <label>
                    <span>
                      Instructors
                      <small>{module.instructorsVisible ? "Visible" : "Hidden"}</small>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      aria-label={`Visible to instructors: ${module.title}`}
                      checked={Boolean(module.instructorsVisible)}
                      onChange={() => toggle(module, "instructorsVisible")}
                    />
                  </label>
                </fieldset>
                <p className="helper">
                  Assigned instructors:{" "}
                  {instructors
                    .filter((instructor) =>
                      live
                        ? (module.teacherIds || []).includes(instructor.id)
                        : instructor.modules.includes(module.id),
                    )
                    .map((instructor) => instructor.name)
                    .join(", ") || "None"}
                </p>
                <div className="admin-actions">
                  {module.archived ? (
                    <button
                      className="secondary"
                      onClick={() => setArchived(module, false)}
                      disabled={savingArchive}
                    >
                      Restore module
                    </button>
                  ) : (
                    <>
                      <button className="secondary" onClick={() => setEditor(module)}>
                        Edit module
                      </button>
                      <button
                        className="text-button"
                        onClick={() => onAssign(
                          module,
                          live
                            ? module.teacherIds || []
                            : instructors
                                .filter((instructor) => instructor.modules.includes(module.id))
                                .map((instructor) => instructor.id),
                        )}
                      >
                        Assign instructors
                      </button>
                      <button className="text-button" onClick={() => setArchiveTarget(module)}>
                        Archive module
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </article>
        ))}
      </section>
      {!visible.length && (
        <div className="empty-state">
          <h2>{audience === "Administrator" ? "No modules yet." : "No modules released yet."}</h2>
          <p>
            {audience === "Administrator"
              ? "Add a module to start organizing the course."
              : "Switch back to Administrator to choose what this audience can see."}
          </p>
        </div>
      )}
      {editor && (
        <ModuleEditor
          module={editor}
          existing={modules}
          onSave={save}
          onClose={() => setEditor(null)}
        />
      )}
      {archiveTarget && (
        <Modal
          title="Archive this module?"
          onClose={() => !savingArchive && setArchiveTarget(null)}
        >
          <p>
            <strong>{archiveTarget.title}</strong> will be removed from student
            and instructor catalogs. Its pages, assignments, and learning history
            will stay in the database. You can restore it later.
          </p>
          <div className="dialog-actions">
            <button
              type="button"
              className="secondary"
              onClick={() => setArchiveTarget(null)}
              disabled={savingArchive}
            >
              Cancel
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => setArchived(archiveTarget, true)}
              disabled={savingArchive}
            >
              {savingArchive ? "Archiving…" : "Archive module"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

function ModuleEditor({ module, existing, onSave, onClose }) {
  const [title, setTitle] = useState(module.title || "");
  const [description, setDescription] = useState(module.description || "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <Modal title={module.id ? "Edit module" : "Add a course module"} onClose={onClose}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (!title.trim()) {
            setError("Enter a module title.");
            return;
          }
          if (existing.some((item) =>
            item.id !== module.id &&
            item.title.trim().toLowerCase() === title.trim().toLowerCase(),
          )) {
            setError("A module with that title already exists.");
            return;
          }
          setSaving(true);
          setError("");
          try {
            await onSave({ title: title.trim(), description: description.trim() });
          } catch (saveError) {
            setError(saveError.message || "Unable to save this module.");
          } finally {
            setSaving(false);
          }
        }}
      >
        <label htmlFor="module-title">Module title</label>
        <input
          id="module-title"
          required
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <label htmlFor="module-description">Description</label>
        <textarea
          id="module-description"
          rows={4}
          maxLength={1000}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        {!module.id && (
          <p className="notice">
            New modules start hidden from students and instructors. Release them when ready.
          </p>
        )}
        {error && <p className="notice" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button className="secondary" type="button" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="primary" type="submit" disabled={saving}>
            {saving ? "Saving…" : module.id ? "Save module" : "Add module"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

