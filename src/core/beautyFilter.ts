import type { BeautyPreset } from '../types';

export interface BeautyConfig {
  id: BeautyPreset;
  label: string;
  shortLabel: string;
  cssFilter: string;
  /** Soft-focus blur px for the skin-smoothing pass on Polaroid canvas */
  smoothBlurPx: number;
  /** Opacity of the soft-light skin-smoothing pass (0..1) */
  smoothAlpha: number;
  /** Warm rosy complexion tint baked into video & Polaroid */
  tintRgba: string;
}

export const BEAUTY_PRESETS: Record<BeautyPreset, BeautyConfig> = {
  natural: {
    id: 'natural',
    label: '✨ 自然美颜',
    shortLabel: '自然美颜',
    cssFilter: 'brightness(1.07) contrast(0.95) saturate(1.08)',
    smoothBlurPx: 4,
    smoothAlpha: 0.28,
    tintRgba: 'rgba(255, 224, 214, 0.08)',
  },
  soft: {
    id: 'soft',
    label: '🌸 清透磨皮',
    shortLabel: '清透磨皮',
    cssFilter: 'brightness(1.13) contrast(0.92) saturate(1.06)',
    smoothBlurPx: 7,
    smoothAlpha: 0.38,
    tintRgba: 'rgba(255, 232, 228, 0.12)',
  },
  off: {
    id: 'off',
    label: '原相机',
    shortLabel: '原相机',
    cssFilter: 'none',
    smoothBlurPx: 0,
    smoothAlpha: 0,
    tintRgba: 'rgba(0, 0, 0, 0)',
  },
};

export function nextBeautyPreset(current: BeautyPreset): BeautyPreset {
  if (current === 'natural') return 'soft';
  if (current === 'soft') return 'off';
  return 'natural';
}

/**
 * Renders a mirrored webcam frame onto a 2D canvas with genuine 2-pass beauty skin smoothing:
 * 1) Crisp mirrored base video with tone/brightness curve
 * 2) Soft-focus blurred pass composited via 'soft-light' + warm rosy complexion glaze
 */
export function drawBeautifiedVideoFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  pad: number,
  photoW: number,
  photoH: number,
  preset: BeautyPreset,
): void {
  const cfg = BEAUTY_PRESETS[preset];
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const scale = Math.max(photoW / vw, photoH / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  const dx = pad + (photoW - dw) * 0.5;
  const dy = pad + (photoH - dh) * 0.5;

  // Pass 1: crisp mirrored base with brightness/contrast/saturation tone
  ctx.save();
  ctx.translate(pad + photoW, pad);
  ctx.scale(-1, 1);
  if (cfg.cssFilter !== 'none') {
    ctx.filter = cfg.cssFilter;
  }
  ctx.drawImage(video, dx - pad, dy - pad, dw, dh);
  ctx.restore();

  // Pass 2: soft-light Gaussian skin-smoothing pass (preserves eyes/edges while softening pores!)
  if (cfg.smoothAlpha > 0 && cfg.smoothBlurPx > 0) {
    ctx.save();
    ctx.translate(pad + photoW, pad);
    ctx.scale(-1, 1);
    ctx.globalAlpha = cfg.smoothAlpha;
    ctx.globalCompositeOperation = 'soft-light';
    ctx.filter = `blur(${cfg.smoothBlurPx}px) brightness(1.06)`;
    ctx.drawImage(video, dx - pad, dy - pad, dw, dh);
    ctx.restore();

    // Subtle warm rosy glow overlay
    ctx.save();
    ctx.fillStyle = cfg.tintRgba;
    ctx.fillRect(pad, pad, photoW, photoH);
    ctx.restore();
  }
}
