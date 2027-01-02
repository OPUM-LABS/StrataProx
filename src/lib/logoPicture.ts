// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { LOGO_MAX } from '../engine/report/brand.ts';
import { CUSTOMER_LOGO_MAX, CUSTOMER_LOGO_SIZE, groundOf } from './customerLogo.ts';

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

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas');
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

/**
 * The logo of a customer, in base64: small, on a ground it can be seen on, and as WebP where the
 * browser can write that, as it takes the least room. Drawn anew like the one above.
 */
export async function customerLogo(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const [w, h] = [img.naturalWidth || 300, img.naturalHeight || 150];
    const fit = Math.min(CUSTOMER_LOGO_SIZE.width / w, CUSTOMER_LOGO_SIZE.height / h);
    let scale = file.type === 'image/svg+xml' ? fit : Math.min(fit, 1);
    for (let i = 0; i < 5; i++, scale *= 0.7) {
      const picture = canvasOf(w * scale, h * scale);
      picture.ctx.drawImage(img, 0, 0, picture.canvas.width, picture.canvas.height);
      const { width, height } = picture.canvas;
      const ground = groundOf(picture.ctx.getImageData(0, 0, width, height).data);
      // Without a ground of its own it would touch the edge.
      const edge = ground === 'own' ? 0 : Math.round(height * 0.15);
      const { canvas, ctx } = canvasOf(width + 2 * edge, height + 2 * edge);
      ctx.fillStyle = ground === 'dark' ? '#1e2835' : '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(picture.canvas, edge, edge);
      const [small] = ['image/webp', 'image/png']
        .map((type) => canvas.toDataURL(type, 0.9))
        // Safari writes a PNG when it is asked for a WebP.
        .map((data) => data.split(',')[1] ?? '')
        .filter(Boolean)
        .sort((a, b) => a.length - b.length);
      if (small && small.length * 0.75 <= CUSTOMER_LOGO_MAX) return small;
    }
    throw new Error('Too large');
  } finally {
    URL.revokeObjectURL(url);
  }
}
