// PallaVideo — asks an LLM (Claude) to write reel captions, a post text and hashtags.
const API = "https://api.anthropic.com/v1/messages";

async function writeCaptions({ topic, count, tone = "warm", language = "English" }) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    const e = new Error("AI captions are off: add ANTHROPIC_API_KEY to your .env file.");
    e.status = 400; throw e;
  }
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
 "hashtags": [6 to 10 relevant hashtags, each starting with #]}`;

  const res = await fetch(API, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
      max_tokens: 600,
      messages: [{ role: "user", content: prompt }]
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data?.error?.message || `AI request failed (${res.status})`);
    e.status = 502; throw e;
  }
  const text = (data.content || []).map(b => b.text || "").join("");
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  let out;
  try { out = JSON.parse(json); } catch { const e = new Error("The AI reply could not be read. Please try again."); e.status = 502; throw e; }
  const captions = Array.isArray(out.captions) ? out.captions.map(String).slice(0, n) : [];
  while (captions.length < n) captions.push("");
  return {
    captions,
    post: String(out.post || ""),
    hashtags: (Array.isArray(out.hashtags) ? out.hashtags : []).map(h => String(h).replace(/\s+/g, "")).filter(Boolean)
  };
}

module.exports = { writeCaptions };
