// PallaVideo — AI captions with Claude, called straight from the browser.
// The user's own API key is kept only in this browser (localStorage) and sent only to Anthropic.

const KEY_NAME = "pallavideo-anthropic-key";
const MODEL = "claude-haiku-5-5";

export const getKey = () => { try { return localStorage.getItem(KEY_NAME) || ""; } catch { return ""; } };
export const setKey = k => { try { k ? localStorage.setItem(KEY_NAME, k.trim()) : localStorage.removeItem(KEY_NAME); } catch {} };

export async function writeCaptions({ topic, count, tone = "warm", language = "English" }) {
  const key = getKey();
  if (!key) { const e = new Error("Add your Claude API key first (AI settings)."); e.code = "nokey"; throw e; }
  const n = Math.max(1, Math.min(10, Number(count) || 3));
  const prompt =
`You write short on-screen captions for an Instagram/Facebook reel.
Topic: ${topic}
Number of photos: ${n}
Tone: ${tone}
Language: ${language}

Return ONLY JSON, no other text, in this shape:
{"captions": [${n} strings, one per photo, each at most 8 words, no hashtags, no emojis],
 "post": "a 1-2 sentence post caption for the reel",
 "hashtags": [6 to 10 relevant hashtags, each starting with #],
 "music": one of "happy", "chill", "cinematic", "energetic", "romantic", "devotional" — the background music style that best fits this reel}`;

  let res;
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true"
      },
      body: JSON.stringify({ model: MODEL, max_tokens: 600, messages: [{ role: "user", content: prompt }] })
    });
  } catch {
    throw new Error("Couldn't reach the AI service. Check your internet connection.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw new Error("That API key was not accepted. Check it in AI settings.");
  if (!res.ok) throw new Error(data?.error?.message || `AI request failed (${res.status}).`);

  const text = (data.content || []).map(b => b.text || "").join("");
  let out;
  try { out = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); }
  catch { throw new Error("The AI reply could not be read. Please try again."); }
  const captions = (Array.isArray(out.captions) ? out.captions : []).map(String).slice(0, n);
  while (captions.length < n) captions.push("");
  return {
    captions,
    post: String(out.post || ""),
    hashtags: (Array.isArray(out.hashtags) ? out.hashtags : []).map(h => String(h).replace(/\s+/g, "")).filter(Boolean),
    music: String(out.music || "").toLowerCase().trim()
  };
}

/* Plan a reel: Claude writes a picture description + on-screen caption for each scene */
export async function writeScenes({ topic, count = 3, tone = "warm", language = "English" }) {
  const key = getKey();
  if (!key) { const e = new Error("Add your Claude API key first (AI settings)."); e.code = "nokey"; throw e; }
  const n = Math.max(1, Math.min(10, Number(count) || 3));
  const prompt =
`Plan a short Instagram/Facebook reel.
Topic: ${topic}
Number of scenes: ${n}
Tone: ${tone}
Caption language: ${language}

For each scene write:
- "image": a vivid description of ONE picture for an AI image generator, in English, 15-35 words, describing subject, setting, lighting and mood. No text or words in the picture. Keep people and places consistent across scenes.
- "caption": the on-screen caption in ${language}, at most 8 words, no hashtags, no emojis.

Return ONLY JSON, no other text:
{"scenes": [{"image": "...", "caption": "..."}],
 "post": "a 1-2 sentence post caption",
 "hashtags": [6 to 10 hashtags starting with #],
 "music": one of "happy", "chill", "cinematic", "energetic", "romantic", "devotional"}`;

  let res;
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
      body: JSON.stringify({ model: MODEL, max_tokens: 1200, messages: [{ role: "user", content: prompt }] })
    });
  } catch { throw new Error("Couldn't reach the AI service. Check your internet connection."); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw new Error("That API key was not accepted. Check it in AI settings.");
  if (!res.ok) throw new Error(data?.error?.message || `AI request failed (${res.status}).`);
  const text = (data.content || []).map(b => b.text || "").join("");
  let out;
  try { out = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); }
  catch { throw new Error("The AI reply could not be read. Please try again."); }
  return {
    scenes: (Array.isArray(out.scenes) ? out.scenes : []).slice(0, n).map(s => ({ image: String(s.image || ""), caption: String(s.caption || "") })),
    post: String(out.post || ""),
    hashtags: (Array.isArray(out.hashtags) ? out.hashtags : []).map(h => String(h).replace(/\s+/g, "")).filter(Boolean),
    music: String(out.music || "").toLowerCase().trim()
  };
}
