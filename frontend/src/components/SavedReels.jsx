import { useCallback, useState, useEffect, useRef } from "react";
import { apiFetch } from "../api";
import { useCursorPagination } from "../hooks/useCursorPagination";
import ReelCard from "./ReelCard";

export default function SavedReels({ currentUser, currentUserProfile, onProfileClick, posts, postsLoading, postsLoadingMore, postsHasMore, postsError, loadMorePosts, postsSentinelRef, onPostClick }) {
  const fetchSaved = useCallback((cursor) =>
    apiFetch(`/api/reels/saved?limit=10${cursor ? `&cursor=${cursor}` : ""}`), []);
  const { items, loading, loadingMore, error, hasMore, loadMore, sentinelRef } = useCursorPagination(fetchSaved);
  const [selected, setSelected] = useState(null);
  const dialogRef = useRef(null);
  const [removed, setRemoved] = useState(() => new Set());
  const visible = [
    ...items.filter((reel) => !removed.has(reel._id)).map((item) => ({ item, kind: "reel" })),
    ...posts.map((item) => ({ item, kind: "post" })),
  ].sort((a, b) => new Date(b.item.createdAt) - new Date(a.item.createdAt));

  useEffect(() => {
    if (!selected) return;
    const dialog = dialogRef.current;
    dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [selected]);

  function removeReel(id) {
    setSelected(null);
    setRemoved((previous) => new Set([...previous, id]));
  }

  return (
    <div className="saved-reels">
      <div className="profile-grid">
        {visible.map(({ item, kind }) => (
          <button type="button" className="profile-grid-item saved-reel-thumbnail" key={`${kind}-${item._id}`}
            onClick={() => kind === "reel" ? setSelected(item) : onPostClick(item)}
            aria-label={`Open saved ${kind} by ${item.username}`}>
            {kind === "reel" || item.mediaType === "video" ? (
              <>
                <video src={kind === "reel" ? item.videoURL : item.imageURL} preload="metadata" muted playsInline aria-hidden="true" />
                <span className="saved-reel-play" aria-hidden="true">?</span>
              </>
            ) : <img src={item.imageURL} alt={item.caption || "Saved post"} />}
          </button>
        ))}
      </div>
      {selected && (
        <dialog ref={dialogRef} className="saved-reel-dialog" onClose={() => setSelected(null)}
          onClick={(event) => { if (event.target === event.currentTarget) setSelected(null); }}
          aria-label={`Reel by ${selected.username}`}>
          <div className="saved-reel-viewer">
            <button type="button" className="saved-reel-close" autoFocus
              aria-label="Close reel" onClick={() => setSelected(null)}>?</button>
            <ReelCard key={selected._id} reel={selected} currentUser={currentUser} currentUserProfile={currentUserProfile}
              onProfileClick={(uid) => { setSelected(null); onProfileClick(uid); }}
              onReelDeleted={removeReel}
              onSaveChange={(id, saved) => { if (!saved) removeReel(id); }} />
          </div>
        </dialog>
      )}
      {(loading || loadingMore || postsLoading || postsLoadingMore) && <div className="loading-spinner">Loading saved items...</div>}
      {!loading && !postsLoading && !error && !postsError && !hasMore && !postsHasMore && visible.length === 0 && (
        <div className="empty-state"><h3>No saved items</h3><p>Posts and reels you save will appear here.</p></div>
      )}
      {hasMore && <div ref={sentinelRef} style={{ height: 1 }} />}
      {postsHasMore && <div ref={postsSentinelRef} style={{ height: 1 }} />}
      {postsError && <button onClick={loadMorePosts}>Could not load saved posts. Retry</button>}
      {error && <button onClick={loadMore}>Could not load saved reels. Retry</button>}
    </div>
  );
}
