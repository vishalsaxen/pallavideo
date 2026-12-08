// PallaVideo — page logic (runs fully in the browser, works on GitHub Pages)
import { loadImage, recordReel, toMp4 } from "./renderer.js";
import { writeCaptions, writeScenes, getKey, setKey } from "./ai.js";
import { drawImage, IMAGE_STYLES } from "./images.js";
import { generateMusic, STYLES } from "./music.js";

const $ = id => document.getElementById(id);
const MAX = 10;
let slides = [];          // { file, url, caption }
let sel = 0, playing = null, musicList = {}, resultUrl = null;
let uploaded = null;      // { url, name } of the user's own audio
const seeds = {};         // current variation per generated music style

const total = () => +$("length").value;                                    // whole reel, seconds
const perPhoto = () => slides.length ? total() / slides.length : total();  // seconds per scene
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const msg = t => { $("aiErr").textContent = t; };

/* ---------- photos ---------- */
function addFiles(list) {
  const ok = [...list].filter(f => /^image\/(jpeg|png|webp)$/.test(f.type));
  for (const f of ok) {
    if (slides.length >= MAX) { msg(`You can add up to ${MAX} photos.`); break; }
    slides.push({ file: f, url: URL.createObjectURL(f), caption: "" });
  }
  if (!ok.length && list.length) msg("Please choose JPG, PNG or WebP photos.");
  render();
}

function render() {
  $("slides").innerHTML = slides.map((s, i) => `
    <li class="slide ${i === sel ? "sel" : ""}">
      <img src="${s.url}" alt="Photo ${i + 1}" data-sel="${i}">
      <div><div class="n">Scene ${i + 1}</div>
        <input value="${esc(s.caption)}" data-cap="${i}" maxlength="120" placeholder="Caption (optional)" aria-label="Caption for scene ${i + 1}"></div>
      <div class="tools">
        <button class="ic" data-up="${i}" aria-label="Move scene ${i + 1} up" ${i === 0 ? "disabled" : ""}>↑</button>
        <button class="ic" data-down="${i}" aria-label="Move scene ${i + 1} down" ${i === slides.length - 1 ? "disabled" : ""}>↓</button>
        <button class="ic rm" data-rm="${i}" aria-label="Remove scene ${i + 1}">✕</button>
      </div>
    </li>`).join("");
  $("makeBtn").disabled = !slides.length;
  $("playBtn").disabled = !slides.length;
  $("len").textContent = slides.length
    ? `Reel length: ${total()} seconds · ${slides.length} ${slides.length === 1 ? "scene" : "scenes"} · each photo shows for ${perPhoto().toFixed(1)} s`
    : `Reel length: ${total()} seconds`;
  preview();
}
function preview() {
  sel = Math.min(sel, Math.max(0, slides.length - 1));
  const s = slides[sel];
  $("empty").hidden = !!s; $("pvImg").hidden = !s;
  if (s) $("pvImg").src = s.url;
  $("pvCap").textContent = s ? s.caption : "";
  $("pvCap").className = "cap " + $("pos").value;
  document.querySelectorAll(".slide").forEach((el, i) => el.classList.toggle("sel", i === sel));
}

$("files").addEventListener("change", e => { addFiles(e.target.files); e.target.value = ""; });
const drop = $("drop");
["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", e => addFiles(e.dataTransfer.files));

/* Paste images (e.g. copied from Magnific) with Ctrl+V / Cmd+V */
document.addEventListener("paste", e => {
  if (e.target.closest && e.target.closest("input, textarea")) return;   // normal text paste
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
$("slides").addEventListener("click", e => {
  const b = e.target.closest("[data-sel],[data-up],[data-down],[data-rm]"); if (!b) return;
  const d = b.dataset;
  if (d.sel != null) { sel = +d.sel; preview(); return; }
  if (d.up != null) { const i = +d.up; [slides[i - 1], slides[i]] = [slides[i], slides[i - 1]]; sel = i - 1; }
  if (d.down != null) { const i = +d.down; [slides[i + 1], slides[i]] = [slides[i], slides[i + 1]]; sel = i + 1; }
  if (d.rm != null) { const i = +d.rm; URL.revokeObjectURL(slides[i].url); slides.splice(i, 1); }
  render();
});

/* ---------- settings ---------- */
$("length").addEventListener("change", render);
$("pos").addEventListener("change", preview);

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
  $("musicNote").textContent = v.startsWith("gen:") ? "Generated music is royalty-free and different every time you tap “New tune”."
    : v === "upload" ? "Your audio loops or is cut to fit the reel, with a fade at the end. Use only music you have the rights to."
    : v === "none" ? "The reel will have no sound." : "Music from the library loops to fit the reel.";
}
fillMusic();
fetch("music/index.json").then(r => r.json()).then(d => { musicList = d; fillMusic($("mood").value); }).catch(() => {});

/* What the renderer should use for music */
async function musicChoice(seconds) {
  const v = $("mood").value;
  if (v.startsWith("gen:")) { const k = v.slice(4); return { musicBuffer: await generateMusic(k, seconds, seeds[k] || 1) }; }
  if (v === "upload" && uploaded) return { musicUrl: uploaded.url };
  if (v.startsWith("lib:")) {
    const m = v.slice(4), files = musicList[m] || [];
    if (files.length) return { musicUrl: `music/${m}/${encodeURIComponent(files[Math.floor(Math.random() * files.length)])}` };
  }
  return {};
}

/* Listen before making the reel */
let listenCtx = null, listenEl = null, listening = false;
function stopListen() {
  listening = false;
  if (listenCtx) { listenCtx.close(); listenCtx = null; }
  if (listenEl) { listenEl.pause(); listenEl = null; }
  $("listenBtn").textContent = "▶ Listen";
}
async function listen() {
  listening = true;
  $("listenBtn").textContent = "■ Stop";
  const v = $("mood").value;
  try {
    if (v.startsWith("gen:")) {
      $("musicNote").textContent = "Making the tune…";
      const { musicBuffer } = await musicChoice(Math.min(total(), 15));
      musicUi();
      if (!listening) return;
      listenCtx = new AudioContext();
      const src = listenCtx.createBufferSource(); src.buffer = musicBuffer;
      src.connect(listenCtx.destination); src.onended = stopListen; src.start();
    } else {
      const { musicUrl } = await musicChoice(15);
      if (!musicUrl || !listening) { stopListen(); return; }
      listenEl = new Audio(musicUrl); listenEl.onended = stopListen;
      await listenEl.play();
    }
  } catch (e) { console.warn(e); stopListen(); $("musicNote").textContent = "That audio couldn't be played."; }
}
$("listenBtn").addEventListener("click", () => listening ? stopListen() : listen());
$("mood").addEventListener("change", () => { stopListen(); musicUi(); });
$("newTuneBtn").addEventListener("click", () => {
  const k = $("mood").value.slice(4); seeds[k] = (seeds[k] || 1) + 1;
  stopListen(); listen();
});
$("audioIn").addEventListener("change", e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  if (uploaded) URL.revokeObjectURL(uploaded.url);
  uploaded = { url: URL.createObjectURL(f), name: f.name.length > 40 ? f.name.slice(0, 37) + "…" : f.name };
  stopListen(); fillMusic("upload");
});

/* ---------- preview play ---------- */
function stopPreview() { if (playing) { clearInterval(playing); playing = null; $("playBtn").textContent = "▶ Play preview"; } }
$("playBtn").addEventListener("click", () => {
  if (playing) { stopPreview(); return; }
  sel = 0; preview();
  $("playBtn").textContent = "■ Stop";
  playing = setInterval(() => {
    if (sel >= slides.length - 1) { stopPreview(); return; }
    sel++; preview();
  }, perPhoto() * 1000);
});

/* ---------- AI key ---------- */
function showKey() {
  const on = !!getKey();
  $("keyDot").classList.toggle("on", on);
  $("keyTxt").textContent = on ? "AI is on (your key is saved in this browser)" : "AI is off — add your Claude API key";
}
$("keyBtn").addEventListener("click", () => { $("keyIn").value = getKey(); $("keyDlg").showModal(); });
$("keyDlg").addEventListener("close", () => {
  const v = $("keyDlg").returnValue;
  if (v === "save") setKey($("keyIn").value);
  if (v === "remove") setKey("");
  showKey();
});
showKey();

/* ---------- AI captions (+ Claude picks a music style) ---------- */
$("aiBtn").addEventListener("click", async () => {
  msg("");
  if (!$("topic").value.trim()) { msg("First type what the reel is about."); $("topic").focus(); return; }
  if (!getKey()) { $("keyIn").value = ""; $("keyDlg").showModal(); return; }
  $("aiBtn").disabled = true; $("aiBtn").textContent = "Writing…";
  try {
    const d = await writeCaptions({ topic: $("topic").value, count: Math.max(1, slides.length || 3), tone: $("tone").value, language: $("lang").value });
    d.captions.forEach((c, i) => { if (slides[i]) slides[i].caption = c; });
    $("post").value = [d.post, d.hashtags.join(" ")].filter(Boolean).join("\n\n");
    if (STYLES[d.music] && $("mood").value.startsWith("gen:")) {
      $("mood").value = "gen:" + d.music; stopListen(); musicUi();
      $("musicNote").textContent = `AI picked “${STYLES[d.music].label}” music for this reel. Tap Listen to hear it.`;
    }
    render();
    if (!slides.length) msg("Post text is ready. Add photos, then write captions again to place them on the photos.");
  } catch (e) { msg(e.message); }
  finally { $("aiBtn").disabled = false; $("aiBtn").textContent = "Write captions with AI"; }
});

/* ---------- create reel ---------- */
const progress = (p, text) => { $("progress").textContent = `${text}… ${Math.round(p * 100)}%`; };

$("makeBtn").addEventListener("click", async () => {
  if (!slides.length) return;
  stopPreview(); stopListen();
  $("makeBtn").disabled = true; $("makeBox").classList.add("working"); $("tabWarn").hidden = false;
  $("progress").textContent = "Preparing photos…";
  try {
    const scenes = [];
    for (const s of slides) scenes.push({ img: await loadImage(s.file), caption: s.caption });
    $("progress").textContent = "Preparing music…";
    const music = await musicChoice(total());
    let { blob, type, seconds } = await recordReel({
      scenes, seconds: perPhoto(), position: $("pos").value, ...music, onProgress: progress
    });
    if (type !== "mp4") {
      try { blob = await toMp4(blob, progress); type = "mp4"; }
      catch (e) { console.warn("MP4 conversion failed, keeping WebM", e); }
    }
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(blob);
    $("video").src = resultUrl; $("video").hidden = false;
    $("pvImg").hidden = true; $("pvCap").hidden = true; $("empty").hidden = true;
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
  $("video").pause(); $("video").hidden = true; $("pvCap").hidden = false;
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

function renderScenes() {
  $("sceneList").innerHTML = scenePlan.map((s, i) => `
    <li class="${s.state || ""}">
      <div><textarea data-scene="${i}" maxlength="400" placeholder="${i === 0 ? "e.g. Sunrise over the Ganga in Rishikesh, mist on the water, golden light" : "Describe scene " + (i + 1)}" aria-label="Scene ${i + 1} description">${esc(s.text)}</textarea>
        ${s.caption ? `<div class="cap">Caption: ${esc(s.caption)}</div>` : ""}</div>
      <button class="ic rm" data-rmscene="${i}" aria-label="Remove scene ${i + 1}" ${scenePlan.length === 1 || drawing ? "disabled" : ""}>✕</button>
    </li>`).join("");
  $("addScene").hidden = scenePlan.length >= MAX;
}
$("sceneList").addEventListener("input", e => { const i = e.target.dataset.scene; if (i != null) scenePlan[i].text = e.target.value; });
$("sceneList").addEventListener("click", e => { const b = e.target.closest("[data-rmscene]"); if (b) { scenePlan.splice(+b.dataset.rmscene, 1); renderScenes(); } });
$("addScene").addEventListener("click", () => { scenePlan.push({ text: "", caption: "" }); renderScenes(); $("sceneList").querySelector("li:last-child textarea").focus(); });

$("planBtn").addEventListener("click", async () => {
  $("drawErr").textContent = "";
  const topic = $("sceneTopic").value.trim();
  if (!topic) { $("drawErr").textContent = "Type the reel topic first."; $("sceneTopic").focus(); return; }
  if (!getKey()) { $("keyIn").value = ""; $("keyDlg").showModal(); return; }
  $("planBtn").disabled = true; $("planBtn").textContent = "Planning…";
  try {
    const d = await writeScenes({ topic, count: Math.max(3, scenePlan.filter(s => s.text.trim()).length || 3), tone: $("tone").value, language: $("lang").value });
    if (!d.scenes.length) throw new Error("The AI didn't return any scenes. Please try again.");
    scenePlan = d.scenes.map(s => ({ text: s.image, caption: s.caption }));
    renderScenes();
    if (!$("topic").value.trim()) $("topic").value = topic;
    $("post").value = [d.post, d.hashtags.join(" ")].filter(Boolean).join("\n\n");
    if (STYLES[d.music] && $("mood").value.startsWith("gen:")) { $("mood").value = "gen:" + d.music; stopListen(); musicUi(); }
    $("drawProgress").textContent = "Scenes planned. Edit them if you like, then tap Draw images.";
  } catch (e) { $("drawErr").textContent = e.message; }
  finally { $("planBtn").disabled = false; $("planBtn").textContent = "Plan scenes with AI"; }
});

$("drawBtn").addEventListener("click", async () => {
  if (drawing) { drawing = false; $("drawBtn").textContent = "Stopping…"; return; }
  $("drawErr").textContent = "";
  const todo = scenePlan.map((s, i) => ({ ...s, i })).filter(s => s.text.trim() && s.state !== "done");
  if (!todo.length) { $("drawErr").textContent = scenePlan.some(s => s.state === "done") ? "All scenes are drawn. Edit or add a scene to draw more." : "Describe at least one scene first."; return; }
  if (slides.length + todo.length > MAX) { $("drawErr").textContent = `That would make more than ${MAX} scenes. Remove some photos or scenes first.`; return; }
  drawing = true; $("drawBtn").textContent = "Stop drawing"; renderScenes();
  let made = 0;
  for (const [n, s] of todo.entries()) {
    if (!drawing) break;
    scenePlan[s.i].state = "busy"; renderScenes();
    $("drawProgress").textContent = `Drawing scene ${s.i + 1} (${n + 1} of ${todo.length})…`;
    try {
      const file = await drawImage(s.text, {
        style: $("imgStyle").value,
        onWait: sec => { $("drawProgress").textContent = `Free service limit — next image in about ${sec} s (${n + 1} of ${todo.length})…`; }
      });
      slides.push({ file, url: URL.createObjectURL(file), caption: s.caption || "" });
      scenePlan[s.i].state = "done"; made++;
      sel = slides.length - 1; render();
    } catch (e) {
      scenePlan[s.i].state = ""; $("drawErr").textContent = `Scene ${s.i + 1}: ${e.message}`;
      break;
    }
    renderScenes();
  }
  drawing = false; $("drawBtn").textContent = "Draw images"; renderScenes();
  $("drawProgress").textContent = made ? `✓ ${made} ${made === 1 ? "image" : "images"} added to your scenes.` : "";
});
renderScenes();

render();
