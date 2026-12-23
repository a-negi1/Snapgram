
export async function sampleVideoFrames(source, parentSignal) {
  const signal = AbortSignal.any([parentSignal, AbortSignal.timeout(20000)]);
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;
  function waitFor(event, action) {
    return new Promise((resolve, reject) => {
      function cleanup() {
        video.removeEventListener(event, ready);
        video.removeEventListener("error", failed);
        signal.removeEventListener("abort", aborted);
      }
      function ready() { cleanup(); resolve(); }
      function failed() { cleanup(); reject(new Error("Could not sample this video.")); }
      function aborted() { cleanup(); reject(signal.reason); }
      if (signal.aborted) { reject(signal.reason); return; }
      video.addEventListener(event, ready, { once: true });
      video.addEventListener("error", failed, { once: true });
      signal.addEventListener("abort", aborted, { once: true });
      try { action(); } catch (err) { cleanup(); reject(err); }
    });
  }
  try {
    await waitFor("loadedmetadata", () => { video.src = source; });
    if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) throw new Error("No video metadata.");
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Video sampling is unavailable.");
    const frames = [];
    for (const fraction of [0.08, 0.5, 0.9]) {
      await waitFor("seeked", () => { video.currentTime = Math.min(video.duration - 0.001, video.duration * fraction); });
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      let frame = canvas.toDataURL("image/jpeg", 0.65);
      if (frame.length > 349000) frame = canvas.toDataURL("image/jpeg", 0.35);
      if (frame.length > 349000) throw new Error("Video preview is too large.");
      frames.push(frame);
    }
    return frames;
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
  }
}
