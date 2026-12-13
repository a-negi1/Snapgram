import { useState, useEffect, useRef, useCallback } from "react";

export function useCursorPagination(fetchFn) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState(null);

  const nextCursorRef = useRef(null);
  const fetchingRef = useRef(false);
  const generationRef = useRef(0);
  const fetchFnRef = useRef(fetchFn);
  useEffect(() => { fetchFnRef.current = fetchFn; }, [fetchFn]);


  const [sentinelEl, setSentinelEl] = useState(null);
  const sentinelRef = useCallback((node) => {
    setSentinelEl(node);
  }, []);

  const doFetch = useCallback(async (cursor, isInitial) => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    const generation = generationRef.current;
    setError(null);

    if (isInitial) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }

    try {
      const result = await fetchFnRef.current(cursor);
      if (generation !== generationRef.current) return;
      const { data = [], nextCursor = null, hasMore: more = false } = result || {};

      setItems((prev) => {
        if (isInitial) return data;
        const existingIds = new Set(prev.map((i) => String(i._id)));
        const fresh = data.filter((i) => !existingIds.has(String(i._id)));
        return [...prev, ...fresh];
      });

      nextCursorRef.current = nextCursor;
      setHasMore(more);
    } catch (err) {
      if (generation !== generationRef.current) return;
      console.error("[useCursorPagination] fetch error:", err);
      setError(err.message || "Failed to load. Tap to retry.");
    } finally {
      if (generation === generationRef.current) {
        setLoading(false);
        setLoadingMore(false);
        fetchingRef.current = false;
      }
    }
  }, []);

  const loadMore = useCallback(() => {
    if (!hasMore || fetchingRef.current) return;
    doFetch(nextCursorRef.current, false);
  }, [hasMore, doFetch]);

  const reset = useCallback(() => {
    generationRef.current++;
    setLoadingMore(false);
    nextCursorRef.current = null;
    setItems([]);
    setHasMore(true);
    setError(null);
    fetchingRef.current = false;
    doFetch(null, true);
  }, [doFetch]);


  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => { if (active) reset(); });
    const invalidate = () => { generationRef.current++; };
    return () => { active = false; invalidate(); };
  }, [fetchFn, reset]);

  const updateItem = useCallback((id, patch) => {
    setItems((prev) =>
      prev.map((item) =>
        String(item._id) === String(id) ? { ...item, ...patch } : item
      )
    );
  }, []);


  const removeItem = useCallback((id) => {
    setItems((prev) => prev.filter((item) => item._id !== id));
  }, []);

  useEffect(() => {
    if (!sentinelEl || !hasMore || loading || loadingMore || error) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && hasMore && !fetchingRef.current) {
          doFetch(nextCursorRef.current, false);
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(sentinelEl);
    return () => observer.disconnect();
  }, [sentinelEl, hasMore, loading, loadingMore, error, doFetch]);

  return {
    items,
    loading,
    loadingMore,
    hasMore,
    error,
    loadMore,
    reset,
    updateItem,
    removeItem,
    sentinelRef,
  };
}
