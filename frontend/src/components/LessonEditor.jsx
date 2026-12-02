import { useEffect, useRef, useState } from "react";
import LessonContent from "./LessonContent";
import {
  initialLessonContent,
  lessonSummary,
  sanitizeLessonHtml,
} from "../materials/content.js";
import { fileError, materialsApiEnabled, pdfError } from "../materials/service.js";

const newText = () => ({ id: crypto.randomUUID(), type: "text", html: "<p></p>" });

function escapeHtml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function TextSection({ item, autoFocus, onChange }) {
  const editor = useRef(null);
  const startingHtml = useRef(item.html);
  useEffect(() => {
    if (!editor.current) return;
    editor.current.innerHTML = sanitizeLessonHtml(startingHtml.current);
    if (autoFocus) editor.current.focus();
  }, [autoFocus]);

  const save = () => onChange(sanitizeLessonHtml(editor.current?.innerHTML));
  const format = (command, value) => {
    editor.current?.focus();
    document.execCommand(command, false, value);
    save();
  };
  // Pasting from Word or a website brings hidden formatting, so paste plain text only.
  const pastePlainText = (event) => {
    event.preventDefault();
    const text = event.clipboardData.getData("text/plain");
    const html = text
      .split(/\r?\n\r?\n+/)
      .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\r?\n/g, "<br>")}</p>`)
      .join("");
    document.execCommand("insertHTML", false, html);
    save();
  };
  const keepFocus = (event) => event.preventDefault();

  return (
    <div className="lesson-text-editor">
      <div className="lesson-format-toolbar" role="group" aria-label="Text formatting">
        <label>
          Style
          <select defaultValue="p" onChange={(event) => format("formatBlock", event.target.value)}>
            <option value="p">Normal text</option>
            <option value="h2">Heading</option>
            <option value="h3">Smaller heading</option>
          </select>
        </label>
        <button type="button" className="secondary" onMouseDown={keepFocus} onClick={() => format("bold")}>
          <strong>Bold</strong>
        </button>
        <button type="button" className="secondary" onMouseDown={keepFocus} onClick={() => format("italic")}>
          <em>Italic</em>
        </button>
        <button type="button" className="secondary" onMouseDown={keepFocus} onClick={() => format("insertUnorderedList")}>
          Bulleted list
        </button>
        <button type="button" className="secondary" onMouseDown={keepFocus} onClick={() => format("insertOrderedList")}>
          Numbered list
        </button>
      </div>
      <div
        ref={editor}
        className="lesson-text-input"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label="Lesson text"
        aria-multiline="true"
        onInput={save}
        onPaste={pastePlainText}
      />
    </div>
  );
}

function AddBar({ label, onAddText, onAddPdf, onAddVideo = () => {} }) {
  return (
    <div className="lesson-add-bar" role="group" aria-label={label}>
      <button type="button" className="secondary" onClick={onAddText}>+ Add text</button>
      <button type="button" className="secondary" onClick={onAddPdf}>+ Add PDF</button>
      <button type="button" className="secondary" onClick={onAddVideo}>+ Add video</button>
    </div>
  );
}

// A full-page editor for learning materials. A lesson is an ordered list of
// text sections and PDFs; instructors add, reorder, and remove items, then
// save it as a draft or publish it to students.
export default function LessonEditor({ block, user, onSave, onClose, onDelete }) {
  const isNew = !block?.id;
  const [title, setTitle] = useState(block?.title || "");
  const [content, setContent] = useState(() => {
    const existing = initialLessonContent(block);
    return existing.length ? existing : [newText()];
  });
  const [focusId, setFocusId] = useState(null);
  const [removed, setRemoved] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [preview, setPreview] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const fileInput = useRef(null);
  const videoInput = useRef(null);
  const insertAfter = useRef(null);
  const heading = useRef(null);

  const existingResource = block?.resource || null;
  const unavailable = Boolean(user) && !materialsApiEnabled;
  const wasPublished = Boolean(block?.published);

  useEffect(() => {
    heading.current?.focus();
  }, [preview]);

  function insertItems(afterId, items) {
    setContent((current) => {
      if (afterId === "start") return [...items, ...current];
      const index = current.findIndex((item) => item.id === afterId);
      return index < 0
        ? [...current, ...items]
        : [...current.slice(0, index + 1), ...items, ...current.slice(index + 1)];
    });
  }

  function addText(afterId) {
    const item = newText();
    insertItems(afterId, [item]);
    setFocusId(item.id);
  }

  function choosePdf(afterId) {
    insertAfter.current = afterId;
    fileInput.current?.click();
  }

  function chooseVideo(afterId) {
    insertAfter.current = afterId;
    videoInput.current?.click();
  }

  function addVideo(file) {
    if (!file) return;
    const error = fileError(file);
    if (error) return setError(error);
    if (!file.type.startsWith("video/")) return setError("Choose an MP4 or WebM video.");
    const item = { id: crypto.randomUUID(), type: "video", name: file.name, file, transcript: "" };
    insertItems(insertAfter.current, [item]);
    setError("");
  }

  function addPdfs(files) {
    const selected = [...files];
    const invalid = selected.find((item) => pdfError(item));
    if (invalid) return setError(pdfError(invalid));
    insertItems(
      insertAfter.current,
      selected.map((item) => ({ id: crypto.randomUUID(), type: "pdf", name: item.name, file: item })),
    );
    setError("");
  }

  function move(index, offset) {
    setContent((current) => {
      const destination = index + offset;
      if (destination < 0 || destination >= current.length) return current;
      const next = [...current];
      [next[index], next[destination]] = [next[destination], next[index]];
      return next;
    });
  }

  function remove(index) {
    setRemoved({ item: content[index], index });
    setContent((current) => current.filter((_, position) => position !== index));
  }

  function undoRemove() {
    if (!removed) return;
    setContent((current) => [
      ...current.slice(0, removed.index),
      removed.item,
      ...current.slice(removed.index),
    ]);
    setRemoved(null);
  }

  async function removeLesson() {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await onDelete(block);
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }

  async function save(published) {
    if (busy || unavailable) return;
    setError("");
    if (!title.trim()) return setError("Give the lesson a title.");
    const hasText = content.some(
      (item) => item.type === "text" && item.html.replace(/<[^>]*>/g, "").trim(),
    );
    const hasMedia = content.some((item) => item.type === "pdf" || item.type === "video");
    if (!hasText && !hasMedia) return setError("Add some lesson text, a PDF, or a video before saving.");
    setBusy(true);
    try {
      await onSave(
        {
          id: block?.id,
          type: "Learning material",
          title: title.trim(),
          description: lessonSummary(content) || block?.description || "",
          published,
          resource: existingResource,
          content,
        },
        null,
        setProgress,
      );
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  if (preview) {
    return (
      <section className="lesson-page" aria-labelledby="lesson-page-title">
        <p className="lesson-preview-banner">This is what students will see.</p>
        <h1 id="lesson-page-title" ref={heading} tabIndex={-1}>
          {title || "Untitled lesson"}
        </h1>
        <LessonContent content={content} fallbackResource={existingResource} />
        <div className="lesson-save-bar">
          <button type="button" className="primary" onClick={() => setPreview(false)}>
            Back to editing
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="lesson-page" aria-labelledby="lesson-page-title" aria-busy={busy}>
      <button type="button" className="text-button" disabled={busy} onClick={onClose}>
        ← Back without saving
      </button>
      <h1 id="lesson-page-title" ref={heading} tabIndex={-1}>
        {isNew ? "New learning material" : "Edit learning material"}
      </h1>
      <p className="lesson-help">
        Write your lesson below. Use the buttons between sections to place text, PDFs, and videos in the order students should see them.
      </p>

      <label className="lesson-title-label" htmlFor="lesson-title">Lesson title</label>
      <input
        id="lesson-title"
        className="lesson-title-input"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={150}
        disabled={busy}
      />

      <input
        ref={videoInput}
        className="visually-hidden"
        type="file"
        accept="video/mp4,video/webm,.mp4,.webm"
        aria-label="Choose a video"
        onChange={(event) => {
          addVideo(event.target.files?.[0]);
          event.target.value = "";
        }}
      />

      <input
        ref={fileInput}
        className="visually-hidden"
        type="file"
        accept="application/pdf,.pdf"
        multiple
        aria-label="Choose PDF files"
        onChange={(event) => {
          addPdfs(event.target.files || []);
          event.target.value = "";
        }}
      />

      <fieldset className="lesson-sections" disabled={busy}>
        <legend className="visually-hidden">Lesson sections, in the order students will see them</legend>
        <AddBar
          label="Add at the beginning"
          onAddText={() => addText("start")}
          onAddPdf={() => choosePdf("start")}
          onAddVideo={() => chooseVideo("start")}
        />
        {content.map((item, index) => (
          <div key={item.id} className="lesson-section-wrap">
            <div className="lesson-editor-item">
              <div className="lesson-item-actions">
                <span>
                  Section {index + 1}:{" "}
              {item.type === "text" ? "Text" : item.type === "video" ? `Video – ${item.name || "Video"}` : `PDF – ${item.name || "Document"}`}
                </span>
                <button type="button" className="text-button" disabled={index === 0} onClick={() => move(index, -1)}>
                  Move up
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={index === content.length - 1}
                  onClick={() => move(index, 1)}
                >
                  Move down
                </button>
                <button type="button" className="text-button" onClick={() => remove(index)}>
                  Remove
                </button>
              </div>
              {item.type === "text" ? (
                <TextSection
                  item={item}
                  autoFocus={focusId === item.id}
                  onChange={(html) =>
                    setContent((current) => current.map((entry) => (entry.id === item.id ? { ...entry, html } : entry)))
                  }
                />
              ) : (
                <>
                  {/* the transcript is edited in the box below, so the preview leaves it out */}
                  <LessonContent content={[item.type === "video" ? { ...item, transcript: "" } : item]} />
                  {item.type === "video" && (
                    <label>
                      Video transcript (optional)
                      <textarea
                        rows={4}
                        maxLength={20000}
                        value={item.transcript || ""}
                        onChange={(event) => setContent((current) => current.map((entry) => entry.id === item.id ? { ...entry, transcript: event.target.value } : entry))}
                      />
                    </label>
                  )}
                </>
              )}
            </div>
            <AddBar
              label={`Add after section ${index + 1}`}
              onAddText={() => addText(item.id)}
              onAddPdf={() => choosePdf(item.id)}
              onAddVideo={() => chooseVideo(item.id)}
            />
          </div>
        ))}
      </fieldset>

      {removed && (
        <p role="status" className="lesson-undo">
          Section removed.{" "}
          <button type="button" className="text-button" onClick={undoRemove}>
            Undo
          </button>
        </p>
      )}

      {/* signed-in lessons are saved to the course for everyone, so no note is needed */}
      {(unavailable || !user) && (
        <p className="lesson-help">
          {unavailable
            ? "Shared file uploads are disabled for this deployment."
            : "In this demo, lessons are saved in this browser only."}
        </p>
      )}

      <div className="lesson-save-bar">
        {busy && (
          <div role="status" className="lesson-saving">
            {progress === 100 ? "Upload sent. Waiting for confirmation…" : "Saving…"}
            <progress aria-label="Upload progress" max="100" value={progress ?? undefined} />
          </div>
        )}
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
        {confirmingDelete && (
          <div role="alert" className="notice">
            <p>Delete “{block.title}”? Students will no longer see it, its PDFs and videos are deleted too, and this can't be undone.</p>
            <div className="dialog-actions">
              <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmingDelete(false)}>Keep it</button>
              <button type="button" className="primary" disabled={busy} onClick={removeLesson}>{busy ? "Deleting…" : "Delete lesson"}</button>
            </div>
          </div>
        )}
        <div className="lesson-save-buttons">
          {!isNew && onDelete && !confirmingDelete && (
            <button type="button" className="secondary" disabled={busy || unavailable} onClick={() => setConfirmingDelete(true)}>
              Delete lesson
            </button>
          )}
          <button type="button" className="secondary" disabled={busy} onClick={() => setPreview(true)}>
            Preview
          </button>
          <button type="button" className="secondary" disabled={busy || unavailable} onClick={() => save(false)}>
            {wasPublished ? "Unpublish and save as draft" : "Save as draft"}
          </button>
          <button type="button" className="primary" disabled={busy || unavailable} onClick={() => save(true)}>
            {wasPublished ? "Save changes" : "Publish to students"}
          </button>
        </div>
      </div>
    </section>
  );
}
