// PallaVideo — draw scene images from text with the free Pollinations.ai image service.
// Anonymous use needs no key; the free tier allows about one image every 15 seconds.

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

/* Words added to every picture so results look pleasant and well made */
const QUALITY = "beautiful, pleasant and positive mood, well lit, well composed, high quality, highly detailed, " +
                "people look attractive with natural friendly faces and relaxed smiles, correct anatomy, clean background";

/* Pixel size to ask for, per video format */
export const IMAGE_SIZE = { "9:16": [864, 1536], "16:9": [1536, 864], "1:1": [1152, 1152] };

const GAP_MS = 16000;                       // free tier: one request every ~15 s
let lastStart = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* Draw one 9:16 image. Returns a File (JPEG). */
export async function drawImage(prompt, { style = "golden", format = "9:16", seed = Math.floor(Math.random() * 1e9), onWait = () => {} } = {}) {
  const [w, h] = IMAGE_SIZE[format] || IMAGE_SIZE["9:16"];
  const shape = w > h ? "wide landscape composition" : w < h ? "tall vertical composition" : "square composition";
  const full = `${prompt.trim()}, ${(IMAGE_STYLES[style] || IMAGE_STYLES.golden).text}, ${QUALITY}, ${shape}`;
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(full)}` +
              `?width=${w}&height=${h}&seed=${seed}&model=flux&nologo=true&referrer=pallavideo`;

  for (let attempt = 1; attempt <= 3; attempt++) {
    const wait = lastStart + GAP_MS - Date.now();
    if (wait > 0) { onWait(Math.ceil(wait / 1000)); await sleep(wait); }
    lastStart = Date.now();

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 120000);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (res.status === 429) { onWait(Math.ceil(GAP_MS / 1000)); continue; }   // too fast — wait and retry
      if (!res.ok) throw new Error(`The image service answered ${res.status}.`);
      const type = res.headers.get("content-type") || "";
      if (!type.startsWith("image/")) throw new Error("The image service didn't return an image.");
      const blob = await res.blob();
      return new File([blob], `ai-scene-${seed}.jpg`, { type: type.split(";")[0] || "image/jpeg" });
    } catch (e) {
      if (e.name === "AbortError") e = new Error("The image took too long. Please try again.");
      if (attempt === 3 || !/answered 5|took too long|Failed to fetch|NetworkError/i.test(e.message)) {
        if (/Failed to fetch|NetworkError|Load failed/i.test(e.message)) throw new Error("Couldn't reach the free image service. Check your internet, or try again in a minute.");
        throw e;
      }
    } finally { clearTimeout(timer); }
  }
  throw new Error("The free image service is busy. Please try again in a minute.");
}
