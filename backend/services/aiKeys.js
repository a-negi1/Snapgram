function apiKey(provider) {
  const value = process.env[`${provider}_API_KEY`]?.trim();
  return value && !/^your_.*_api_key_here$/i.test(value) ? value : null;
}

function geminiKeys() {
  const seen = new Set();
  return [["primary", apiKey("GEMINI")], ["fallback", apiKey("GEMINI_FALLBACK")]]
    .filter(([, key]) => {
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map(([slot, key]) => ({ id: `gemini:${slot}`, key }));
}

module.exports = { apiKey, geminiKeys };
