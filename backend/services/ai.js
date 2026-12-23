const Groq = require("groq-sdk");
const { geminiModels } = require("../config/models");
const { fastFailover, providerError } = require("./aiFailover");
const { apiKey, geminiKeys } = require("./aiKeys");
const mediaTypes = new Map([
  ["jpg", "image/jpeg"], ["jpeg", "image/jpeg"], ["png", "image/png"],
  ["webp", "image/webp"], ["gif", "image/gif"], ["mp4", "video/mp4"],
  ["webm", "video/webm"], ["mov", "video/quicktime"], ["avi", "video/avi"],
]);

function isAIConfigured() {
  return Boolean(apiKey("GROQ") || geminiKeys().length);
}

function groqTimeout() {
  const ms = Number(process.env.GROQ_TIMEOUT_MS);
  return Number.isInteger(ms) && ms > 0 && ms <= 60000 ? ms : 5000;
}

async function requestGroq(request, key, signal) {
  const groq = new Groq({ apiKey: key, maxRetries: 0 });
  const { signal: ignoredSignal, ...body } = request;
  const result = await groq.chat.completions.create(body, {
    signal,
  });
  if (result.choices?.[0]?.finish_reason === "content_filter") throw Object.assign(new Error("AI could not process this content"), { status: 422 });
  if (result.choices?.[0]?.finish_reason !== "stop") throw new Error("Incomplete Groq response");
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

async function requestGemini({ messages, temperature, max_tokens }, key, model, signal) {
  const system = messages.filter(m => m.role === "system").map(m => m.content).join("\n\n");

  const firstUser = messages.findIndex(m => m.role === "user");
  if (firstUser < 0) throw new Error("Missing user input");
  const contents = messages.slice(firstUser).filter(m => m.role !== "system").map(({ role, content }) => ({
    role: role === "assistant" ? "model" : "user",
    parts: Array.isArray(content) ? content.map(geminiPart) : [{ text: content }],
  }));

  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) + ":generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal,
      body: JSON.stringify({
        systemInstruction: system ? { parts: [{ text: system }] } : undefined,
        contents,
        generationConfig: { temperature, maxOutputTokens: max_tokens },
      }),
    }
  );
  if (!response.ok) throw await providerError(response, "Gemini");
  const result = await response.json();
  const candidate = result.candidates?.[0];
  if (result.promptFeedback?.blockReason || ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "IMAGE_SAFETY", "RECITATION"].includes(candidate?.finishReason)) {
    throw Object.assign(new Error("AI could not process this content"), { status: 422 });
  }
  if (candidate?.finishReason !== "STOP") throw new Error("Incomplete Gemini response");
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
  const gemini = geminiKeys();
  const candidates = [];
  if (groq) candidates.push({ id: `groq:${request.model}`, scope: "generation", timeoutMs: groqTimeout(),
    run: async signal => parse(cleanText(await requestGroq(request, groq, signal))) });
  for (const model of geminiModels()) for (const credential of gemini) candidates.push({
    id: `${credential.id}:${model}`, authScope: credential.id, scope: "generation",
    run: async signal => parse(cleanText(await requestGemini(request, credential.key, model, signal))) });
  return fastFailover(candidates, { signal: request.signal, timeoutMs: 15000, attemptMs: 5000 });
}

module.exports = { generate, moderate: request => generate(request, parseVerdict), isAIConfigured };
