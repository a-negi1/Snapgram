const router = require("express").Router();
const { authenticate } = require("../middleware/auth");
const Post = require("../models/Post");
const Reel = require("../models/Reel");
const { explainContext, inlineMedia, storedMedia, validateFrames, ensureConfigured, fail } = require("../services/contextRecovery");
const { prepareVideo, VIDEO_LIMIT, VIDEO_TYPES } = require("../services/contextVideo");


const usage = new Map();
const WINDOW_MS = 10 * 60 * 1000;

router.post("/explain", authenticate, async (req, res) => {
  let slot;
  let media;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 240000);
  const disconnected = () => { if (!res.writableEnded) controller.abort(); };
  res.on("close", disconnected);
  try {
    const contentType = req.headers?.["content-type"]?.split(";")[0].trim();
    const uploadedVideo = VIDEO_TYPES.has(contentType);
    if (uploadedVideo && Number(req.headers["content-length"]) > VIDEO_LIMIT) throw fail(413, "Choose a video up to 200 MB.");
    const { postId, reelId, mediaDataURL, videoFramesOnly = false, question = "" } = req.body || {};
    if (typeof videoFramesOnly !== "boolean") throw fail(400, "Invalid video analysis mode.");
    if ([postId, reelId, mediaDataURL, ...(videoFramesOnly ? [true] : []), ...(uploadedVideo ? [true] : [])].filter(value => value !== undefined).length !== 1) {
      throw fail(400, "Choose one post, reel, or uploaded file to explain.");
    }
    const userQuestion = uploadedVideo ? req.query.question || "" : question;
    if (typeof userQuestion !== "string" || userQuestion.length > 500) throw fail(400, "Keep your question under 500 characters.");
    for (const id of [postId, reelId]) {
      if (id !== undefined && (typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id))) throw fail(400, "Invalid post or reel ID.");
    }
    ensureConfigured();
    const fallbackFrames = validateFrames(req.body?.fallbackFrames);
    if (videoFramesOnly && !fallbackFrames.length) throw fail(400, "Provide video preview frames to explain this video.");
    const now = Date.now();
    for (const [uid, item] of usage) if (!item.active && item.reset <= now) usage.delete(uid);
    const uid = req.user.uid;
    let current = usage.get(uid);
    if (current?.active || (current?.reset > now && current.count >= 10) || (!current && usage.size >= 10000)) {
      res.set("Retry-After", String(Math.max(1, Math.ceil(((current?.reset || now + 60000) - now) / 1000))));
      throw fail(429, "Please wait before requesting another explanation. You can make 10 requests every 10 minutes.");
    }
    current = current && current.reset > now ? current : { count: 0, reset: now + WINDOW_MS };
    current.active = true;
    current.count += 1;
    usage.set(uid, current);
    slot = current;

    let sampledVideo = videoFramesOnly;
    let caption = "";
    if (uploadedVideo) {
      try { media = await prepareVideo(req, contentType, controller.signal); }
      catch (err) {
        if (controller.signal.aborted || [400, 413, 422].includes(err.status)) throw err;
        throw Object.assign(fail(503, "Full-video analysis is unavailable. Video preview frames are needed."), { code: "VIDEO_FRAMES_REQUIRED" });
      }
    } else if (videoFramesOnly) {
      
    } else if (mediaDataURL !== undefined) {
      media = inlineMedia(mediaDataURL);
    } else {
      const item = await (postId ? Post : Reel).findById(postId || reelId).select(postId ? "imageURL mediaType caption" : "videoURL caption").lean();
      if (!item) throw fail(404, "This post or reel is no longer available.");
      caption = String(item.caption || "").slice(0, 3000);
      const mediaURL = postId ? item.imageURL : item.videoURL;
      const isVideo = Boolean(reelId) || item.mediaType === "video";
      if (isVideo && fallbackFrames.length) {
        sampledVideo = true;
      } else if (mediaURL) {
        try { media = await storedMedia(mediaURL, isVideo, controller.signal); }
        catch (err) {
          if (!isVideo || controller.signal.aborted || (![413, 422, 503].includes(err.status) && err.name !== "TimeoutError")) throw err;
          if (!fallbackFrames.length) throw Object.assign(fail(503, "Video preview frames are needed to explain this clip."), { code: "VIDEO_FRAMES_REQUIRED" });
          sampledVideo = true;
        }
      }
      if (!media && !sampledVideo && !caption.trim()) throw fail(400, "This post has no content to explain.");
    }
    let result;
    while (true) {
      try {
        result = await explainContext({ media, sampledVideo, caption, question: userQuestion.trim(), fallbackFrames, signal: controller.signal });
        break;
      } catch (err) {
        if (!media?.retry || controller.signal.aborted || err.code !== "VIDEO_FRAMES_REQUIRED") throw err;
        const previous = media;
        try { media = await previous.retry(); }
        catch (retryError) {
          if (controller.signal.aborted || retryError.status === 422) throw retryError;
          throw Object.assign(retryError, { code: "VIDEO_FRAMES_REQUIRED" });
        } finally { await previous.cleanup(); }
      }
    }
    res.set("Cache-Control", "no-store").json(result);
  } catch (err) {
    if (res.destroyed) return;
    const aborted = controller.signal.aborted;
    res.status(aborted ? 504 : err.status || 503).json({
      error: aborted ? "This explanation took too long. Try a shorter clip or try again." : err.status ? err.message : "Could not explain this content. Please try again.",
      ...(err.code === "VIDEO_FRAMES_REQUIRED" && { code: err.code }),
    });
  } finally {
    clearTimeout(timeout);
    res.off("close", disconnected);
    if (slot) slot.active = false;
    await media?.cleanup?.();
  }
});

module.exports = router;
