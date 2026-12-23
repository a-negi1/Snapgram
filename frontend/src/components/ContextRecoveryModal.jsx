import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { apiFetch } from "../api";
import { sampleVideoFrames } from "../videoContextFrames";
import { ContextIcon, PlusIcon } from "./Icons";
import "./ContextRecoveryModal.css";

const TYPES = ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime"];

function emphasis(text, prefix = "") {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={`${prefix}-${index}`}>{part.slice(2, -2)}</strong> : part);
}

function Explanation({ result }) {
  let offset = 0;
  return result.explanation.split("\n").map((line, index) => {
    const start = offset;
    offset += line.length + 1;
    if (!line.trim()) return null;
    const heading = /^#{1,3}\s+/.exec(line);
    const prefix = heading?.[0].length || 0;
    const pieces = [];
    let cursor = start + prefix;
    for (const citation of result.citations || []) {
      if (citation.endIndex <= cursor || citation.endIndex > start + line.length) continue;
      pieces.push(...emphasis(result.explanation.slice(cursor, citation.endIndex), cursor));
      for (const id of citation.sourceIds) {
        const source = result.sources.find(item => item.id === id);
        if (source) pieces.push(<sup key={`${citation.endIndex}-${id}`}><a href={source.url} target="_blank" rel="noopener noreferrer" aria-label={`Source ${id}: ${source.title}`}>[{id}]</a></sup>);
      }
      cursor = citation.endIndex;
    }
    pieces.push(...emphasis(result.explanation.slice(cursor, start + line.length), cursor));
    return heading ? <h3 key={index}>{pieces}</h3> : <p key={index}>{pieces}</p>;
  });
}

export default function ContextRecoveryModal({ target, onClose }) {
  const dialogRef = useRef(null);
  const readerRef = useRef(null);
  const fileRef = useRef(null);
  const resultRef = useRef(null);
  const stored = Boolean(target.postId || target.reelId);
  const [upload, setUpload] = useState(null);
  const [question, setQuestion] = useState("");
  const [request, setRequest] = useState(() => stored ? {
    payload: { postId: target.postId, reelId: target.reelId },
    videoSource: target.mediaType === "video" ? target.previewURL : null,
  } : null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(stored);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!upload?.objectURL) return;
    return () => URL.revokeObjectURL(upload.dataURL);
  }, [upload]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    const playing = [...document.querySelectorAll("video")].filter(video => !video.paused);
    playing.forEach(video => video.pause());
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      readerRef.current?.abort();
      dialog.close();
      document.body.style.overflow = previousOverflow;
      playing.forEach(video => { if (video.isConnected && !document.hidden) video.play().catch(() => {}); });
    };
  }, []);

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    async function explain() {
      const frameController = new AbortController();
      const frames = request.videoSource
        ? sampleVideoFrames(request.videoSource, AbortSignal.any([controller.signal, frameController.signal])).catch(() => [])
        : Promise.resolve([]);
      const send = fallbackFrames => request.videoFile && !fallbackFrames.length
        ? apiFetch(`/api/context/explain?question=${encodeURIComponent(request.payload.question || "")}`, {
          method: "POST", body: request.videoFile, headers: { "Content-Type": request.videoFile.type }, signal: controller.signal,
        })
        : apiFetch("/api/context/explain", {
          method: "POST", body: JSON.stringify({ ...request.payload, fallbackFrames }), signal: controller.signal,
        });
      try {
        if (request.payload.videoFramesOnly && !request.videoFile) {
          const fallbackFrames = await frames;
          controller.signal.throwIfAborted();
          if (!fallbackFrames.length) throw new Error("Could not read preview frames. Try an MP4 video playable in your browser.");
          return await send(fallbackFrames);
        }
        // Start analysis immediately; frame decoding runs alongside the request.
        try { return await send([]); }
        catch (err) {
          if (!request.videoSource || err.data?.code !== "VIDEO_FRAMES_REQUIRED") throw err;
          const fallbackFrames = await frames;
          controller.signal.throwIfAborted();
          if (!fallbackFrames.length) throw err;
          return await send(fallbackFrames);
        }
      } finally { frameController.abort(); }
    }
    explain().then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message || "Could not get an explanation. Please try again."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [request]);

  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [result]);

  function chooseFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";
    if (!TYPES.includes(file.type)) { setError("Choose a JPEG, PNG, WebP, MP4, WebM, or MOV file."); return; }
    const largeVideo = file.type.startsWith("video/") && file.size > 6 * 1024 * 1024;
    if (file.type.startsWith("video/") && file.size > 200 * 1024 * 1024) { setError("Choose a video up to 200 MB."); return; }
    if (!file.type.startsWith("video/") && file.size > 6 * 1024 * 1024) { setError("Choose an image under 6 MB."); return; }
    readerRef.current?.abort();
    const reader = new FileReader();
    readerRef.current = reader;
    setReading(true);
    setError("");
    setResult(null);
    if (largeVideo) {
      setUpload({ dataURL: URL.createObjectURL(file), objectURL: true, name: file.name, mediaType: "video", file });
      setReading(false);
      return;
    }
    reader.onload = () => {
      setUpload({ dataURL: reader.result, name: file.name, mediaType: file.type.startsWith("video/") ? "video" : "image" });
      setReading(false);
    };
    reader.onerror = () => { setError("Could not read this file. Please choose it again."); setReading(false); };
    reader.readAsDataURL(file);
  }

  function submit(event) {
    event.preventDefault();
    if (loading || reading || (!stored && !upload)) return;
    setError("");
    setResult(null);
    setLoading(true);
    setRequest({
      payload: {
        ...(stored ? { postId: target.postId, reelId: target.reelId } : upload.file ? { videoFramesOnly: true } : { mediaDataURL: upload.dataURL }),
        question: question.trim(),
      },
      videoSource: (stored ? target.mediaType : upload.mediaType) === "video" ? (stored ? target.previewURL : upload.dataURL) : null,
      videoFile: stored ? null : upload.file,
    });
  }

  const previewURL = stored ? target.previewURL : upload?.dataURL;
  const isVideo = (stored ? target.mediaType : upload?.mediaType) === "video";
  return createPortal(
    <dialog ref={dialogRef} className="context-dialog" aria-labelledby="context-title" onCancel={onClose}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="context-panel">
        <header className="context-header">
          <div><ContextIcon /><h2 id="context-title">Explain Context</h2></div>
          <button type="button" className="context-close" aria-label="Close explanation" onClick={onClose}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
          </button>
        </header>
        <div className="context-content">
          <p className="context-intro">Get the backstory, decode the joke, and understand the references.</p>
          {previewURL && <div className="context-preview">
            {isVideo ? <video src={previewURL} controls playsInline preload="metadata" /> : <img src={previewURL} alt={upload?.name || "Content being explained"} />}
            {(upload?.name || target.caption) && <p>{upload?.name || target.caption}</p>}
          </div>}
          {!previewURL && target.caption && <blockquote className="context-caption">{target.caption}</blockquote>}
          {!stored && <>
            <input ref={fileRef} type="file" accept={TYPES.join(",")} onChange={chooseFile} disabled={loading || reading} hidden />
            <button type="button" className={`context-upload ${upload ? "context-upload--compact" : ""}`} onClick={() => fileRef.current?.click()} disabled={loading || reading}>
              <PlusIcon /><strong>{reading ? "Reading file…" : upload ? "Choose another file" : "Upload a meme, screenshot, or short video"}</strong>
              {!upload && <span>Images up to 6 MB · MP4, WebM, or MOV videos up to 200 MB</span>}
            </button>
          </>}
          {upload?.file && <p className="context-evidence-note">The full video is uploaded to Gemini to analyze visuals, dialogue, and audio. Larger videos may take a few minutes.</p>}
          <form className="context-form" onSubmit={submit}>
            <label htmlFor="context-question">Anything specific you don’t understand? <span>(optional)</span></label>
            <textarea id="context-question" value={question} onChange={event => setQuestion(event.target.value)} maxLength={500} rows={2}
              placeholder="For example: What movie is this from, and why is it funny?" disabled={loading} />
            <div className="context-form-footer">
              <button type="submit" className="context-submit" disabled={loading || reading || (!stored && !upload)}>
                {loading ? "Explaining…" : error ? "Try again" : result ? "Explain again" : "Explain Context"}
              </button>
            </div>
          </form>
          {error && <p className="context-error" role="alert">{error}</p>}
          {loading && <div className="context-loading" role="status"><span className="context-spinner" /><div><strong>Finding the context…</strong><p>Reading the content and checking relevant sources. Videos may take a little longer.</p></div></div>}
          {result && <section ref={resultRef} className="context-result" aria-label="Context explanation" aria-live="polite">
            <p className="context-provenance">{result.grounded ? "Includes linked web evidence" : "AI interpretation · No linked web evidence"}</p>
            {result.mediaAnalysis === "sampled-frames" && <p className="context-evidence-note">This explanation uses sampled video frames. Audio, dialogue, and scenes between those frames were not analyzed.</p>}
            <div className="context-explanation"><Explanation result={result} /></div>
            {!result.grounded && <p className="context-evidence-note">No supporting web citations were returned. The origin and current popularity may be unverified.</p>}
            {result.sources.length > 0 && <div className="context-sources"><h3>Supporting sources</h3><ol>
              {result.sources.map(source => <li key={source.id}><a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a></li>)}
            </ol></div>}
            {result.searchSuggestionHtml && <iframe className="context-search-suggestions" title="Google Search suggestions" sandbox="allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={result.searchSuggestionHtml} />}
          </section>}
        </div>
      </div>
    </dialog>, document.body
  );
}
