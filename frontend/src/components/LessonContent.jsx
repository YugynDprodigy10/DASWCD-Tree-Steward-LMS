import { sanitizeLessonHtml } from "../materials/content.js";

// Preview links for files chosen in the editor but not uploaded yet. One link per
// file, kept for the page's lifetime: revoking it on unmount broke the preview in
// development, where React mounts each component twice. A chosen file is read from
// disk, not copied into memory, so keeping the link is cheap.
const previewUrls = new WeakMap();
function fileUrl(item) {
  if (!item.file) return item.url || item.resource?.url || "";
  if (!previewUrls.has(item.file)) previewUrls.set(item.file, URL.createObjectURL(item.file));
  return previewUrls.get(item.file);
}

function InlinePdf({ item }) {
  const url = fileUrl(item);
  if (!url) return <p className="notice">PDF preview is unavailable.</p>;
  return (
    <figure className="lesson-pdf">
      <figcaption>{item.name || item.file?.name || "Lesson PDF"}</figcaption>
      <iframe title={`PDF preview: ${item.name || item.file?.name || "lesson document"}`} src={url} />
      <a href={url} target="_blank" rel="noreferrer">Open PDF in a new tab</a>
    </figure>
  );
}

export default function LessonContent({ content = [], fallbackResource, fallbackTranscript }) {
  const items = content.length ? content : fallbackResource ? [{ type: fallbackResource.kind === "video" ? "video" : "pdf", resource: fallbackResource, transcript: fallbackTranscript }] : [];
  if (!items.length) return <p className="notice">Your instructor has not added lesson content yet.</p>;
  return <div className="lesson-content">{items.map((item, index) => {
    if (item.type === "text") return <div className="lesson-text" key={item.id || index} dangerouslySetInnerHTML={{ __html: sanitizeLessonHtml(item.html) }} />;
    if (item.type === "video") return <VideoSection item={item} key={item.id || index} />;
    return <InlinePdf key={item.id || index} item={item} />;
  })}</div>;
}

function VideoSection({ item }) {
  const url = fileUrl(item);
  return <div className="lesson-video">
    {url ? <video controls preload="metadata" aria-label="Lesson video" src={url} /> : <p className="notice">Video preview is unavailable.</p>}
    {item.transcript && <><h3>Transcript</h3><p className="detail-copy">{item.transcript}</p></>}
  </div>;
}
