const router = require("express").Router();
const { authenticate } = require("../middleware/auth");
const Post = require("../models/Post");
const Reel = require("../models/Reel");
const { explainContext, inlineMedia, storedMedia, validateFrames, ensureConfigured, fail } = require("../services/contextRecovery");


const usage = new Map();
const WINDOW_MS = 10 * 60 * 1000;

router.post("/explain", authenticate, async (req, res) => {
  let slot;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35000);
  const disconnected = () => { if (!res.writableEnded) controller.abort(); };
  res.on("close", disconnected);
  try {
    const { postId, reelId, mediaDataURL, question = "" } = req.body || {};
    if ([postId, reelId, mediaDataURL].filter(value => value !== undefined).length !== 1) {
      throw fail(400, "Choose one post, reel, or uploaded file to explain.");
    }
    if (typeof question !== "string" || question.length > 500) throw fail(400, "Keep your question under 500 characters.");
    for (const id of [postId, reelId]) {
      if (id !== undefined && (typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id))) throw fail(400, "Invalid post or reel ID.");
    }
    ensureConfigured();
    const fallbackFrames = validateFrames(req.body.fallbackFrames);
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

    let media;
    let caption = "";
    if (mediaDataURL !== undefined) {
      media = inlineMedia(mediaDataURL);
    } else {
      const item = await (postId ? Post : Reel).findById(postId || reelId).select(postId ? "imageURL mediaType caption" : "videoURL caption").lean();
      if (!item) throw fail(404, "This post or reel is no longer available.");
      caption = String(item.caption || "").slice(0, 3000);
      const mediaURL = postId ? item.imageURL : item.videoURL;
      if (mediaURL) media = await storedMedia(mediaURL, Boolean(reelId) || item.mediaType === "video", controller.signal);
      if (!media && !caption.trim()) throw fail(400, "This post has no content to explain.");
    }
    const result = await explainContext({ media, caption, question: question.trim(), fallbackFrames, signal: controller.signal });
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
  }
});

module.exports = router;
