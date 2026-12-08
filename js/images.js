// PallaVideo — draw scene images from text with the free Pollinations.ai image service.
// Anonymous use needs no key; the free tier allows about one image every 15 seconds.

export const IMAGE_STYLES = {
  photo:      { label: "Photo-realistic",  text: "photorealistic photograph, natural light, sharp focus, high detail" },
  cinematic:  { label: "Cinematic",        text: "cinematic film still, dramatic lighting, rich colours, shallow depth of field" },
  illustration:{ label: "Illustration",    text: "beautiful digital illustration, vibrant colours, clean lines" },
  anime:      { label: "Anime",            text: "anime style artwork, detailed background, soft lighting" },
  render3d:   { label: "3D cartoon",       text: "3D cartoon render, soft lighting, cute, high detail" },
  watercolor: { label: "Watercolour",      text: "watercolour painting, soft washes, paper texture" }
};

const GAP_MS = 16000;                       // free tier: one request every ~15 s
let lastStart = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* Draw one 9:16 image. Returns a File (JPEG). */
export async function drawImage(prompt, { style = "photo", seed = Math.floor(Math.random() * 1e9), onWait = () => {} } = {}) {
  const full = `${prompt.trim()}, ${(IMAGE_STYLES[style] || IMAGE_STYLES.photo).text}, vertical composition, no text, no watermark`;
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(full)}` +
              `?width=768&height=1344&seed=${seed}&nologo=true&referrer=pallavideo`;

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
