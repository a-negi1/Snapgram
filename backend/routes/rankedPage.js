const { Types: { ObjectId } } = require("mongoose");

function decodeCursor(raw) {
  if (!raw) return null;
  try {
    const cursor = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (Number.isFinite(cursor.score) && /^[a-f0-9]{24}$/i.test(cursor.id) &&
        Number.isFinite(Date.parse(cursor.date)) &&
        (cursor.asOf === undefined || Number.isFinite(Date.parse(cursor.asOf)))) {
      return cursor;
    }
  } catch {
    // Invalid cursor format.
  }
  throw Object.assign(new Error("Invalid feed cursor"), { status: 400 });
}

async function rankedPage(model, { limit, cursor, filter = {}, includeSaves = false }) {
  const after = decodeCursor(cursor);
  const asOf = after?.asOf ? new Date(after.asOf) : new Date();
  const signals = [
    { $ifNull: ["$likeCount", 0] },
    { $multiply: [{ $ifNull: ["$commentCount", 0] }, 2] },
  ];
  const pipeline = [{ $match: { ...filter, createdAt: { $lte: asOf } } }];
  if (includeSaves) {
    pipeline.push({ $addFields: { saveCount: { $size: { $ifNull: ["$savedBy", []] } } } });
    signals.push({ $multiply: ["$saveCount", 3] });
  }
  const ageHours = { $divide: [{ $subtract: [asOf, "$createdAt"] }, 3_600_000] };
  const ageFactor = { $add: [ageHours, 2] };
  pipeline.push({ $addFields: {
    feedScore: { $divide: [{ $add: signals }, { $multiply: [ageFactor, { $sqrt: ageFactor }] }] },
  } });
  if (after) {
    const date = new Date(after.date);
    pipeline.push({ $match: { $or: [
      { feedScore: { $lt: after.score } },
      { feedScore: after.score, createdAt: { $lt: date } },
      { feedScore: after.score, createdAt: date, _id: { $lt: new ObjectId(after.id) } },
    ] } });
  }
  pipeline.push({ $sort: { feedScore: -1, createdAt: -1, _id: -1 } }, { $limit: limit + 1 });
  const data = await model.aggregate(pipeline);
  const hasMore = data.length > limit;
  let nextCursor = null;
  if (hasMore) {
    data.pop();
    const last = data[data.length - 1];
    nextCursor = Buffer.from(JSON.stringify({
      asOf, score: last.feedScore, date: last.createdAt, id: String(last._id),
    })).toString("base64url");
  }
  data.forEach((item) => delete item.feedScore);
  return { data, nextCursor, hasMore };
}

module.exports = rankedPage;
