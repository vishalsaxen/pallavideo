// PallaVideo — web server: upload photos, write captions with AI, render a reel.
require("dotenv").config();
const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { renderReel } = require("./lib/render");
const { writeCaptions } = require("./lib/captions");

const app = express();
const PORT = process.env.PORT || 3000;
const TMP = path.join(__dirname, "tmp");
const OUT = path.join(__dirname, "output");
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const MAX_PHOTOS = 10;
const upload = multer({
  dest: path.join(TMP, "uploads"),
  limits: { fileSize: 15 * 1024 * 1024, files: MAX_PHOTOS },
  fileFilter: (req, file, cb) => cb(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype))
});

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.use("/output", express.static(OUT));

/* Which music moods have tracks */
app.get("/api/moods", (req, res) => {
  const root = path.join(__dirname, "music");
  const moods = fs.existsSync(root) ? fs.readdirSync(root).filter(m =>
    fs.statSync(path.join(root, m)).isDirectory() &&
    fs.readdirSync(path.join(root, m)).some(f => /\.(mp3|m4a|aac|wav|ogg)$/i.test(f))) : [];
  res.json({ moods, ai: !!process.env.ANTHROPIC_API_KEY });
});

/* AI captions */
app.post("/api/captions", async (req, res) => {
  try {
    const { topic, count, tone, language } = req.body || {};
    if (!topic || !String(topic).trim()) return res.status(400).json({ error: "Tell the AI what the reel is about." });
    res.json(await writeCaptions({ topic: String(topic).slice(0, 300), count, tone, language }));
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

/* Render jobs (kept in memory; fine for one person or a small team) */
const jobs = new Map();

app.post("/api/render", upload.array("photos", MAX_PHOTOS), async (req, res) => {
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: "Please add at least one photo (JPG, PNG or WebP)." });
  let captions = [];
  try { captions = JSON.parse(req.body.captions || "[]"); } catch { captions = []; }
  const seconds = Math.min(6, Math.max(2, Number(req.body.seconds) || 3));
  const mood = String(req.body.mood || "none").replace(/[^a-z0-9_-]/gi, "");
  const position = ["top", "middle", "bottom"].includes(req.body.position) ? req.body.position : "bottom";

  const id = crypto.randomBytes(6).toString("hex");
  const dir = path.join(TMP, id);
  fs.mkdirSync(dir, { recursive: true });
  const job = { id, status: "working", step: "Starting", created: Date.now() };
  jobs.set(id, job);
  res.json({ id });

  try {
    const slides = files.map((f, i) => ({ image: f.path, caption: String(captions[i] || "").slice(0, 120) }));
    const result = await renderReel({
      slides, mood, seconds, dir,
      output: path.join(OUT, `pallavideo-${id}.mp4`),
      style: { position },
      onProgress: step => { job.step = step; }
    });
    Object.assign(job, { status: "done", step: "Ready", url: `/output/pallavideo-${id}.mp4`, seconds: result.seconds, music: result.music });
  } catch (e) {
    console.error(e);
    Object.assign(job, { status: "error", error: "Sorry, the video could not be made. " + e.message.split("\n")[0] });
  } finally {
    files.forEach(f => fs.rm(f.path, { force: true }, () => {}));
    fs.rm(dir, { recursive: true, force: true }, () => {});
  }
});

app.get("/api/render/:id", (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: "Job not found." });
  res.json(job);
});

/* Delete finished videos older than one day */
setInterval(() => {
  const dayAgo = Date.now() - 24 * 3600 * 1000;
  for (const f of fs.readdirSync(OUT)) {
    const p = path.join(OUT, f);
    if (fs.statSync(p).mtimeMs < dayAgo) fs.rm(p, { force: true }, () => {});
  }
  for (const [id, j] of jobs) if (j.created < dayAgo) jobs.delete(id);
}, 3600 * 1000);

app.listen(PORT, () => console.log(`PallaVideo running at http://localhost:${PORT}`));
