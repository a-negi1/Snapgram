const { toggleLike, toggleMembership } = require("../models/membership");
const rankedPage = require("./rankedPage");
const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const { Types: { ObjectId } } = mongoose;
const Reel = require("../models/Reel");
const { authenticate } = require("../middleware/auth");

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 30;

function parseLimit(raw) {
  const n = parseInt(raw);
  if (!n || n < 1) return DEFAULT_LIMIT;
  return Math.min(n, MAX_LIMIT);
}

router.get(["/feed", "/explore"], authenticate, async (req, res, next) => {
  try {
    res.json(await rankedPage(Reel, {
      limit: parseLimit(req.query.limit),
      cursor: req.query.cursor,
      includeSaves: true,
    }));
  } catch (err) {
    next(err);
  }
});

router.get("/saved", authenticate, async (req, res, next) => {
  try {
    const limit = parseLimit(req.query.limit);
    const query = { savedBy: req.user.uid };
    if (req.query.cursor) {
      if (!/^[a-f0-9]{24}$/i.test(req.query.cursor)) {
        return res.status(400).json({ error: "Invalid cursor" });
      }
      query._id = { $lt: new ObjectId(req.query.cursor) };
    }
    const data = await Reel.find(query).sort({ _id: -1 }).limit(limit + 1);
    const hasMore = data.length > limit;
    if (hasMore) data.pop();
    res.json({ data, hasMore, nextCursor: hasMore ? data[data.length - 1]._id : null });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/save", authenticate, async (req, res, next) => {
  try {
    if (!/^[a-f0-9]{24}$/i.test(req.params.id)) {
      return res.status(400).json({ error: "Invalid reel ID" });
    }
    const reel = await Reel.findByIdAndUpdate(req.params.id, [
      toggleMembership("savedBy", req.user.uid),
    ], { new: true });
    if (!reel) return res.status(404).json({ error: "Reel not found" });
    res.json({ saved: reel.savedBy.includes(req.user.uid) });
  } catch (err) {
    next(err);
  }
});

router.get("/user/:uid", authenticate, async (req, res) => {
  try {
    const limit = parseLimit(req.query.limit);
    const cursor = req.query.cursor || null;

    const query = { uid: req.params.uid };

    if (cursor) query._id = { $lt: new ObjectId(cursor) };

    const data = await Reel.find(query)
      .sort({ _id: -1 })
      .limit(limit);

    const nextCursor = data.length === limit ? data[data.length - 1]._id : null;
    const hasMore = data.length === limit;

    res.json({ data, nextCursor, hasMore });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/", authenticate, async (req, res) => {
  try {
    const { videoURL, caption, username, photoURL } = req.body;
    if (!videoURL) return res.status(400).json({ error: "videoURL is required" });

    const reel = await Reel.create({
      uid: req.user.uid,
      username: username || "user",
      photoURL: photoURL || "",
      videoURL,
      caption: caption?.trim() || "",
    });

    res.status(201).json(reel);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/:id/like", authenticate, async (req, res) => {
  try {
    const uid = req.user.uid;
    const reel = await toggleLike(Reel, req.params.id, uid);
    if (!reel) return res.status(404).json({ error: "Reel not found" });
    const liked = reel.likes.includes(uid);

    req.app.io.emit("reel-updated", {
      reelId: reel._id.toString(),
      likeCount: reel.likeCount,
      likes: reel.likes,
    });

    res.json({ liked, likeCount: reel.likeCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete("/:id", authenticate, async (req, res) => {
  try {
    const reel = await Reel.findById(req.params.id);
    if (!reel) return res.status(404).json({ error: "Reel not found" });
    if (reel.uid !== req.user.uid) return res.status(403).json({ error: "Forbidden" });

    await reel.deleteOne();

    req.app.io.emit("reel-deleted", { reelId: req.params.id });

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
