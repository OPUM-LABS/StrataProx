import { LOGO_MAX } from '../engine/report/brand.ts';

/** Twice as sharp as 6 cm need on a good printer. */
const WIDTH = 1200;
const HEIGHT = 600;

/**
 * Any picture the browser can show, as a PNG in base64 for the documents. Drawn anew, so nothing
 * of the file itself goes along: no script of an SVG, no place where a photo was taken.
 */
export async function logoPng(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const [w, h] = [img.naturalWidth || 300, img.naturalHeight || 150];
    const fit = Math.min(WIDTH / w, HEIGHT / h);
    // Only a drawing gets sharper when it is made larger.
    let scale = file.type === 'image/svg+xml' ? fit : Math.min(fit, 1);
    for (let i = 0; i < 6; i++, scale *= 0.7) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const png = canvas.toDataURL('image/png').split(',')[1] ?? '';
      if (png && png.length * 0.75 <= LOGO_MAX.bytes) return png;
    }
    throw new Error('Too large');
  } finally {
    URL.revokeObjectURL(url);
  }
}
