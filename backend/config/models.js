
module.exports = {
  GROQ_FAST_MODEL:   process.env.GROQ_FAST_MODEL   || "openai/gpt-oss-20b",
  GROQ_VISION_MODEL: process.env.GROQ_VISION_MODEL || "qwen/qwen3.8-27b",
  GEMINI_MODEL:      process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite",
};


module.exports.geminiModels = function geminiModels(context = false) {
  const configured = ((context ? process.env.GEMINI_CONTEXT_MODELS : process.env.GEMINI_MODELS)?.split(",") || [])
    .map(value => value.trim()).filter(Boolean);
  const primary = context ? process.env.GEMINI_CONTEXT_MODEL : null;
  const defaults = [module.exports.GEMINI_MODEL, "gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-helium", "gemini-2.5-flash-lite"];
  return [...new Set([primary, ...(configured.length ? configured : defaults)]
    .map(value => value?.trim().replace(/^models\//, "")).filter(Boolean))].slice(0, 8);
};
