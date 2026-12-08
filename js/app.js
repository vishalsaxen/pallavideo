// PallaVideo — page logic (runs fully in the browser, works on GitHub Pages)
import { loadImage, recordReel, toMp4 } from "./renderer.js";
import { writeCaptions, getKey, setKey } from "./ai.js";

const $ = id => document.getElementById(id);
const MAX = 10;
let slides = [];          // { file, url, caption }
let sel = 0, playing = null, musicList = {}, resultUrl = null;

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
  $("len").textContent = `Reel length: ${slides.length * +$("secs").value} seconds (${slides.length} ${slides.length === 1 ? "scene" : "scenes"})`;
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
  const named = files.map((f, i) => new File([f], f.name && f.name !== "image.png" ? f.name : `pasted-${Date.now()}-${i}.png`, { type: f.type }));
  addFiles(named);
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
$("secs").addEventListener("input", () => { $("secsV").textContent = $("secs").value + " s"; render(); });
$("pos").addEventListener("change", preview);

fetch("music/index.json").then(r => r.json()).then(d => {
  musicList = d;
  const moods = Object.keys(d).filter(k => !k.startsWith("_") && Array.isArray(d[k]) && d[k].length);
  moods.forEach(m => $("mood").insertAdjacentHTML("beforeend", `<option value="${esc(m)}">${esc(m[0].toUpperCase() + m.slice(1))}</option>`));
  if (moods.length) $("mood").value = moods.includes("happy") ? "happy" : moods[0];
}).catch(() => {});

function musicUrl() {
  const m = $("mood").value, files = musicList[m];
  if (!files || !files.length) return null;
  return `music/${m}/${encodeURIComponent(files[Math.floor(Math.random() * files.length)])}`;
}

/* ---------- preview play ---------- */
function stopPreview() { if (playing) { clearInterval(playing); playing = null; $("playBtn").textContent = "▶ Play preview"; } }
$("playBtn").addEventListener("click", () => {
  if (playing) { stopPreview(); return; }
  sel = 0; preview();
  $("playBtn").textContent = "■ Stop";
  playing = setInterval(() => {
    if (sel >= slides.length - 1) { stopPreview(); return; }
    sel++; preview();
  }, +$("secs").value * 1000);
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

/* ---------- AI captions ---------- */
$("aiBtn").addEventListener("click", async () => {
  msg("");
  if (!$("topic").value.trim()) { msg("First type what the reel is about."); $("topic").focus(); return; }
  if (!getKey()) { $("keyIn").value = ""; $("keyDlg").showModal(); return; }
  $("aiBtn").disabled = true; $("aiBtn").textContent = "Writing…";
  try {
    const d = await writeCaptions({ topic: $("topic").value, count: Math.max(1, slides.length || 3), tone: $("tone").value, language: $("lang").value });
    d.captions.forEach((c, i) => { if (slides[i]) slides[i].caption = c; });
    $("post").value = [d.post, d.hashtags.join(" ")].filter(Boolean).join("\n\n");
    render();
    if (!slides.length) msg("Post text is ready. Add photos, then write captions again to place them on the photos.");
  } catch (e) { msg(e.message); }
  finally { $("aiBtn").disabled = false; $("aiBtn").textContent = "Write captions with AI"; }
});

/* ---------- create reel ---------- */
const progress = (p, text) => { $("progress").textContent = `${text}… ${Math.round(p * 100)}%`; };

$("makeBtn").addEventListener("click", async () => {
  if (!slides.length) return;
  stopPreview();
  $("makeBtn").disabled = true; $("makeBox").classList.add("working"); $("tabWarn").hidden = false;
  $("progress").textContent = "Preparing photos…";
  try {
    const scenes = [];
    for (const s of slides) scenes.push({ img: await loadImage(s.file), caption: s.caption });
    const seconds = +$("secs").value;
    let { blob, type, seconds: total } = await recordReel({
      scenes, seconds, position: $("pos").value, musicUrl: musicUrl(), onProgress: progress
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
    $("doneTxt").textContent = `✓ Your ${total}-second reel is ready` + (type === "mp4" ? "" : " (WebM — convert to MP4 before posting)");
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

render();
