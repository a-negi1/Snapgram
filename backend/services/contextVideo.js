const { mkdtemp, rm, stat } = require("node:fs/promises");
const { createWriteStream, createReadStream } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { setTimeout: delay } = require("node:timers/promises");
const { geminiKeys } = require("./aiKeys");
const { providerError } = require("./aiFailover");

const VIDEO_LIMIT = 200 * 1024 * 1024;
const VIDEO_TYPES = new Set(["video/mp4", "video/webm", "video/quicktime"]);
const API = "https://generativelanguage.googleapis.com";
const fail = (status, message) => Object.assign(new Error(message), { status });


async function prepareVideo(stream, mimeType, signal, credentials = geminiKeys()) {
  if (!VIDEO_TYPES.has(mimeType)) throw fail(400, "Choose an MP4, WebM, or MOV video.");
  if (!credentials.length) throw fail(503, "Full-video analysis needs a Gemini API key.");
  const directory = await mkdtemp(join(tmpdir(), "snapgram-context-"));
  const filename = join(directory, "video");
  let size = 0;
  let retained = false;
  try {
    const limiter = new Transform({ transform(chunk, _encoding, done) {
      size += chunk.length;
      done(size > VIDEO_LIMIT ? fail(413, "Choose a video up to 200 MB.") : null, chunk);
    } });
    await pipeline(stream, limiter, createWriteStream(filename), { signal });
    if (!(await stat(filename)).size) throw fail(400, "This video is empty.");
    let lastError;
    for (const [index, credential] of credentials.entries()) {
      signal.throwIfAborted();
      let file;
      let fileName;
      const headers = { "x-goog-api-key": credential.key };
      const cleanup = async () => {
        if (!fileName) return;
        try {
          const response = await fetch(`${API}/v1beta/${fileName}`, {
            method: "DELETE", headers, signal: AbortSignal.timeout(5000),
          });
          await response.body?.cancel();
        } catch { /* Provider files also expire automatically. */ }
      };
      try {
        const start = await fetch(`${API}/upload/v1beta/files`, {
          method: "POST", signal, redirect: "error", headers: { ...headers, "Content-Type": "application/json",
            "X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start",
            "X-Goog-Upload-Header-Content-Length": String(size), "X-Goog-Upload-Header-Content-Type": mimeType },
          body: JSON.stringify({ file: { display_name: "Snapgram context video" } }),
        });
        if (!start.ok) throw await providerError(start, "Gemini", { quotaScope: "context" });
        const uploadURL = new URL(start.headers.get("x-goog-upload-url"));
        await start.body?.cancel();
        if (uploadURL.protocol !== "https:" || uploadURL.hostname !== "generativelanguage.googleapis.com" || uploadURL.port) {
          throw fail(502, "Gemini returned an invalid upload address.");
        }
        const body = createReadStream(filename);
        let uploaded;
        try {
          uploaded = await fetch(uploadURL, {
            method: "POST", signal, redirect: "error", duplex: "half", body,
            headers: { "Content-Length": String(size), "Content-Type": mimeType,
              "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" },
          });
        } finally { body.destroy(); }
        if (!uploaded.ok) throw await providerError(uploaded, "Gemini", { quotaScope: "context" });
        file = (await uploaded.json()).file;
        if (!file?.name || !/^files\/[a-zA-Z0-9_-]+$/.test(file.name)) throw fail(502, "Gemini did not return a video file.");
        fileName = file.name;
        while (file.state === "PROCESSING") {
          await delay(2000, undefined, { signal });
          const response = await fetch(`${API}/v1beta/${fileName}`, { headers, signal, redirect: "error" });
          if (!response.ok) throw await providerError(response, "Gemini", { quotaScope: "context" });
          file = await response.json();
        }
        if (file.state !== "ACTIVE" || !file.uri) throw fail(503, "Gemini could not process this video.");
        retained = true;
        return {
          fileData: { mimeType, fileUri: file.uri }, credentialId: credential.id,
         
          retry: index + 1 < credentials.length
            ? () => prepareVideo(createReadStream(filename), mimeType, signal, credentials.slice(index + 1)) : null,
          cleanup: async () => {
            try { await cleanup(); }
            finally { await rm(directory, { recursive: true, force: true }); }
          },
        };
      } catch (err) {
        await cleanup();
        if (signal.aborted) throw err;
        lastError = err;
      }
    }
    throw lastError;
  } finally {
    if (!retained) await rm(directory, { recursive: true, force: true });
  }
}

module.exports = { prepareVideo, VIDEO_LIMIT, VIDEO_TYPES };
