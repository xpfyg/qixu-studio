import type { BeautyPreset, DishVerdict } from '../types';
import { drawBeautifiedVideoFrame } from './beautyFilter';

/**
 * Generates an antique Song-dynasty exhibition keepsake card (「器叙 · 雅集留影笺」):
 * - Warm paper #F2EBDC with 1px #B8A77A hairline border & restrained warm-grey photo frame
 * - Beautified mirrored webcam feed (or deep pine-celadon gallery backdrop) + fresh 3D ceramic/ikebana render
 * - Songti typography + 0.5° tilted vermilion square seal 「器叙」 (no English sign-off!)
 */
export function capturePolaroidDataUrl(
  video: HTMLVideoElement | null,
  threeCanvas: HTMLCanvasElement,
  renderNow: () => void,
  verdict: DishVerdict,
  beautyPreset: BeautyPreset = 'natural',
): string {
  renderNow();

  const cardW = 760;
  const cardH = 980;
  const pad = 34;
  const photoW = cardW - pad * 2;
  const photoH = 700;

  const canvas = document.createElement('canvas');
  canvas.width = cardW;
  canvas.height = cardH;
  const ctx = canvas.getContext('2d')!;

  // 1. Warm antique paper surface #F2EBDC + 1px #B8A77A hairline outer border
  ctx.fillStyle = '#F2EBDC';
  roundRect(ctx, 0, 0, cardW, cardH, 10);
  ctx.fill();

  ctx.strokeStyle = '#B8A77A';
  ctx.lineWidth = 2;
  roundRect(ctx, 1, 1, cardW - 2, cardH - 2, 10);
  ctx.stroke();

  // Subtle inner mounting line
  ctx.strokeStyle = 'rgba(184, 167, 122, 0.35)';
  ctx.lineWidth = 1;
  roundRect(ctx, 12, 12, cardW - 24, cardH - 24, 6);
  ctx.stroke();

  // 2. Photo frame viewport (clean 1px warm-grey border, no heavy drop shadow)
  ctx.save();
  roundRect(ctx, pad, pad, photoW, photoH, 4);
  ctx.clip();

  if (video && video.readyState >= 2 && video.videoWidth > 0) {
    drawBeautifiedVideoFrame(ctx, video, pad, photoW, photoH, beautyPreset);
  } else {
    // Museum exhibition wall fallback matching the live gallery backdrop (no cartoon circles)
    const bgGrad = ctx.createLinearGradient(0, pad, 0, pad + photoH);
    bgGrad.addColorStop(0, '#17241F');
    bgGrad.addColorStop(0.48, '#24342D');
    bgGrad.addColorStop(1, '#1B2621');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(pad, pad, photoW, photoH);

    // Soft window glow behind the ceramic work
    const halo = ctx.createRadialGradient(
      pad + photoW * 0.5,
      pad + photoH * 0.40,
      photoW * 0.04,
      pad + photoW * 0.5,
      pad + photoH * 0.40,
      photoW * 0.48,
    );
    halo.addColorStop(0, 'rgba(183, 190, 161, 0.18)');
    halo.addColorStop(0.45, 'rgba(119, 139, 117, 0.10)');
    halo.addColorStop(1, 'rgba(23, 36, 31, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(pad, pad, photoW, photoH);
  }

  if (threeCanvas.width > 0 && threeCanvas.height > 0) {
    const tw = threeCanvas.width;
    const th = threeCanvas.height;
    const scale = Math.max(photoW / tw, photoH / th);
    const dw = tw * scale;
    const dh = th * scale;
    const dx = pad + (photoW - dw) * 0.5;
    const dy = pad + (photoH - dh) * 0.5;
    ctx.drawImage(threeCanvas, dx, dy, dw, dh);
  }

  ctx.restore();

  // 1px warm-grey mounting edge around photo
  ctx.strokeStyle = 'rgba(146, 136, 118, 0.55)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, pad, pad, photoW, photoH, 4);
  ctx.stroke();

  // 3. Footer area (雅集留影笺 typography + 0.5° vermilion square seal 「器叙」)
  const footerTop = pad + photoH + 34;

  // Subtitle: 器叙 · 器花雅集
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7E725E';
  ctx.font = '500 18px "Songti SC", "Noto Serif SC", "STSong", Georgia, serif';
  ctx.fillText('器叙  ·  器花雅集', pad, footerTop + 10);

  // Main work title
  ctx.fillStyle = '#242A26';
  ctx.font = '600 32px "Songti SC", "Noto Serif SC", "STSong", Georgia, serif';
  ctx.fillText(verdict.title, pad, footerTop + 56, photoW - 96);

  // Poetic short caption
  ctx.fillStyle = '#5F574A';
  ctx.font = '400 20px "Songti SC", "Noto Serif SC", "PingFang SC", serif';
  ctx.fillText(verdict.subtitle, pad, footerTop + 96, photoW - 96);

  // Hairline divider
  ctx.strokeStyle = 'rgba(184, 167, 122, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, footerTop + 124);
  ctx.lineTo(cardW - pad, footerTop + 124);
  ctx.stroke();

  // Stats & Chinese date (no English sign-off!)
  ctx.fillStyle = '#7B7160';
  ctx.font = '500 17px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText(verdict.stats, pad, footerTop + 160);

  const now = new Date();
  const dateStr = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8A7E6A';
  ctx.font = '500 16px "Songti SC", "Noto Serif SC", serif';
  ctx.fillText(dateStr, cardW - pad, footerTop + 160);

  // Square vermilion seal 「器叙」 (#C64A32, tilted 0.5°)
  ctx.save();
  const sealSize = 52;
  ctx.translate(cardW - pad - sealSize * 0.5 - 4, footerTop + 48);
  ctx.rotate((0.5 * Math.PI) / 180);
  ctx.fillStyle = 'rgba(198, 74, 50, 0.06)';
  ctx.fillRect(-sealSize * 0.5, -sealSize * 0.5, sealSize, sealSize);
  ctx.strokeStyle = '#C64A32';
  ctx.lineWidth = 2.6;
  ctx.strokeRect(-sealSize * 0.5, -sealSize * 0.5, sealSize, sealSize);
  ctx.fillStyle = '#C64A32';
  ctx.font = '700 20px "Songti SC", "Noto Serif SC", "STSong", serif';
  ctx.textAlign = 'center';
  ctx.fillText('器', 0, -4);
  ctx.fillText('叙', 0, 19);
  ctx.restore();

  return canvas.toDataURL('image/png');
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
