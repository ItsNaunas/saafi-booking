// Shrink a phone camera photo to a small JPEG before upload. Lives on its own
// so it can be tested in a real browser in a headless browser.
// Browser-only: uses createImageBitmap and canvas.

const MAX_EDGE = 1600;
/** Stay well under the 1 MB server-action limit, multipart overhead included. */
export const MAX_BYTES = 900 * 1024;

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    // from-image applies the EXIF rotation, so portrait shots stay upright.
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

/** Shrink one photo to a small JPEG. Throws when the phone can't read it. */
export async function shrinkPhoto(file: File): Promise<Blob> {
  const img = await decode(file);
  const w = "naturalWidth" in img ? img.naturalWidth : img.width;
  const h = "naturalHeight" in img ? img.naturalHeight : img.height;
  if (!w || !h) throw new Error("unreadable");
  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  if ("close" in img) img.close();

  for (const q of [0.8, 0.65, 0.5]) {
    const blob = await toJpeg(canvas, q);
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("too big");
}
