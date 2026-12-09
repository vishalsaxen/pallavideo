// PallaVideo — draw scene pictures from text with free image services.
//   Pollinations.ai  – free, no signup (about one image every 15 s, may add a small watermark)
//   AI Horde         – free, volunteer-run, no signup (anonymous requests wait in a queue)
//   Puter            – free Puter account sign-in; top models (Nano Banana, FLUX, GPT Image…)
//   Hugging Face     – free token with small monthly credits (FLUX.1 schnell)
// "Auto" tries Pollinations, then AI Horde.

export const IMAGE_STYLES = {
  golden:      { label: "Golden luxury",     text: "elegant luxurious scene, warm golden sunlight, soft glowing light rays, rich warm tones, polished marble and gold details, glamorous and inviting" },
  bright:      { label: "Bright & cheerful", text: "bright sunny day, vibrant happy colours, cheerful and uplifting mood, clean and fresh" },
  photo:       { label: "Photo-realistic",   text: "professional photograph, soft natural light, sharp focus, true-to-life colours" },
  cinematic:   { label: "Cinematic warm",    text: "cinematic film still, warm golden-hour light, gentle depth of field, rich but soft colours" },
  pastel:      { label: "Pastel dream",      text: "dreamy pastel colours, soft diffused light, airy and gentle, delicate" },
  illustration:{ label: "Illustration",      text: "beautiful digital illustration, vibrant friendly colours, clean lines, storybook charm" },
  render3d:    { label: "3D cartoon",        text: "cute 3D animated movie style, soft lighting, friendly characters, colourful" },
  watercolor:  { label: "Watercolour",       text: "soft watercolour painting, light washes, warm paper texture" }
};

export const PROVIDERS = {
  auto:         { label: "Auto (recommended)" },
  pollinations: { label: "Pollinations" },
  horde:        { label: "AI Horde" },
  puter:        { label: "Puter" },
  huggingface:  { label: "Hugging Face" }
};

/* Words added to every picture so results look pleasant and well made */
const QUALITY = "beautiful, pleasant and positive mood, well lit, well composed, high quality, highly detailed, " +
                "people look attractive with natural friendly faces and relaxed smiles, correct anatomy, clean background";
const NEGATIVE = "ugly, deformed, disfigured, distorted face, scary, horror, creepy, gloomy, dark, blurry, low quality, " +
                 "extra fingers, extra limbs, text, letters, watermark, logo";

/* Pixel size per video format and service */
export const IMAGE_SIZE = { "9:16": [864, 1536], "16:9": [1536, 864], "1:1": [1152, 1152] };
const HORDE_SIZE = { "9:16": [576, 1024], "16:9": [1024, 576], "1:1": [832, 832] };     // SDXL, multiples of 64

/* Optional keys, saved only in this browser */
const store = {
  get: k => { try { return localStorage.getItem("pallavideo-" + k) || ""; } catch { return ""; } },
  set: (k, v) => { try { v ? localStorage.setItem("pallavideo-" + k, v.trim()) : localStorage.removeItem("pallavideo-" + k); } catch {} }
};
export const getImageKeys = () => ({ horde: store.get("horde-key"), hf: store.get("hf-token") });
export const setImageKeys = ({ horde, hf }) => { store.set("horde-key", horde); store.set("hf-token", hf); };

const sleep = ms => new Promise(r => setTimeout(r, ms));
const fullPrompt = (prompt, style, format) => {
  const [w, h] = IMAGE_SIZE[format] || IMAGE_SIZE["9:16"];
  const shape = w > h ? "wide landscape composition" : w < h ? "tall vertical composition" : "square composition";
  return `${prompt.trim()}, ${(IMAGE_STYLES[style] || IMAGE_STYLES.golden).text}, ${QUALITY}, ${shape}`;
};
const asFile = (blob, name) => new File([blob], name, { type: blob.type || "image/jpeg" });
const netError = e => /Failed to fetch|NetworkError|Load failed/i.test(e?.message || "");

/* ---------- Pollinations ---------- */
const POLL_GAP = 16000;
let pollLast = 0;
async function pollinations(prompt, { style, format, seed, onStatus, quick }) {
  const [w, h] = IMAGE_SIZE[format] || IMAGE_SIZE["9:16"];
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(fullPrompt(prompt, style, format))}` +
              `?width=${w}&height=${h}&seed=${seed}&model=flux&nologo=true&referrer=pallavideo`;
  const tries = quick ? 1 : 3;
  for (let attempt = 1; attempt <= tries; attempt++) {
    const wait = pollLast + POLL_GAP - Date.now();
    if (wait > 0) { onStatus(`Pollinations free limit — next image in about ${Math.ceil(wait / 1000)} s`); await sleep(wait); }
    pollLast = Date.now();
    onStatus("Pollinations is drawing…");
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 120000);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (res.status === 429) { if (attempt === tries) throw new Error("Pollinations is busy right now."); continue; }
      if (!res.ok) throw new Error(`Pollinations answered ${res.status}.`);
      if (!(res.headers.get("content-type") || "").startsWith("image/")) throw new Error("Pollinations didn't return an image.");
      return asFile(await res.blob(), `pollinations-${seed}.jpg`);
    } catch (e) {
      if (e.name === "AbortError") e = new Error("Pollinations took too long.");
      if (attempt === tries || !(netError(e) || /answered 5|too long/.test(e.message))) throw netError(e) ? new Error("Couldn't reach Pollinations.") : e;
    } finally { clearTimeout(timer); }
  }
  throw new Error("Pollinations is busy right now.");
}

/* ---------- AI Horde ---------- */
const HORDE = "https://aihorde.net/api/v2";
async function horde(prompt, { style, format, seed, onStatus }) {
  const key = getImageKeys().horde || "0000000000";               // ten zeros = anonymous
  const headers = { "content-type": "application/json", apikey: key, "Client-Agent": "pallavideo:1.0:https://github.com/vishalsaxen/pallavideo" };
  const [w, h] = HORDE_SIZE[format] || HORDE_SIZE["9:16"];
  onStatus("Sending to AI Horde…");
  let res = await fetch(`${HORDE}/generate/async`, {
    method: "POST", headers,
    body: JSON.stringify({
      prompt: `${fullPrompt(prompt, style, format)} ### ${NEGATIVE}`,
      params: { width: w, height: h, steps: 24, cfg_scale: 6, sampler_name: "k_euler_a", seed: String(seed), n: 1, karras: true },
      models: ["AlbedoBase XL (SDXL)", "Juggernaut XL", "ICBINP XL", "Dreamshaper XL"],
      nsfw: false, censor_nsfw: true, r2: false, shared: false, slow_workers: true, trusted_workers: false
    })
  });
  let data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) throw new Error(data.message ? `AI Horde: ${data.message}` : `AI Horde answered ${res.status}.`);
  const id = data.id, started = Date.now();
  for (;;) {
    await sleep(4000);
    if (Date.now() - started > 8 * 60 * 1000) { fetch(`${HORDE}/generate/status/${id}`, { method: "DELETE", headers }).catch(() => {}); throw new Error("AI Horde is very busy — try again later or add a free AI Horde key."); }
    res = await fetch(`${HORDE}/generate/check/${id}`, { headers });
    data = await res.json().catch(() => ({}));
    if (data.faulted) throw new Error("AI Horde couldn't make this picture.");
    if (data.is_possible === false) throw new Error("No AI Horde volunteers can draw this right now.");
    if (data.done) break;
    onStatus(data.processing ? "AI Horde is drawing…" : `AI Horde queue: position ${data.queue_position ?? "?"}, about ${data.wait_time ?? "?"} s`);
  }
  res = await fetch(`${HORDE}/generate/status/${id}`, { headers });
  data = await res.json().catch(() => ({}));
  const gen = (data.generations || [])[0];
  if (!gen || !gen.img) throw new Error("AI Horde didn't return a picture.");
  if (gen.censored) throw new Error("AI Horde's safety filter blocked this picture. Try different words.");
  const src = gen.img.startsWith("http") ? gen.img : `data:image/webp;base64,${gen.img}`;
  return asFile(await (await fetch(src)).blob(), `horde-${seed}.webp`);
}

/* ---------- Puter ---------- */
let puterReady = null;
function loadPuter() {
  if (window.puter) return Promise.resolve();
  puterReady = puterReady || new Promise((resolve, reject) => {
    const s = document.createElement("script"); s.src = "https://js.puter.com/v2/";
    s.onload = resolve; s.onerror = () => { puterReady = null; reject(new Error("Couldn't load Puter.")); };
    document.head.appendChild(s);
  });
  return puterReady;
}
async function puterDraw(prompt, { style, format, seed, onStatus }) {
  onStatus("Connecting to Puter (sign in if asked)…");
  await loadPuter();
  onStatus("Puter is drawing…");
  let img;
  try { img = await window.puter.ai.txt2img(fullPrompt(prompt, style, format), { model: "google/gemini-2.5-flash-image" }); }
  catch (e) { img = await window.puter.ai.txt2img(fullPrompt(prompt, style, format)); }      // fall back to Puter's default model
  const src = img?.src || (typeof img === "string" ? img : "");
  if (!src) throw new Error("Puter didn't return a picture.");
  try { return asFile(await (await fetch(src)).blob(), `puter-${seed}.png`); }
  catch {                                                                                  // copy through a canvas
    const el = new Image(); el.crossOrigin = "anonymous"; el.src = src; await el.decode();
    const c = document.createElement("canvas"); c.width = el.naturalWidth; c.height = el.naturalHeight;
    c.getContext("2d").drawImage(el, 0, 0);
    return asFile(await new Promise(r => c.toBlob(r, "image/jpeg", 0.92)), `puter-${seed}.jpg`);
  }
}

/* ---------- Hugging Face ---------- */
async function huggingface(prompt, { style, format, seed, onStatus }) {
  const token = getImageKeys().hf;
  if (!token) throw new Error("Add your free Hugging Face token in AI settings first.");
  onStatus("Hugging Face is drawing…");
  const { InferenceClient } = await import("https://cdn.jsdelivr.net/npm/@huggingface/inference@4.13.33/+esm");
  const [w, h] = (IMAGE_SIZE[format] || IMAGE_SIZE["9:16"]).map(v => Math.round(v / 16) * 16);
  try {
    const blob = await new InferenceClient(token).textToImage({
      provider: "auto", model: "black-forest-labs/FLUX.1-schnell",
      inputs: fullPrompt(prompt, style, format),
      parameters: { width: w, height: h, num_inference_steps: 4, seed }
    }, { outputType: "blob" });
    return asFile(blob, `hf-${seed}.jpg`);
  } catch (e) {
    if (/401|Invalid|credentials/i.test(e.message)) throw new Error("Hugging Face didn't accept the token. Check it in AI settings.");
    if (/402|credits|quota|exceeded/i.test(e.message)) throw new Error("Your free Hugging Face credits for this month are used up.");
    throw new Error("Hugging Face: " + e.message);
  }
}

const ENGINES = { pollinations, horde, puter: puterDraw, huggingface };

/* Draw one picture. Returns a File. */
export async function drawImage(prompt, { provider = "auto", style = "golden", format = "9:16",
                                          seed = Math.floor(Math.random() * 1e9), onStatus = () => {} } = {}) {
  const opts = { style, format, seed, onStatus };
  if (provider !== "auto") return ENGINES[provider](prompt, opts);
  let lastErr;
  for (const p of ["pollinations", "horde"]) {
    try { return await ENGINES[p](prompt, { ...opts, quick: true }); }
    catch (e) { lastErr = e; onStatus(`${PROVIDERS[p].label} didn't work — trying the next service…`); }
  }
  throw lastErr || new Error("No free image service worked right now.");
}
