const health = new Map();

function timeoutError(message = "AI response took too long. Please try again.") {
  return Object.assign(new Error(message), { status: 504 });
}

async function providerError(response, provider, { quotaScope } = {}) {
  let body;
  try { body = await response.json(); } catch {  }
  const retryHeader = response.headers.get("retry-after");
  let retryAfterMs = /^\d+(?:\.\d+)?$/.test(retryHeader || "")
    ? Number(retryHeader) * 1000 : Math.max(0, Date.parse(retryHeader) - Date.now()) || 0;
  for (const detail of body?.error?.details || []) {
    if (typeof detail.retryDelay === "string") retryAfterMs = Math.max(retryAfterMs, parseFloat(detail.retryDelay) * 1000 || 0);
    if (detail.violations?.some(item => /perday|per_day/i.test(item.quotaId || item.quotaMetric || ""))) retryAfterMs = Math.max(retryAfterMs, 3600000);
  }
  return Object.assign(new Error(response.status === 429
    ? "AI rate limits are currently reached. Please try again later."
    : `${provider} is unavailable. Please try again.`), {
    status: response.status === 429 ? 429 : 503,
    providerStatus: response.status,
    ...(quotaScope && { quotaScope }),
    retryAfterMs: Math.min(86400000, Math.max(1000, retryAfterMs || 60000)),
  });
}

function cooldown(candidate, error) {
  const status = error.providerStatus || error.status;
  const ms = status === 429 ? error.retryAfterMs || 60000
    : [400, 403, 404].includes(status) ? 300000 : 10000;
  const key = status === 429 && !error.quotaScope ? candidate.id
    : `${candidate.id}:${error.quotaScope || candidate.scope || "default"}`;
  health.set(key, { until: Date.now() + ms, status });
  if (status === 401) health.set((candidate.authScope || candidate.id.split(":")[0]) + ":*", { until: Date.now() + 300000, status });
}

function blocked(candidate) {
  const now = Date.now();
  return [candidate.id, `${candidate.id}:${candidate.scope || "default"}`, (candidate.authScope || candidate.id.split(":")[0]) + ":*"]
    .map(key => health.get(key)).find(item => item?.until > now);
}


function fastFailover(candidates, { signal, hedgeMs = 500, timeoutMs = 20000, attemptMs = 6000 } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    const now = Date.now();
    for (const [key, state] of health) if (state.until <= now) health.delete(key);
    let cursor = 0;
    let active = 0;
    let finished = false;
    let hedge;
    let lastError;
    const controllers = new Set();
    const deadline = setTimeout(() => finish(timeoutError()), timeoutMs);
    const cancelled = () => finish(signal.reason);
    signal?.addEventListener("abort", cancelled, { once: true });

    function finish(error, value) {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      clearTimeout(hedge);
      signal?.removeEventListener("abort", cancelled);
      for (const controller of controllers) controller.abort(new DOMException("Another AI request completed", "AbortError"));
      error ? reject(error) : resolve(value);
    }

    function schedule() {
      clearTimeout(hedge);
      if (!finished && active < 2 && cursor < candidates.length) hedge = setTimeout(launch, hedgeMs);
    }

    function launch() {
      clearTimeout(hedge);
      if (finished || active >= 2) return;
      let candidate;
      while (cursor < candidates.length) {
        const next = candidates[cursor++];
        const state = blocked(next);
        if (!state) { candidate = next; break; }
        lastError ||= Object.assign(new Error("AI models are cooling down after errors or rate limits. Please try again later."), {
          status: state.status === 429 ? 429 : 503, retryAfterMs: state.until - Date.now(),
        });
      }
      if (!candidate) { if (!active) finish(lastError || Object.assign(new Error("AI service unavailable"), { status: 503 })); return; }
      active++;
      const controller = new AbortController();
      controllers.add(controller);
      const timer = setTimeout(() => controller.abort(timeoutError()), candidate.timeoutMs || attemptMs);
      let aborted;
      const abortPromise = new Promise((_, fail) => {
        aborted = () => fail(controller.signal.reason);
        controller.signal.addEventListener("abort", aborted, { once: true });
      });
      const task = Promise.resolve().then(() => {
        controller.signal.throwIfAborted();
        return candidate.run(controller.signal);
      });
      Promise.race([task, abortPromise]).then(value => {
        if (!finished) finish(null, value);
      }, error => {
        if (finished) return;
        lastError = error;
        if (error.status === 422) { finish(error); return; }
        cooldown(candidate, error);
      }).finally(() => {
        clearTimeout(timer);
        controller.signal.removeEventListener("abort", aborted);
        controllers.delete(controller);
        active--;
        if (!finished) { launch(); schedule(); }
      });
      schedule();
    }
    launch();
  });
}

module.exports = { fastFailover, providerError, resetProviderHealth: () => health.clear() };
