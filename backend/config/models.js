
module.exports = {
  GROQ_FAST_MODEL:   process.env.GROQ_FAST_MODEL   || "openai/gpt-oss-20b",
  GROQ_VISION_MODEL: process.env.GROQ_VISION_MODEL || "qwen/qwen3.6-27b",
  GEMINI_MODEL:      process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite",
};
