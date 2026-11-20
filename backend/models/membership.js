const toggleMembership = (field, uid) => {
  const members = { $ifNull: [`$${field}`, []] };
  const user = { $literal: uid };
  return { $set: { [field]: {
    $cond: [
      { $in: [user, members] },
      { $setDifference: [members, [user]] },
      { $concatArrays: [members, [user]] },
    ],
  } } };
};

function toggleLike(model, id, uid) {
  return model.findByIdAndUpdate(id, [
    toggleMembership("likes", uid),
    { $set: { likeCount: { $size: "$likes" } } },
  ], { new: true });
}

module.exports = { toggleMembership, toggleLike };
