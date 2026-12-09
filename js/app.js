// PallaVideo — page logic (runs fully in the browser, works on GitHub Pages)
import { loadImage, recordReel, toMp4, drawFrame, computeCuts, detectBeats, analyzeAudio, loadFonts, FORMATS } from "./renderer.js";
import { writeCaptions, writeScenes, getKey, setKey } from "./ai.js";
import { drawImage, IMAGE_STYLES, PROVIDERS, getImageKeys, setImageKeys } from "./images.js";
import { generateMusic, STYLES } from "./music.js";

const $ = id => document.getElementById(id);
const MAX = 10;
let slides = [];          // { file, url, caption, img, prompt?, style? }
let sel = 0, musicList = {}, resultUrl = null;
let uploaded = null;      // { url, name, buffer? } — the user's own audio
const seeds = {};         // current variation per generated music style

const MAX_SECONDS = 90;
const audioLength = () => ($("mood").value === "upload" && uploaded?.buffer) ? Math.min(MAX_SECONDS, Math.round(uploaded.buffer.duration * 10) / 10) : 0;
const total = () => $("length").value === "audio" ? (audioLength() || 15) : +$("length").value;
const perPhoto = () => slides.length ? total() / slides.length : total();
const fmt = () => FORMATS[$("format").value] || FORMATS["9:16"];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const msg = t => { $("aiErr").textContent = t; };

/* ---------- photos ---------- */
async function addSlide(file, extra = {}) {
  const s = { file, url: URL.createObjectURL(file), caption: "", ...extra };
  try { s.img = await loadImage(file); } catch { URL.revokeObjectURL(s.url); msg(`“${file.name}” couldn't be opened.`); return null; }
  slides.push(s);
  return s;
}
async function addFiles(list) {
  const ok = [...list].filter(f => /^image\/(jpeg|png|webp)$/.test(f.type));
  if (!ok.length && list.length) msg("Please choose JPG, PNG or WebP photos.");
  for (const f of ok) {
    if (slides.length >= MAX) { msg(`You can add up to ${MAX} photos.`); break; }
    await addSlide(f);
  }
  render();
}

function render() {
  $("slides").innerHTML = slides.map((s, i) => `
    <li class="slide ${i === sel ? "sel" : ""}">
      <img src="${s.url}" alt="Scene ${i + 1}" data-sel="${i}">
      <div><div class="n">Scene ${i + 1}${s.prompt ? " · AI picture" : ""}</div>
        <input value="${esc(s.caption)}" data-cap="${i}" maxlength="120" placeholder="Caption (optional)" aria-label="Caption for scene ${i + 1}"></div>
      <div class="tools">
        ${s.prompt ? `<button class="ic redo" data-redo="${i}" aria-label="Redraw scene ${i + 1}" title="Redraw this picture">↻</button>` : ""}
        <button class="ic" data-up="${i}" aria-label="Move scene ${i + 1} up" ${i === 0 ? "disabled" : ""}>↑</button>
        <button class="ic" data-down="${i}" aria-label="Move scene ${i + 1} down" ${i === slides.length - 1 ? "disabled" : ""}>↓</button>
        <button class="ic rm" data-rm="${i}" aria-label="Remove scene ${i + 1}">✕</button>
      </div>
    </li>`).join("");
  $("makeBtn").disabled = !slides.length;
  $("playBtn").disabled = !slides.length;
  const fallback = $("length").value === "audio" && !audioLength();
  $("len").textContent = fallback ? "“Match my audio” needs an uploaded song selected under Music — using 15 seconds for now." : slides.length
    ? `Reel length: ${total()} seconds · ${slides.length} ${slides.length === 1 ? "scene" : "scenes"} · about ${perPhoto().toFixed(1)} s each`
    : `Reel length: ${total()} seconds`;
  preview();
}

/* ---------- live preview (drawn by the real video engine) ---------- */
const pv = $("pvCanvas"), pvCtx = pv.getContext("2d");
let anim = null;
function plan(beats = [], audio = null) {
  const { W, H } = fmt();
  const scenes = slides.map(s => ({ img: s.img, caption: s.caption }));
  return { W, H, scenes, beats, audio, react: $("react").value, total: total(), cuts: computeCuts(total(), scenes.length, beats),
           textStyle: $("textStyle").value, effect: $("effect").value, position: $("pos").value };
}
const analysed = new WeakMap();                       // music buffer -> loudness/bass analysis
async function analysis(buffer) {
  if (!buffer || $("react").value === "off") return null;
  if (!analysed.has(buffer)) analysed.set(buffer, await analyzeAudio(buffer));
  return analysed.get(buffer);
}
function sizePreview() {
  const { W, H } = fmt();
  const phone = $("phone");
  phone.style.setProperty("--ar", `${W}/${H}`);
  phone.style.setProperty("--pw", W > H ? "100%" : W === H ? "320px" : "300px");
  if (pv.width !== W / 2) { pv.width = W / 2; pv.height = H / 2; }
}
function preview() {
  sizePreview();
  sel = Math.min(sel, Math.max(0, slides.length - 1));
  $("empty").hidden = !!slides.length; pv.hidden = !slides.length;
  document.querySelectorAll(".slide").forEach((el, i) => el.classList.toggle("sel", i === sel));
  if (!slides.length || anim) return;
  const p = plan();
  const t = p.cuts[sel + 1] - 0.75;                          // just before the next scene: all words shown
  pvCtx.setTransform(0.5, 0, 0, 0.5, 0, 0);
  drawFrame(pvCtx, p, Math.max(0.5, t));
}
let pvAudio = null;
function stopPreview() {
  if (anim) { cancelAnimationFrame(anim); anim = null; }
  if (pvAudio) { pvAudio.close(); pvAudio = null; }
  $("playBtn").textContent = "▶ Play preview"; $("playBtn").disabled = !slides.length; preview();
}
$("playBtn").addEventListener("click", async () => {
  if (anim) { stopPreview(); return; }
  stopListen();
  $("playBtn").disabled = true; $("playBtn").textContent = "Getting ready…";
  let p;
  try {
    await loadFonts();
    const { musicBuffer, beats = [] } = await musicChoice(total());
    p = plan($("beatSync").checked ? beats : [], await analysis(musicBuffer));
    if (musicBuffer) {                                   // play the music with the preview
      pvAudio = new AudioContext();
      const src = pvAudio.createBufferSource(); src.buffer = musicBuffer; src.loop = musicBuffer.duration < p.total;
      const g = pvAudio.createGain(); src.connect(g).connect(pvAudio.destination);
      const now = pvAudio.currentTime; g.gain.setValueAtTime(1, now + Math.max(0, p.total - 1.5)); g.gain.linearRampToValueAtTime(0, now + p.total);
      src.start(); src.stop(now + p.total);
    }
  } catch (e) { console.warn(e); p = p || plan(); }
  $("playBtn").disabled = false; $("playBtn").textContent = "■ Stop";
  pvCtx.setTransform(0.5, 0, 0, 0.5, 0, 0);
  const t0 = performance.now();
  const step = () => {
    const t = (performance.now() - t0) / 1000;
    if (t >= p.total) { anim = null; stopPreview(); return; }
    drawFrame(pvCtx, p, t);
    anim = requestAnimationFrame(step);
  };
  anim = requestAnimationFrame(step);
});
loadFonts().then(preview);

$("files").addEventListener("change", e => { addFiles(e.target.files); e.target.value = ""; });
const drop = $("drop");
["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", e => addFiles(e.dataTransfer.files));

/* Paste images (e.g. copied from Magnific) with Ctrl+V / Cmd+V */
document.addEventListener("paste", e => {
  if (e.target.closest && e.target.closest("input, textarea")) return;
  const files = [...(e.clipboardData?.items || [])].filter(i => i.kind === "file" && i.type.startsWith("image/")).map(i => i.getAsFile()).filter(Boolean);
  if (!files.length) return;
  e.preventDefault();
  addFiles(files.map((f, i) => new File([f], f.name && f.name !== "image.png" ? f.name : `pasted-${Date.now()}-${i}.png`, { type: f.type })));
});

$("slides").addEventListener("input", e => {
  const i = e.target.dataset.cap; if (i == null) return;
  slides[i].caption = e.target.value; sel = +i; preview();
});
$("slides").addEventListener("focusin", e => { const i = e.target.dataset.cap; if (i != null && +i !== sel) { sel = +i; preview(); } });
$("slides").addEventListener("click", async e => {
  const b = e.target.closest("[data-sel],[data-up],[data-down],[data-rm],[data-redo]"); if (!b) return;
  const d = b.dataset;
  if (d.sel != null) { sel = +d.sel; preview(); return; }
  if (d.redo != null) { redraw(+d.redo, b); return; }
  if (d.up != null) { const i = +d.up; [slides[i - 1], slides[i]] = [slides[i], slides[i - 1]]; sel = i - 1; }
  if (d.down != null) { const i = +d.down; [slides[i + 1], slides[i]] = [slides[i], slides[i + 1]]; sel = i + 1; }
  if (d.rm != null) { const i = +d.rm; URL.revokeObjectURL(slides[i].url); slides.splice(i, 1); }
  render();
});

/* Redraw one AI picture with a new variation */
async function redraw(i, btn) {
  const s = slides[i]; if (!s || !s.prompt) return;
  btn.disabled = true; btn.textContent = "…";
  $("drawErr").textContent = "";
  try {
    const file = await drawImage(s.prompt, { style: s.style, format: $("format").value, provider: $("imgProvider").value,
      onStatus: t => { $("drawProgress").textContent = `Scene ${i + 1}: ${t}`; } });
    const img = await loadImage(file);
    URL.revokeObjectURL(s.url);
    Object.assign(s, { file, img, url: URL.createObjectURL(file) });
    $("drawProgress").textContent = `✓ Scene ${i + 1} redrawn.`;
    sel = i;
  } catch (e) { $("drawErr").textContent = `Scene ${i + 1}: ${e.message}`; }
  render();
}

/* ---------- settings ---------- */
["length", "pos", "format", "textStyle", "effect", "react"].forEach(id => $(id).addEventListener("change", render));

/* ---------- music ---------- */
function fillMusic(selected) {
  const lib = Object.keys(musicList).filter(k => !k.startsWith("_") && Array.isArray(musicList[k]) && musicList[k].length);
  $("mood").innerHTML =
    `<optgroup label="Generated music (royalty-free)">${Object.entries(STYLES).map(([k, v]) => `<option value="gen:${k}">${esc(v.label)}</option>`).join("")}</optgroup>` +
    (uploaded ? `<optgroup label="Your audio"><option value="upload">${esc(uploaded.name)}</option></optgroup>` : "") +
    (lib.length ? `<optgroup label="Music library">${lib.map(m => `<option value="lib:${esc(m)}">${esc(m[0].toUpperCase() + m.slice(1))}</option>`).join("")}</optgroup>` : "") +
    `<option value="none">No music</option>`;
  $("mood").value = selected && [...$("mood").options].some(o => o.value === selected) ? selected : "gen:happy";
  musicUi();
}
function musicUi() {
  const v = $("mood").value;
  $("newTuneBtn").hidden = !v.startsWith("gen:");
  $("listenBtn").disabled = v === "none";
  $("beatSync").disabled = v === "none";
  $("musicNote").textContent = v.startsWith("gen:") ? "Generated music is royalty-free and different every time you tap “New tune”."
    : v === "upload" ? "Your audio loops or is cut to fit the reel, with a fade at the end. Use only music you have the rights to."
    : v === "none" ? "The reel will have no sound." : "Music from the library loops to fit the reel.";
}
fillMusic();
fetch("music/index.json").then(r => r.json()).then(d => { musicList = d; fillMusic($("mood").value); }).catch(() => {});

async function decodeUrl(url) {
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  try { return await ac.decodeAudioData(await (await fetch(url)).arrayBuffer()); } finally { ac.close(); }
}

/* Music for the reel: { musicBuffer, beats } */
async function musicChoice(seconds) {
  const v = $("mood").value;
  if (v.startsWith("gen:")) {
    const k = v.slice(4), bpm = STYLES[k].bpm, beat = 60 / bpm;
    const beats = Array.from({ length: Math.floor(seconds / beat) }, (_, i) => i * beat);
    return { musicBuffer: await generateMusic(k, seconds, seeds[k] || 1), beats };
  }
  let url = null;
  if (v === "upload" && uploaded) { if (!uploaded.buffer) uploaded.buffer = await decodeUrl(uploaded.url); return withBeats(uploaded.buffer, seconds); }
  if (v.startsWith("lib:")) {
    const m = v.slice(4), files = musicList[m] || [];
    if (files.length) url = `music/${m}/${encodeURIComponent(files[Math.floor(Math.random() * files.length)])}`;
  }
  if (!url) return {};
  return withBeats(await decodeUrl(url), seconds);
}
async function withBeats(buffer, seconds) {
  let beats = [];
  try {
    const one = await detectBeats(buffer);
    for (let off = 0; off < seconds; off += buffer.duration) one.forEach(b => b + off < seconds && beats.push(b + off));   // music loops
  } catch (e) { console.warn("Beat detection failed", e); }
  return { musicBuffer: buffer, beats };
}

/* Listen before making the reel */
let listenCtx = null, listening = false;
function stopListen() {
  listening = false;
  if (listenCtx) { listenCtx.close(); listenCtx = null; }
  $("listenBtn").textContent = "▶ Listen";
}
async function listen() {
  listening = true;
  $("listenBtn").textContent = "■ Stop";
  $("musicNote").textContent = "Getting the music ready…";
  try {
    const { musicBuffer } = await musicChoice(Math.min(total(), 15));
    musicUi();
    if (!listening || !musicBuffer) { stopListen(); return; }
    listenCtx = new AudioContext();
    const src = listenCtx.createBufferSource(); src.buffer = musicBuffer;
    src.connect(listenCtx.destination); src.onended = stopListen; src.start();
  } catch (e) { console.warn(e); stopListen(); $("musicNote").textContent = "That audio couldn't be played."; }
}
$("listenBtn").addEventListener("click", () => listening ? stopListen() : listen());
$("mood").addEventListener("change", () => { stopListen(); musicUi(); render(); });
$("newTuneBtn").addEventListener("click", () => {
  const k = $("mood").value.slice(4); seeds[k] = (seeds[k] || 1) + 1;
  stopListen(); listen();
});
$("audioIn").addEventListener("change", e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  if (uploaded) URL.revokeObjectURL(uploaded.url);
  uploaded = { url: URL.createObjectURL(f), name: f.name.length > 40 ? f.name.slice(0, 37) + "…" : f.name };
  stopListen(); fillMusic("upload");
  $("musicNote").textContent = "Reading your audio…";
  decodeUrl(uploaded.url).then(buf => {
    uploaded.buffer = buf;
    const secs = Math.round(buf.duration);
    $("musicNote").textContent = `Your audio is ${secs} seconds long.` + (secs > MAX_SECONDS ? ` Reels can be up to ${MAX_SECONDS} seconds, so it will be cut there.` : "") +
      " Choose “Match my audio” under Reel length to make the reel exactly this long.";
    if (secs >= 5) $("length").value = "audio";
    render();
  }).catch(() => { $("musicNote").textContent = "That audio file couldn't be read. Try an MP3 or M4A."; });
});

/* ---------- AI key ---------- */
function showKey() {
  const on = !!getKey();
  $("keyDot").classList.toggle("on", on);
  $("keyTxt").textContent = on ? "AI is on (your key is saved in this browser)" : "AI is off — add your Claude API key";
}
function openSettings() {
  const k = getImageKeys();
  $("keyIn").value = getKey(); $("hordeIn").value = k.horde; $("hfIn").value = k.hf;
  $("keyDlg").showModal();
}
$("keyBtn").addEventListener("click", openSettings);
$("keyDlg").addEventListener("close", () => {
  const v = $("keyDlg").returnValue;
  if (v === "save") { setKey($("keyIn").value); setImageKeys({ horde: $("hordeIn").value, hf: $("hfIn").value }); }
  if (v === "remove") { setKey(""); setImageKeys({ horde: "", hf: "" }); }
  showKey();
});
showKey();

/* ---------- AI captions (+ Claude picks a music style) ---------- */
function applyMusicPick(music) {
  if (STYLES[music] && $("mood").value.startsWith("gen:")) {
    $("mood").value = "gen:" + music; stopListen(); musicUi();
    $("musicNote").textContent = `AI picked “${STYLES[music].label}” music for this reel. Tap Listen to hear it.`;
  }
}
$("aiBtn").addEventListener("click", async () => {
  msg("");
  if (!$("topic").value.trim()) { msg("First type what the reel is about."); $("topic").focus(); return; }
  if (!getKey()) { openSettings(); return; }
  $("aiBtn").disabled = true; $("aiBtn").textContent = "Writing…";
  try {
    const d = await writeCaptions({ topic: $("topic").value, count: Math.max(1, slides.length || 3), tone: $("tone").value, language: $("lang").value });
    d.captions.forEach((c, i) => { if (slides[i]) slides[i].caption = c; });
    $("post").value = [d.post, d.hashtags.join(" ")].filter(Boolean).join("\n\n");
    applyMusicPick(d.music);
    render();
    if (!slides.length) msg("Post text is ready. Add photos, then write captions again to place them on the photos.");
  } catch (e) { msg(e.message); }
  finally { $("aiBtn").disabled = false; $("aiBtn").textContent = "Write captions with AI"; }
});

/* ---------- create reel ---------- */
const progress = (p, text) => { $("progress").textContent = `${text}… ${Math.round(p * 100)}%`; };

$("makeBtn").addEventListener("click", async () => {
  if (!slides.length) return;
  if (anim) stopPreview();
  stopListen();
  $("makeBtn").disabled = true; $("makeBox").classList.add("working"); $("tabWarn").hidden = false;
  $("progress").textContent = "Preparing music…";
  try {
    const { musicBuffer, beats = [] } = await musicChoice(total());
    const p = plan($("beatSync").checked ? beats : [], await analysis(musicBuffer));
    let { blob, type, seconds } = await recordReel(p, { musicBuffer, onProgress: progress });
    if (type !== "mp4") {
      try { blob = await toMp4(blob, progress); type = "mp4"; }
      catch (e) { console.warn("MP4 conversion failed, keeping WebM", e); }
    }
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(blob);
    $("video").src = resultUrl; $("video").hidden = false;
    pv.hidden = true; $("empty").hidden = true;
    $("dl").href = resultUrl; $("dl").setAttribute("download", `PallaVideo-reel.${type}`);
    $("dl").textContent = `Download ${type.toUpperCase()}`;
    $("doneTxt").textContent = `✓ Your ${Math.round(seconds)}-second reel is ready` + (type === "mp4" ? "" : " (WebM — convert to MP4 before posting)");
    $("result").classList.add("show"); $("makeBox").hidden = true; $("pvBtns").hidden = true;
  } catch (e) {
    console.error(e);
    $("progress").textContent = "Sorry, the video could not be made: " + e.message;
    $("makeBtn").disabled = false;
  } finally {
    $("makeBox").classList.remove("working"); $("tabWarn").hidden = true;
  }
});

$("again").addEventListener("click", () => {
  $("video").pause(); $("video").hidden = true;
  $("result").classList.remove("show"); $("makeBox").hidden = false; $("pvBtns").hidden = false;
  $("progress").textContent = ""; $("makeBtn").disabled = !slides.length; preview();
});
$("copyPost").addEventListener("click", async e => {
  try { await navigator.clipboard.writeText($("post").value); e.target.textContent = "Copied ✓"; }
  catch { $("post").select(); e.target.textContent = "Press Ctrl+C to copy"; }
  setTimeout(() => (e.target.textContent = "Copy post text"), 1800);
});

/* ---------- AI-drawn scenes ---------- */
let scenePlan = [{ text: "", caption: "" }, { text: "", caption: "" }, { text: "", caption: "" }];
let drawing = false;
$("imgStyle").innerHTML = Object.entries(IMAGE_STYLES).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join("");
$("imgProvider").innerHTML = Object.entries(PROVIDERS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join("");
try { const saved = localStorage.getItem("pallavideo-provider"); if (saved && PROVIDERS[saved]) $("imgProvider").value = saved; } catch {}
const PROVIDER_NOTES = {
  auto: "Tries Pollinations first, then AI Horde if Pollinations doesn't work. Both are free with no signup.",
  pollinations: "Free, no signup: about one picture every 15 seconds, and they may carry a small watermark. Check its terms before commercial use.",
  horde: "Free and run by volunteers. Without a key, pictures wait in a queue (often 1–5 minutes). Add a free AI Horde key in AI settings to go faster.",
  puter: "Uses top models such as Google's Nano Banana. You'll be asked to sign in to a free Puter account the first time; free use has a limit, then Puter may ask you to pay.",
  huggingface: "Uses FLUX.1 schnell. Needs a free Hugging Face token in AI settings; free accounts get small monthly credits (a few pictures)."
};
function providerNote() {
  $("providerNote").innerHTML = esc(PROVIDER_NOTES[$("imgProvider").value] || "") + ' <button class="link" type="button" id="provKeys">Keys in AI settings</button>';
  $("provKeys").onclick = () => $("keyBtn").click();
}
$("imgProvider").addEventListener("change", () => { try { localStorage.setItem("pallavideo-provider", $("imgProvider").value); } catch {} providerNote(); });
providerNote();

function renderScenes() {
  $("sceneList").innerHTML = scenePlan.map((s, i) => `
    <li class="${s.state || ""}">
      <div><textarea data-scene="${i}" maxlength="400" placeholder="${i === 0 ? "e.g. A smiling young woman in a pink blazer opening tall golden doors to a sunlit luxury hall" : "Describe scene " + (i + 1)}" aria-label="Scene ${i + 1} description">${esc(s.text)}</textarea>
        ${s.caption ? `<div class="cap">Caption: ${esc(s.caption)}</div>` : ""}</div>
      <button class="ic rm" data-rmscene="${i}" aria-label="Remove scene ${i + 1}" ${scenePlan.length === 1 || drawing ? "disabled" : ""}>✕</button>
    </li>`).join("");
  $("addScene").hidden = scenePlan.length >= MAX;
}
$("sceneList").addEventListener("input", e => { const i = e.target.dataset.scene; if (i != null) { scenePlan[i].text = e.target.value; scenePlan[i].state = ""; } });
$("sceneList").addEventListener("click", e => { const b = e.target.closest("[data-rmscene]"); if (b) { scenePlan.splice(+b.dataset.rmscene, 1); renderScenes(); } });
$("addScene").addEventListener("click", () => { scenePlan.push({ text: "", caption: "" }); renderScenes(); $("sceneList").querySelector("li:last-child textarea").focus(); });

$("planBtn").addEventListener("click", async () => {
  $("drawErr").textContent = "";
  const topic = $("sceneTopic").value.trim();
  if (!topic) { $("drawErr").textContent = "Type the reel topic first."; $("sceneTopic").focus(); return; }
  if (!getKey()) { openSettings(); return; }
  $("planBtn").disabled = true; $("planBtn").textContent = "Planning…";
  try {
    const d = await writeScenes({ topic, count: Math.max(3, scenePlan.filter(s => s.text.trim()).length || 3), tone: $("tone").value, language: $("lang").value });
    if (!d.scenes.length) throw new Error("The AI didn't return any scenes. Please try again.");
    scenePlan = d.scenes.map(s => ({ text: s.image, caption: s.caption }));
    renderScenes();
    if (!$("topic").value.trim()) $("topic").value = topic;
    $("post").value = [d.post, d.hashtags.join(" ")].filter(Boolean).join("\n\n");
    applyMusicPick(d.music);
    $("drawProgress").textContent = "Scenes planned. Edit them if you like, then tap Draw images.";
  } catch (e) { $("drawErr").textContent = e.message; }
  finally { $("planBtn").disabled = false; $("planBtn").textContent = "Plan scenes with AI"; }
});

$("drawBtn").addEventListener("click", async () => {
  if (drawing) { drawing = false; $("drawBtn").textContent = "Stopping…"; return; }
  $("drawErr").textContent = "";
  const todo = scenePlan.map((s, i) => ({ ...s, i })).filter(s => s.text.trim() && s.state !== "drawn");
  if (!todo.length) { $("drawErr").textContent = scenePlan.some(s => s.state === "drawn") ? "All scenes are drawn. Edit or add a scene to draw more." : "Describe at least one scene first."; return; }
  if (slides.length + todo.length > MAX) { $("drawErr").textContent = `That would make more than ${MAX} scenes. Remove some photos or scenes first.`; return; }
  drawing = true; $("drawBtn").textContent = "Stop drawing"; renderScenes();
  let made = 0;
  for (const [n, s] of todo.entries()) {
    if (!drawing) break;
    scenePlan[s.i].state = "busy"; renderScenes();
    $("drawProgress").textContent = `Drawing scene ${s.i + 1} (${n + 1} of ${todo.length})…`;
    try {
      const style = $("imgStyle").value;
      const file = await drawImage(s.text, { style, format: $("format").value, provider: $("imgProvider").value,
        onStatus: t => { $("drawProgress").textContent = `Scene ${s.i + 1} (${n + 1} of ${todo.length}): ${t}`; } });
      const added = await addSlide(file, { caption: s.caption || "", prompt: s.text, style });
      if (!added) throw new Error("The picture couldn't be opened. Please try again.");
      scenePlan[s.i].state = "drawn"; made++;
      sel = slides.length - 1; render();
    } catch (e) {
      scenePlan[s.i].state = ""; $("drawErr").textContent = `Scene ${s.i + 1}: ${e.message}`;
      break;
    }
    renderScenes();
  }
  drawing = false; $("drawBtn").textContent = "Draw images"; renderScenes();
  $("drawProgress").textContent = made ? `✓ ${made} ${made === 1 ? "image" : "images"} added. Don't like one? Tap ↻ on it to redraw.` : "";
});
renderScenes();

render();
