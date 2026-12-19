const Groq = require("groq-sdk");
const { GEMINI_MODEL } = require("../config/models");

const groqRetryAt = new Map();
const mediaTypes = new Map([
  ["jpg", "image/jpeg"], ["jpeg", "image/jpeg"], ["png", "image/png"],
  ["webp", "image/webp"], ["gif", "image/gif"], ["mp4", "video/mp4"],
  ["webm", "video/webm"], ["mov", "video/quicktime"], ["avi", "video/avi"],
]);

function apiKey(provider) {
  const value = process.env[provider + "_API_KEY"]?.trim();
  return value && !/^your_.*_api_key_here$/i.test(value) ? value : null;
}

function isAIConfigured() {
  return Boolean(apiKey("GROQ") || apiKey("GEMINI"));
}

function groqTimeout() {
  const ms = Number(process.env.GROQ_TIMEOUT_MS);
  return Number.isInteger(ms) && ms > 0 && ms <= 60000 ? ms : 5000;
}

async function requestGroq(request, key, hasFallback) {
  const groq = new Groq({ apiKey: key, ...(hasFallback && { maxRetries: 0 }) });
  const result = await groq.chat.completions.create(request, {
    signal: AbortSignal.timeout(hasFallback ? groqTimeout() : 60000),
  });
  return result.choices?.[0]?.message?.content;
}

function geminiPart(part) {
  if (part.type === "text") return { text: part.text };

  const url = part.image_url.url;
  const prefix = /^data:(image\/[\w.+-]+);base64,/i.exec(url);
  if (prefix) {
    return { inlineData: { mimeType: prefix[1], data: url.slice(prefix[0].length) } };
  }


  const media = new URL(url);
  if (!["https:", "http:"].includes(media.protocol)) throw new Error("Invalid media URL");
  media.protocol = "https:";
  const extension = media.pathname.split(".").pop().toLowerCase();
  return { fileData: { fileUri: media.href, mimeType: mediaTypes.get(extension) } };
}

async function requestGemini({ messages, temperature, max_tokens }, key) {
  const system = messages.filter(m => m.role === "system").map(m => m.content).join("\n\n");

  const firstUser = messages.findIndex(m => m.role === "user");
  if (firstUser < 0) throw new Error("Missing user input");
  const contents = messages.slice(firstUser).filter(m => m.role !== "system").map(({ role, content }) => ({
    role: role === "assistant" ? "model" : "user",
    parts: Array.isArray(content) ? content.map(geminiPart) : [{ text: content }],
  }));

  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(GEMINI_MODEL) + ":generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        systemInstruction: system ? { parts: [{ text: system }] } : undefined,
        contents,
        generationConfig: { temperature, maxOutputTokens: max_tokens },
      }),
    }
  );
  if (!response.ok) {
    await response.body?.cancel();
    throw Object.assign(new Error("Gemini request failed"), { status: response.status });
  }
  const result = await response.json();
  return result.candidates?.[0]?.content?.parts
    ?.filter(part => !part.thought && typeof part.text === "string")
    .map(part => part.text).join("");
}

function cleanText(value) {
  const text = typeof value === "string"
    ? value.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").trim()
    : "";
  if (!text) throw new Error("Empty AI response");
  return text;
}

function parseVerdict(text) {
  if (/^safe$/i.test(text)) return { safe: true };
  const match = /^unsafe\b[:\s]*([\s\S]*)$/i.exec(text);
  if (!match) throw new Error("Invalid moderation verdict");
  return { safe: false, reason: match[1].trim() || "policy violation" };
}

async function generate(request, parse = text => text) {
  const groq = apiKey("GROQ");
  const gemini = apiKey("GEMINI");
  const providers = [];
  if (groq) providers.push("Groq");
  if (gemini) providers.push("Gemini");

  
  if (groqRetryAt.get(request.model) > Date.now()) providers.reverse();

  for (const provider of providers) {
    try {
      const result = provider === "Groq"
        ? await requestGroq(request, groq, Boolean(gemini))
        : await requestGemini(request, gemini);
      const output = parse(cleanText(result));
      if (provider === "Groq") groqRetryAt.delete(request.model);
      return output;
    } catch (err) {
      const status = err?.status;
      if (provider === "Groq" && gemini &&
          (status === 429 || status >= 500 || err instanceof Groq.APIConnectionError ||
           err instanceof Groq.APIUserAbortError)) {
        groqRetryAt.set(request.model, Date.now() + 30000);
      }
    
      console.warn("[ai]", provider, status || err?.name || "request failed");
    }
  }
  throw new Error("AI service unavailable");
}

module.exports = { generate, moderate: request => generate(request, parseVerdict), isAIConfigured };
